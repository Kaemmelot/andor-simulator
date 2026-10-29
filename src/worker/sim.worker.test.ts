// Drives the worker's actual message boundary (spec §11.2–§11.5) — every test dispatches through
// `self.onmessage` and reads back through a spied `self.postMessage`, never by calling internal
// functions directly, except `simulateOneFight` which is exported precisely so it can be reused
// headlessly (see scripts/run-odds.ts).

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CANCEL_CHECK_FIGHTS, SCHEMA_VERSION } from '../config';
import type { BattleState, CreatureState, HeroState } from '../engine';
import type { MainToWorkerMessage, WorkerToMainMessage } from '../protocol';
import { simulateOneFight } from './sim.worker';

function makeHero(overrides: Partial<HeroState> = {}): HeroState {
  return {
    kind: 'warrior',
    participating: true,
    currentWillpower: 7,
    strength: 1,
    wpModifier: 0,
    strModifier: 0,
    hours: 7,
    overtime: 3,
    retreatThreshold: 0,
    items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 0, herbs: [] },
    locks: { brew: false, shield: false },
    ...overrides,
  };
}

function makeCreature(overrides: Partial<CreatureState> = {}): CreatureState {
  return {
    presetKind: 'gor',
    name: null,
    note: '',
    strength: 2,
    health: { unit: 'willpower', current: 4 },
    dice: { die: 'd6', counts: [2, 3, 3] },
    wpModifier: 0,
    strModifier: 0,
    dragonCards: [],
    dragonCardsPinned: false,
    cardWillpowerGain: 0,
    ...overrides,
  };
}

function makeTemplate(overrides: Partial<BattleState> = {}): BattleState {
  return {
    schemaVersion: SCHEMA_VERSION,
    seed: 1,
    prngState: 0,
    round: 0,
    outcome: null,
    dieTrainWaits: false,
    heroes: [makeHero()],
    allies: { thorald: false, dwarves: false },
    creature: makeCreature(),
    setup: { difficulty: 'normal', playerCountOverride: null },
    policy: { itemsPolicy: 'auto', shieldThreshold: 5, brewThreshold: 3, strengthThreshold: 1 },
    log: [],
    roundAnswers: [],
    roundDieOverrides: [],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// simulateOneFight — pure, no postMessage (spec §11.5)
// ---------------------------------------------------------------------------

describe('simulateOneFight on a dragon', () => {
  it('plays to an outcome and records whether an item left the battle', () => {
    const template = makeTemplate({
      creature: makeCreature({
        health: { unit: 'lives' },
        strength: 30,
        dice: { die: 'black', counts: [3, 3, 3] },
        dragonCards: ['card1', 'card2', 'card3', 'card4', 'card5'],
      }),
    });
    const fights = Array.from({ length: 30 }, (_, i) => simulateOneFight(template, i, i + 1));
    for (const fight of fights) {
      expect(['creature-defeated', 'heroes-defeated', 'withdrawal', 'aborted']).toContain(
        fight.outcome,
      );
      expect(typeof fight.itemLost).toBe('boolean');
    }
  });
});

describe('simulateOneFight', () => {
  it('never mutates the template it is handed', () => {
    const template = makeTemplate();
    const before = structuredClone(template);
    simulateOneFight(template, 0, 123);
    expect(template).toEqual(before);
  });

  it('produces a plausible fight result across many derived seeds', () => {
    const template = makeTemplate();
    for (let i = 0; i < 200; i += 1) {
      const result = simulateOneFight(template, i, i * 7919 + 11);
      expect(['creature-defeated', 'heroes-defeated', 'withdrawal', 'aborted']).toContain(
        result.outcome,
      );
      expect(result.rounds).toBeGreaterThanOrEqual(1);
      expect(result.rounds).toBeLessThanOrEqual(20);
      expect(result.heroes).toHaveLength(1);
      expect(result.index).toBe(i);
    }
  });

  it('is deterministic for a given template and seed', () => {
    const template = makeTemplate();
    const a = simulateOneFight(template, 0, 42);
    const b = simulateOneFight(template, 0, 42);
    expect(a).toEqual(b);
  });
});

// ---------------------------------------------------------------------------
// The message boundary — self.onmessage / self.postMessage (spec §11.2)
// ---------------------------------------------------------------------------

function send(message: MainToWorkerMessage): void {
  const handler = self.onmessage;
  if (!handler) throw new Error('sim.worker never registered self.onmessage');
  handler.call(self, { data: message } as unknown as MessageEvent<MainToWorkerMessage>);
}

describe('the worker message boundary', () => {
  let posted: WorkerToMainMessage[];

  beforeEach(async () => {
    // A fresh module per test: `activeRunId`/`cancelRequested` are module-scoped, and re-importing
    // after `vi.resetModules()` re-registers `self.onmessage` against a clean slate.
    vi.resetModules();
    posted = [];
    vi.spyOn(self, 'postMessage').mockImplementation((message: unknown) => {
      posted.push(message as WorkerToMainMessage);
    });
    await import('./sim.worker');
  });

  function waitFor(
    predicate: (message: WorkerToMainMessage) => boolean,
  ): Promise<WorkerToMainMessage> {
    return vi.waitFor(() => {
      const found = posted.find(predicate);
      if (!found) throw new Error('message not posted yet');
      return found;
    });
  }

  it('streams progress and a final done for a fixed run, carrying the complete aggregate each time', async () => {
    const template = makeTemplate();
    send({
      type: 'run',
      runId: 1,
      state: template,
      options: { stopping: { kind: 'fixed', fightCap: 500 } },
    });

    const done = await waitFor((m) => m.type === 'done' && m.runId === 1);
    if (done.type !== 'done') throw new Error('unreachable');
    expect(done.fightsRun).toBe(500);
    expect(done.reason).toBe('cap');
    expect(done.runSeed).toBe(template.seed);
    expect(done.aggregate.fights).toBe(500);

    for (const message of posted) {
      if (message.type !== 'progress') continue;
      expect(message.runId).toBe(1);
      expect(message.aggregate.fights).toBe(message.fightsCompleted);
    }
  });

  it('leaves a benched hero out of the aggregate', async () => {
    const template = makeTemplate({
      heroes: [makeHero(), makeHero({ kind: 'wizard', participating: false })],
    });
    send({
      type: 'run',
      runId: 1,
      state: template,
      options: { stopping: { kind: 'fixed', fightCap: 64 } },
    });

    const done = await waitFor((m) => m.type === 'done' && m.runId === 1);
    if (done.type !== 'done') throw new Error('unreachable');
    expect(done.aggregate.heroes.map((hero) => hero.kind)).toEqual(['warrior']);
  });

  it('drops a stale runId and never reports for it', async () => {
    const template = makeTemplate();
    send({
      type: 'run',
      runId: 1,
      state: template,
      options: { stopping: { kind: 'fixed', fightCap: CANCEL_CHECK_FIGHTS * 3 } },
    });
    // Supersedes run 1 before it can finish its first batch's yield.
    send({
      type: 'run',
      runId: 2,
      state: template,
      options: { stopping: { kind: 'fixed', fightCap: 10 } },
    });

    await waitFor((m) => m.type === 'done' && m.runId === 2);
    expect(posted.filter((m) => 'runId' in m && m.runId === 1)).toHaveLength(0);
  });

  it('user-stopped cancellation keeps the partial aggregate, relabelled with the count reached', async () => {
    const template = makeTemplate();
    send({
      type: 'run',
      runId: 1,
      state: template,
      options: { stopping: { kind: 'fixed', fightCap: 100_000 } },
    });
    send({ type: 'cancel', runId: 1, reason: 'user-stopped' });

    const cancelled = await waitFor((m) => m.type === 'cancelled' && m.runId === 1);
    if (cancelled.type !== 'cancelled' || cancelled.reason !== 'user-stopped') {
      throw new Error('expected a user-stopped cancellation');
    }
    expect(cancelled.fightsRun).toBeGreaterThan(0);
    expect(cancelled.aggregate.fights).toBe(cancelled.fightsRun);
  });

  it('superseded cancellation discards the snapshot', async () => {
    const template = makeTemplate();
    send({
      type: 'run',
      runId: 1,
      state: template,
      options: { stopping: { kind: 'fixed', fightCap: 100_000 } },
    });
    send({ type: 'cancel', runId: 1, reason: 'superseded' });

    const cancelled = await waitFor((m) => m.type === 'cancelled' && m.runId === 1);
    expect(cancelled).toEqual({ type: 'cancelled', runId: 1, reason: 'superseded' });
  });

  it('reports a stale schemaVersion as an error naming the derived fight-0 seed', async () => {
    const template = makeTemplate({ schemaVersion: '0.0.1' });
    send({
      type: 'run',
      runId: 1,
      state: template,
      options: { stopping: { kind: 'fixed', fightCap: 10 } },
    });

    const error = await waitFor((m) => m.type === 'error' && m.runId === 1);
    if (error.type !== 'error') throw new Error('unreachable');
    expect(error.fightIndex).toBe(0);
    expect(error.message).toMatch(/schemaVersion/);
  });

  // ---------------------------------------------------------------------------
  // Adaptive stopping (ticket 08, spec §12)
  // ---------------------------------------------------------------------------

  it('stops with `precision` once the floor is met and the target is already loose', async () => {
    const template = makeTemplate();
    send({
      type: 'run',
      runId: 1,
      state: template,
      options: {
        stopping: {
          kind: 'adaptive',
          // Loose enough that any observed win chance clears it at n = CANCEL_CHECK_FIGHTS —
          // the Wilson half-width at n = 64 never exceeds ~0.13 for any p.
          targetHalfWidth: 0.5,
          floorFights: CANCEL_CHECK_FIGHTS,
          maxFights: 100_000,
          timeBudgetMs: null,
        },
      },
    });

    const done = await waitFor((m) => m.type === 'done' && m.runId === 1);
    if (done.type !== 'done') throw new Error('unreachable');
    expect(done.reason).toBe('precision');
    expect(done.fightsRun).toBe(CANCEL_CHECK_FIGHTS);
  });

  it('never fires `precision` before the floor, even against a target already met', async () => {
    const template = makeTemplate();
    const floorFights = CANCEL_CHECK_FIGHTS * 3 + 1; // not a checkpoint multiple
    send({
      type: 'run',
      runId: 1,
      state: template,
      options: {
        stopping: {
          kind: 'adaptive',
          targetHalfWidth: 0.5,
          floorFights,
          maxFights: 100_000,
          timeBudgetMs: null,
        },
      },
    });

    const done = await waitFor((m) => m.type === 'done' && m.runId === 1);
    if (done.type !== 'done') throw new Error('unreachable');
    expect(done.reason).toBe('precision');
    // The first checkpoint at or beyond the floor: the next multiple of CANCEL_CHECK_FIGHTS.
    expect(done.fightsRun).toBe(CANCEL_CHECK_FIGHTS * 4);
    expect(done.fightsRun).toBeGreaterThanOrEqual(floorFights);
  });

  it('stops with `ceiling` and reports the unreached target when the target is unreachable', async () => {
    const template = makeTemplate();
    send({
      type: 'run',
      runId: 1,
      state: template,
      options: {
        stopping: {
          kind: 'adaptive',
          targetHalfWidth: 0.0000001,
          floorFights: 0,
          maxFights: CANCEL_CHECK_FIGHTS * 2,
          timeBudgetMs: null,
        },
      },
    });

    const done = await waitFor((m) => m.type === 'done' && m.runId === 1);
    if (done.type !== 'done') throw new Error('unreachable');
    expect(done.reason).toBe('ceiling');
    expect(done.fightsRun).toBe(CANCEL_CHECK_FIGHTS * 2);
  });

  it('stops with `budget` once the time budget elapses, before the floor is even reachable', async () => {
    const template = makeTemplate();
    send({
      type: 'run',
      runId: 1,
      state: template,
      options: {
        stopping: {
          kind: 'adaptive',
          targetHalfWidth: 0.5,
          floorFights: 100_000, // unreachable within maxFights, so precision cannot pre-empt this
          maxFights: 100_000,
          timeBudgetMs: 0.0001,
        },
      },
    });

    const done = await waitFor((m) => m.type === 'done' && m.runId === 1);
    if (done.type !== 'done') throw new Error('unreachable');
    expect(done.reason).toBe('budget');
    expect(done.fightsRun).toBe(CANCEL_CHECK_FIGHTS);
  });

  it('reports the fight index and derived seed when a fight throws', async () => {
    // A card this build has no row for: `step` throws on it mid-fight.
    const template = makeTemplate({
      creature: makeCreature({
        health: { unit: 'lives' },
        dragonCards: ['card9' as 'card1'],
        dragonCardsPinned: true,
        dice: { die: 'black', counts: [3, 3, 3] },
      }),
    });
    send({
      type: 'run',
      runId: 1,
      state: template,
      options: { stopping: { kind: 'fixed', fightCap: 10 } },
    });

    const error = await waitFor((m) => m.type === 'error' && m.runId === 1);
    if (error.type !== 'error') throw new Error('unreachable');
    expect(error.fightIndex).toBe(0);
    expect(error.fightSeed).toBe(Math.trunc(error.fightSeed));
  });
});
