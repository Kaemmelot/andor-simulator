// Exercises the composition root itself (spec §10) against fakes for storage and the worker
// client — both already have their own exhaustive test suites (tickets 07, 09); what matters here
// is `state`'s own bookkeeping: invalidation, the held run seed, view/adopt, and persistence.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DEBOUNCE_MS, UPDATED_ELSEWHERE_NOTE_MS } from '../config';
import {
  type Answer,
  type BattleState,
  type StepResult,
  deriveFightSeed,
  reseed,
  step,
} from '../engine';
import { policy } from '../engine/policy';
import { createDefaultBattleState } from './bootstrap';
import { createAppState } from './app-state.svelte';
import { DEFAULT_SETTINGS } from './settings';
import { toStoredAggregate } from './run';
import type { AndorStorage, HistoryEntry, LiveRecord, SettingKey } from '../storage';
import type { CancelReason, RunOptions, WorkerToMainMessage } from '../protocol';
import type { WorkerClient } from '../worker/client';
import type { Aggregate } from '../stats';

function makeFakeStorage() {
  let live: LiveRecord | undefined;
  const history: HistoryEntry[] = [];
  const settings = new Map<SettingKey, unknown>();
  let nextId = 1;
  let liveReadOnly = false;
  const viewFlags = { readOnly: false, warnings: [] as string[] };
  let failHistorySaves = false;
  const remoteListeners = new Set<() => void>();
  const saveFailedListeners = new Set<(warning: null) => void>();

  const storage: AndorStorage = {
    live: {
      async read() {
        return live === undefined
          ? undefined
          : { record: live, warnings: [], readOnly: liveReadOnly };
      },
      write(record) {
        live = record;
      },
      async flush() {},
      onRemoteUpdate(listener) {
        remoteListeners.add(listener);
        return () => remoteListeners.delete(listener);
      },
      onSaveFailed(listener) {
        saveFailedListeners.add(listener);
        return () => saveFailedListeners.delete(listener);
      },
      destroy() {},
    },
    history: {
      async save(entry) {
        if (failHistorySaves) throw new Error('disk full');
        const id = nextId;
        nextId += 1;
        history.push({ ...entry, id });
        return id;
      },
      async list() {
        return history.map((record) => ({ record, warnings: [], readOnly: false }));
      },
      async summaries() {
        return history
          .map((e) => ({
            id: e.id,
            savedAt: e.savedAt,
            name: e.name,
            origin: e.origin,
            mode: e.mode,
            winChance: null,
          }))
          .reverse();
      },
      async get(id) {
        const record = history.find((entry) => entry.id === id);
        return record === undefined ? undefined : { record, ...viewFlags };
      },
      async rename(id, name) {
        if (failHistorySaves) throw new Error('disk full');
        const entry = history.find((e) => e.id === id);
        if (entry) entry.name = name;
      },
      async remove(id) {
        const index = history.findIndex((e) => e.id === id);
        if (index !== -1) history.splice(index, 1);
      },
      async removeAutosaves() {
        for (let i = history.length - 1; i >= 0; i--) {
          if (history[i]!.origin === 'auto' && history[i]!.name === null) history.splice(i, 1);
        }
      },
      async clearAll() {
        history.length = 0;
      },
    },
    settings: {
      async get(key) {
        return settings.get(key) as never;
      },
      async set(key, value) {
        settings.set(key, value);
      },
      async getAll() {
        return Object.fromEntries(settings);
      },
    },
    quota: { checkEstimate: async () => null },
    previousAppVersion: undefined,
    async close() {},
  };

  return {
    storage,
    history,
    viewFlags,
    get liveRecord() {
      return live;
    },
    /** Another tab writes `record` and announces it. */
    writeFromOtherTab(record: LiveRecord, readOnly = false) {
      live = record;
      liveReadOnly = readOnly;
      for (const listener of remoteListeners) listener();
    },
    failLiveSave() {
      for (const listener of saveFailedListeners) listener(null);
    },
    failHistorySaves() {
      failHistorySaves = true;
    },
  };
}

interface FakeWorker {
  client: WorkerClient;
  runs: { runId: number; state: BattleState; options: RunOptions }[];
  cancels: { runId: number; reason: CancelReason }[];
  emit(message: WorkerToMainMessage): void;
}

function makeFakeWorker(): FakeWorker {
  let nextRunId = 1;
  const runs: FakeWorker['runs'] = [];
  const cancels: FakeWorker['cancels'] = [];
  const listeners = new Set<(message: WorkerToMainMessage) => void>();

  const client: WorkerClient = {
    run(state, options) {
      const runId = nextRunId;
      nextRunId += 1;
      runs.push({ runId, state, options });
      return runId;
    },
    cancel(runId, reason) {
      cancels.push({ runId, reason });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };

  return {
    client,
    runs,
    cancels,
    emit(message) {
      for (const listener of listeners) listener(message);
    },
  };
}

function makeAggregate(overrides: Partial<Aggregate> = {}): Aggregate {
  return {
    fights: 100,
    outcomeCounts: { 'creature-defeated': 60, 'heroes-defeated': 30, withdrawal: 10, aborted: 0 },
    heroes: [{ kind: 'warrior', knockOuts: 5, willpower: { n: 60, mean: 10, m2: 30 } }],
    itemLossFights: 0,
    roundHistogram: [10, 20, 70],
    firstFightIndex: { 'creature-defeated': 0, 'heroes-defeated': 1, withdrawal: 2, aborted: null },
    ...overrides,
  };
}

// Every `appState` this file creates is torn down afterwards — `destroy()` clears the debounce /
// auto-run-delay timers `afterMutation` schedules, so a slow-running suite never lets one test's
// leftover timer fire into a later test's fakes.
const createdAppStates: { destroy(): void }[] = [];
afterEach(() => {
  for (const appState of createdAppStates.splice(0)) appState.destroy();
});

async function setup(overrides: { seed?: number; random?: () => number } = {}) {
  const fake = makeFakeStorage();
  const { storage } = fake;
  const worker = makeFakeWorker();
  const seed = overrides.seed ?? 42;
  const random = overrides.random ?? (() => 0.5);
  const appState = await createAppState({
    storage,
    workerClient: worker.client,
    random,
    createDefaultState: () => createDefaultBattleState(seed),
  });
  createdAppStates.push(appState);
  return { appState, storage, worker, fake };
}

describe('createAppState', () => {
  it('bootstraps a fresh, structurally valid battle on a first-ever open', async () => {
    const { appState } = await setup();
    expect(appState.mode).toBe('odds');
    expect(appState.battleState.round).toBe(0);
    expect(appState.hasBlockingError).toBe(false);
  });

  it('hydrates from an existing live record instead of bootstrapping', async () => {
    const { storage } = makeFakeStorage();
    const existing: LiveRecord = {
      appVersion: '0.0.1',
      mode: 'play',
      state: createDefaultBattleState(7),
      snapshots: [],
      winChanceTrace: [],
      aggregate: null,
      marginalNotes: [],
    };
    storage.live.write(existing);
    const fakeWorker = makeFakeWorker();
    const appState = await createAppState({ storage, workerClient: fakeWorker.client });
    createdAppStates.push(appState);
    expect(appState.mode).toBe('play');
    expect(appState.battleState.seed).toBe(7);
  });
});

describe('createAppState — a stale aggregate left by a closed tab', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('re-runs on load instead of showing "recomputing" forever', async () => {
    const { storage } = makeFakeStorage();
    storage.live.write({
      appVersion: '0.0.1',
      mode: 'odds',
      state: createDefaultBattleState(7),
      snapshots: [],
      winChanceTrace: [],
      aggregate: toStoredAggregate(makeAggregate(), '0.0.1', 'stale'),
      marginalNotes: [],
    });
    const worker = makeFakeWorker();
    const appState = await createAppState({ storage, workerClient: worker.client });
    createdAppStates.push(appState);
    await vi.advanceTimersByTimeAsync(DEFAULT_DEBOUNCE_MS + 10);
    expect(worker.runs).toHaveLength(1);
  });
});

describe('editConfig — the round-0 document (spec §14.1)', () => {
  it('edits the live state directly while round is still 0 (no snapshots yet)', async () => {
    const { appState } = await setup();
    expect(appState.snapshots).toEqual([]);
    appState.editConfig((state) => ({ ...state, dieTrainWaits: true }));
    expect(appState.battleState.dieTrainWaits).toBe(true);
    expect(appState.configState).toBe(appState.battleState);
  });
});

describe('invalidation (spec §11.8)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('cancels a running run as superseded and restarts the debounce on every edit', async () => {
    const { appState, worker } = await setup();
    appState.runManual();
    expect(appState.run.kind).toBe('running');
    const runningId = appState.run.runId;

    appState.editConfig((state) => ({ ...state, dieTrainWaits: true }));

    expect(appState.run.kind).toBe('idle');
    expect(worker.cancels).toContainEqual({ runId: runningId, reason: 'superseded' });
  });

  it('marks a current aggregate stale (not cleared) on edit, and a fresh progress message replaces it wholesale', async () => {
    const { appState, worker } = await setup();
    appState.runManual();
    const runId = appState.run.runId!;
    worker.emit({
      type: 'done',
      runId,
      aggregate: makeAggregate(),
      fightsRun: 100,
      reason: 'cap',
      runSeed: 1,
      elapsedMs: 5,
    });
    expect(appState.aggregate?.staleness).toBe('current');

    appState.editConfig((state) => ({ ...state, dieTrainWaits: true }));
    expect(appState.aggregate?.staleness).toBe('stale');
    expect(appState.aggregate?.fightsRun).toBe(100); // still the old numbers, just marked stale

    // The debounce settles and — auto-run being on by default — a fresh run starts automatically.
    await vi.advanceTimersByTimeAsync(DEFAULT_DEBOUNCE_MS + 10);
    expect(appState.run.kind).toBe('running');
    const newRunId = appState.run.runId!;
    expect(newRunId).not.toBe(runId);

    worker.emit({
      type: 'progress',
      runId: newRunId,
      aggregate: makeAggregate({ fights: 5 }),
      fightsCompleted: 5,
    });
    expect(appState.aggregate?.staleness).toBe('current');
    expect(appState.aggregate?.fightsRun).toBe(5);
  });

  it('does not auto-run when auto-run is off (autoRunDelayMs: null)', async () => {
    const { appState, worker } = await setup();
    appState.setSetting('autoRunDelayMs', null);
    appState.editConfig((state) => ({ ...state, dieTrainWaits: true }));
    await vi.advanceTimersByTimeAsync(DEFAULT_DEBOUNCE_MS + 5_000);
    expect(worker.runs).toHaveLength(0);
  });

  it('does not auto-run while a blocking error is present', async () => {
    const { appState, worker } = await setup();
    appState.editConfig((state) => ({
      ...state,
      heroes: state.heroes.map((hero) => ({ ...hero, participating: false })),
    }));
    expect(appState.hasBlockingError).toBe(true);
    await vi.advanceTimersByTimeAsync(DEFAULT_DEBOUNCE_MS + 5_000);
    expect(worker.runs).toHaveLength(0);
  });

  it('waits the configured auto-run delay after the debounce settles', async () => {
    const { appState, worker } = await setup();
    appState.setSetting('autoRunDelayMs', 1_000);
    appState.editConfig((state) => ({ ...state, dieTrainWaits: true }));

    await vi.advanceTimersByTimeAsync(DEFAULT_DEBOUNCE_MS + 500);
    expect(worker.runs).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(600);
    expect(worker.runs).toHaveLength(1);
  });
});

describe('the held run seed (spec §11.7)', () => {
  it('stays stable across debounced re-runs', async () => {
    const { appState } = await setup();
    const seedBefore = appState.configState.seed;
    appState.editConfig((state) => ({ ...state, dieTrainWaits: true }));
    appState.editConfig((state) => ({ ...state, dieTrainWaits: false }));
    expect(appState.configState.seed).toBe(seedBefore);
  });

  it('is redrawn on an explicit Run press', async () => {
    let calls = 0;
    const random = () => {
      calls += 1;
      return calls === 1 ? 0.1 : 0.9;
    };
    const { appState } = await setup({ random });
    const seedBefore = appState.configState.seed;
    appState.runManual();
    expect(appState.configState.seed).not.toBe(seedBefore);
  });

  it('is redrawn when entering odds fresh from another mode, not when already in odds', async () => {
    let calls = 0;
    const random = () => {
      calls += 1;
      return calls === 1 ? 0.1 : 0.9;
    };
    const { appState } = await setup({ random });
    appState.setMode('play');
    const seedAfterEnteringPlay = appState.battleState.seed;

    appState.setMode('odds');
    const seedAfterEnteringOdds = appState.configState.seed;
    expect(seedAfterEnteringOdds).not.toBe(seedAfterEnteringPlay);

    appState.setMode('odds'); // already in odds — no-op re-entry, not "fresh"
    expect(appState.configState.seed).toBe(seedAfterEnteringOdds);
  });

  it("a manual Run in play/autopilot changes only the seed, never the live fight's prngState", async () => {
    const { appState } = await setup();
    appState.setMode('play');
    const prngBefore = appState.battleState.prngState;
    appState.runManual();
    expect(appState.battleState.prngState).toBe(prngBefore);
  });
});

describe('manual vs auto-run stopping (spec §12.1)', () => {
  it('a manual run uses the fixed fight-count setting', async () => {
    const { appState, worker } = await setup();
    appState.setSetting('manualFightCount', 12_345);
    appState.runManual();
    expect(worker.runs[0]?.options.stopping).toEqual({ kind: 'fixed', fightCap: 12_345 });
  });

  it('an auto-run uses the adaptive precision setting and never carries a fight count', async () => {
    vi.useFakeTimers();
    try {
      const { appState, worker } = await setup();
      appState.setSetting('autoRunPrecision', 0.01);
      appState.editConfig((state) => ({ ...state, dieTrainWaits: true }));
      await vi.advanceTimersByTimeAsync(DEFAULT_DEBOUNCE_MS + 10);
      const stopping = worker.runs.at(-1)?.options.stopping;
      expect(stopping?.kind).toBe('adaptive');
      expect(stopping && stopping.kind === 'adaptive' && stopping.targetHalfWidth).toBe(0.01);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('stopping a run (spec §11.9)', () => {
  it('keeps the partial numbers, relabelled with the count actually reached', async () => {
    const { appState, worker } = await setup();
    appState.runManual();
    const runId = appState.run.runId!;
    appState.cancelRun();
    expect(worker.cancels).toContainEqual({ runId, reason: 'user-stopped' });

    worker.emit({
      type: 'cancelled',
      runId,
      reason: 'user-stopped',
      aggregate: makeAggregate({ fights: 2_401 }),
      fightsRun: 2_401,
    });

    expect(appState.run.kind).toBe('done');
    expect(appState.run.reason).toBe('user-stopped');
    expect(appState.run.fightsCompleted).toBe(2_401);
    expect(appState.aggregate?.fightsRun).toBe(2_401);
    expect(appState.lastRun?.reason).toBe('user-stopped');
  });

  it('a superseded cancellation discards the partial run (the prior aggregate stays as marked-stale)', async () => {
    const { appState, worker } = await setup();
    appState.runManual();
    const runId = appState.run.runId!;
    appState.editConfig((state) => ({ ...state, dieTrainWaits: true })); // invalidates -> superseded
    worker.emit({ type: 'cancelled', runId, reason: 'superseded' });
    expect(appState.run.kind).toBe('idle');
  });
});

describe('view versus adopt (spec §14.2)', () => {
  it('opening a history entry leaves the live document untouched', async () => {
    const { appState, storage } = await setup();
    appState.editConfig((state) => ({ ...state, dieTrainWaits: true }));
    const liveBefore = await storage.live.read();

    const savedId = await storage.history.save({
      appVersion: '1.0.0',
      mode: 'odds',
      state: createDefaultBattleState(99),
      snapshots: [],
      winChanceTrace: [],
      aggregate: null,
      marginalNotes: [],
      savedAt: 1,
      name: 'saved fight',
      origin: 'manual',
      run: null,
    });

    await appState.openHistoryEntry(savedId);
    expect(appState.viewingEntry?.name).toBe('saved fight');
    expect(appState.battleState.seed).toBe(99);

    const liveAfter = await storage.live.read();
    expect(liveAfter?.record.state.seed).toBe(liveBefore?.record.state.seed);
  });

  it('the first mutating act adopts the entry, autosaving the outgoing live state first', async () => {
    const { appState, storage } = await setup();
    appState.editConfig((state) => ({ ...state, dieTrainWaits: true }));
    const outgoingSeed = appState.battleState.seed;

    const savedId = await storage.history.save({
      appVersion: '1.0.0',
      mode: 'odds',
      state: createDefaultBattleState(99),
      snapshots: [],
      winChanceTrace: [],
      aggregate: null,
      marginalNotes: [],
      savedAt: 1,
      name: 'saved fight',
      origin: 'manual',
      run: null,
    });
    await appState.openHistoryEntry(savedId);

    appState.editConfig((state) => ({ ...state, dieTrainWaits: false }));

    expect(appState.viewingEntry).toBeNull();
    const autosave = (await storage.history.list()).find(
      (entry) => entry.record.origin === 'auto' && entry.record.state.seed === outgoingSeed,
    );
    expect(autosave).toBeDefined();

    const liveAfter = await storage.live.read();
    expect(liveAfter?.record.state.seed).toBe(99);
  });

  it('returnToLive discards a preview without adopting or autosaving', async () => {
    const { appState, storage } = await setup();
    const originalSeed = appState.battleState.seed;

    const savedId = await storage.history.save({
      appVersion: '1.0.0',
      mode: 'odds',
      state: createDefaultBattleState(99),
      snapshots: [],
      winChanceTrace: [],
      aggregate: null,
      marginalNotes: [],
      savedAt: 1,
      name: null,
      origin: 'auto',
      run: null,
    });
    await appState.openHistoryEntry(savedId);
    appState.returnToLive();

    expect(appState.viewingEntry).toBeNull();
    expect(appState.battleState.seed).toBe(originalSeed);
    expect(await storage.history.list()).toHaveLength(1); // only the one we saved ourselves
  });
});

describe('validation issues live in derived state (spec §6)', () => {
  it('updates as the config is edited, without a separate recompute step', async () => {
    const { appState } = await setup();
    expect(appState.hasBlockingError).toBe(false);
    appState.editConfig((state) => ({
      ...state,
      heroes: state.heroes.map((hero) => ({ ...hero, participating: false })),
    }));
    expect(appState.issues.some((issue) => issue.code === 'no-participating-hero')).toBe(true);
    expect(appState.hasBlockingError).toBe(true);
  });
});

describe('stepping (spec §5.4, §14.7)', () => {
  it('step() in odds throws — odds never steps', async () => {
    const { appState } = await setup();
    expect(() => appState.step()).toThrow();
  });

  it('a round boundary in play pushes a step-back snapshot and persists the whole document', async () => {
    const { appState, storage } = await setup();
    appState.setMode('play');
    const beforeState = appState.battleState;

    let result = appState.step();
    while (result.kind === 'awaiting') {
      const answer: Answer = policy(result.at, result.state);
      result = appState.step(answer);
    }

    expect(appState.snapshots).toContain(beforeState);
    const persisted = await storage.live.read();
    expect(persisted?.record.state.round).toBe(appState.battleState.round);
  });

  it('step() with `at` re-answers an earlier decision, discarding everything after (spec §10.3)', async () => {
    const { appState } = await setup();
    appState.setMode('play');

    // Round-start hero order is warrior, dwarf, archer, wizard (bootstrap.ts) — the warriors
    // DP-RETREAT is index 0, the dwarfs is index 1.
    const first = appState.step();
    if (first.kind !== 'awaiting' || first.at.id !== 'DP-RETREAT') {
      throw new Error('expected the warriors DP-RETREAT first');
    }
    const stay: Answer = {
      id: 'DP-RETREAT',
      value: 'stay',
      answerer: 'human',
      rationale: { kind: 'human' },
    };
    const afterFirst = appState.step(stay);
    if (afterFirst.kind !== 'awaiting' || afterFirst.at.id !== 'DP-RETREAT') {
      throw new Error('expected the dwarfs DP-RETREAT next');
    }
    appState.step(stay);
    expect(appState.battleState.roundAnswers).toHaveLength(2);

    // Re-answer index 0 (the warrior) with `leave` instead — this must discard the dwarfs
    // already-given answer (index 1) too, since the round replays from round-start plus the
    // (now shorter) answer sequence rather than patching in place.
    const leave: Answer = {
      id: 'DP-RETREAT',
      value: 'leave',
      answerer: 'human',
      rationale: { kind: 'human' },
    };
    const reanswered = appState.step(leave, 0);

    expect(appState.battleState.roundAnswers).toHaveLength(1);
    expect(appState.battleState.roundAnswers[0]).toEqual(leave);
    // The dwarfs DP-RETREAT is asked again — his prior `stay` never happened in this replay.
    if (reanswered.kind !== 'awaiting' || reanswered.at.id !== 'DP-RETREAT') {
      throw new Error('expected the dwarfs DP-RETREAT to be asked again after the replay');
    }
    expect(reanswered.at.hero).not.toBe('warrior');
  });

  it('step() with `at` out of range throws', async () => {
    const { appState } = await setup();
    appState.setMode('play');
    appState.step();
    const stay: Answer = {
      id: 'DP-RETREAT',
      value: 'stay',
      answerer: 'human',
      rationale: { kind: 'human' },
    };
    expect(() => appState.step(stay, 5)).toThrow();
  });

  it('autopilotStep plays a full round with the auto-policy and is only valid in autopilot mode', async () => {
    const { appState } = await setup();
    appState.setMode('play');
    expect(() => appState.autopilotStep()).toThrow();

    appState.setMode('autopilot');
    const before = appState.battleState;
    const result = appState.autopilotStep();
    expect(result.kind === 'ready' || result.kind === 'done').toBe(true);
    expect(appState.snapshots).toContain(before);
  });

  it('an autopilot run carries this round’s answers; stepping through rounds fires one run', async () => {
    vi.useFakeTimers();
    try {
      const { appState, worker } = await setup();
      appState.editBattleState((state) => ({
        ...state,
        creature: { ...state.creature, health: { unit: 'willpower', current: 999 } },
      }));
      appState.setMode('play');
      appState.step();
      appState.step({
        id: 'DP-RETREAT',
        value: 'stay',
        answerer: 'human',
        rationale: { kind: 'human' },
      });
      const answered = appState.battleState.roundAnswers;
      expect(answered.length).toBeGreaterThan(0);
      appState.setMode('autopilot');
      await vi.advanceTimersByTimeAsync(DEFAULT_DEBOUNCE_MS + 10);
      expect(worker.runs.at(-1)?.state.roundAnswers).toEqual(answered);

      const before = worker.runs.length;
      appState.autopilotStep();
      appState.autopilotStep();
      appState.autopilotStep();
      await vi.advanceTimersByTimeAsync(DEFAULT_DEBOUNCE_MS + 10);
      expect(worker.runs).toHaveLength(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('autopilotToEnd plays rounds until the battle has an outcome', async () => {
    const { appState } = await setup();
    appState.setMode('autopilot');
    expect(appState.autopilotToEnd().kind).toBe('done');
    expect(appState.battleState.outcome).not.toBeNull();
  });

  it('starts no run once the battle has ended — the engine cannot step an ended battle', async () => {
    vi.useFakeTimers();
    try {
      const { appState, worker } = await setup();
      appState.setMode('autopilot');
      appState.autopilotToEnd();
      const before = worker.runs.length;
      await vi.advanceTimersByTimeAsync(DEFAULT_DEBOUNCE_MS + 10);
      appState.runManual();
      expect(worker.runs).toHaveLength(before);
      expect(appState.battleEnded).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('nextBattle starts round 0 from the heroes as the ended battle left them', async () => {
    const { appState } = await setup();
    appState.setMode('autopilot');
    appState.autopilotToEnd();
    const ended = appState.battleState.heroes;
    const configCreature = appState.configState.creature;
    appState.nextBattle();
    expect(appState.battleState.outcome).toBeNull();
    expect(appState.battleState.round).toBe(0);
    expect(appState.snapshots).toEqual([]);
    expect(appState.battleState.creature).toEqual(configCreature);
    for (const hero of appState.battleState.heroes) {
      const last = ended.find((h) => h.kind === hero.kind)!;
      expect([hero.currentWillpower, hero.strength, hero.hours]).toEqual([
        last.currentWillpower,
        last.strength,
        last.hours,
      ]);
    }
    expect(appState.winChanceTrace).toEqual([]);
  });

  it('autopilotStep keeps the round’s die overrides on its snapshot, as step() does', async () => {
    const { appState } = await setup();
    // Started in `play`, so the round's snapshot is taken before the table overrides a die.
    appState.setMode('play');
    appState.step();
    const overrides = [{ value: 6, replacedValue: 1 }];
    appState.editBattleState((s) => ({ ...s, roundDieOverrides: overrides }));
    appState.setMode('autopilot');
    appState.autopilotStep();
    expect(appState.battleState.roundDieOverrides).toEqual([]);
    expect(appState.snapshots.at(-1)?.roundDieOverrides).toEqual(overrides);
  });
});

describe('step back (spec §10.10, ticket 17)', () => {
  it('is a no-op at round 0 — nothing to step back to', async () => {
    const { appState } = await setup();
    appState.setMode('play');
    appState.stepBack();
    expect(appState.battleState.round).toBe(0);
    expect(appState.marginalNotes).toEqual([]);
  });

  it('throws in odds — odds has no rounds', async () => {
    const { appState } = await setup();
    expect(() => appState.stepBack()).toThrow();
  });

  it('restores the previous round-boundary snapshot, unbounded, and records nothing', async () => {
    const { appState } = await setup();
    // The default gor is weak enough to die in round 1 against the auto-policy; this test needs
    // at least two rounds played, so give it enough health to survive the first.
    appState.editConfig((s) => ({
      ...s,
      creature: { ...s.creature, health: { unit: 'willpower', current: 999 } },
    }));
    appState.setMode('play');

    let result = appState.step();
    while (result.kind === 'awaiting') {
      result = appState.step(policy(result.at, result.state));
    }
    const roundOneEnd = appState.battleState;
    expect(roundOneEnd.round).toBe(1);

    result = appState.step();
    while (result.kind === 'awaiting') {
      result = appState.step(policy(result.at, result.state));
    }
    expect(appState.battleState.round).toBe(2);
    expect(appState.snapshots).toHaveLength(2);

    appState.stepBack();
    expect(appState.battleState.round).toBe(1);
    expect(appState.battleState).toEqual(roundOneEnd);
    expect(appState.snapshots).toHaveLength(1);
    expect(appState.marginalNotes).toEqual([]);

    // Unbounded: stepping back again reaches round 0, the round snapshots being the whole ring.
    appState.stepBack();
    expect(appState.battleState.round).toBe(0);
    expect(appState.snapshots).toHaveLength(0);
  });
});

describe('mid-round edits and step back', () => {
  async function midRound() {
    const ctx = await setup();
    ctx.appState.editConfig((s) => ({
      ...s,
      creature: { ...s.creature, health: { unit: 'willpower', current: 999 } },
    }));
    ctx.appState.setMode('play');
    let result = ctx.appState.step();
    while (result.kind === 'awaiting' && ctx.appState.battleState.roundAnswers.length < 2) {
      result = ctx.appState.step(policy(result.at, result.state));
    }
    expect(ctx.appState.roundInProgress).toBe(true);
    return ctx;
  }

  it('steps back to the start of the current round, not into the previous one', async () => {
    const { appState } = await midRound();
    appState.stepBack();
    expect(appState.battleState.round).toBe(0);
    expect(appState.battleState.roundAnswers).toEqual([]);
    expect(appState.roundInProgress).toBe(false);
  });

  it('ignores a change of who takes part mid-round', async () => {
    const { appState } = await midRound();
    const before = appState.battleState;
    expect(appState.canChangeParticipation).toBe(false);
    appState.editBattleState((s) => ({
      ...s,
      heroes: s.heroes.map((h, i) => (i === 0 ? { ...h, participating: !h.participating } : h)),
    }));
    expect(appState.battleState).toBe(before);
  });

  it('flags a round whose answers no longer fit and reverts to before the breaking edit', async () => {
    const { appState } = await midRound();
    const before = appState.battleState;
    // Stands in for an edit that took away a decision already answered: the first answer no
    // longer matches the first decision.
    appState.editBattleState((s) => {
      const first = s.roundAnswers[0]!;
      const id = first.id === 'DP-RETREAT' ? 'DP-SHIELD' : 'DP-RETREAT';
      return { ...s, roundAnswers: [{ ...first, id } as Answer, ...s.roundAnswers.slice(1)] };
    });
    expect(appState.roundBroken).toBe(true);
    expect(appState.hasBlockingError).toBe(true);
    expect(appState.canRevertEdit).toBe(true);
    appState.revertEdit();
    expect(appState.battleState).toBe(before);
    expect(appState.roundBroken).toBe(false);
  });

  it('reopens the round just applied with its answers, so stepping on commits it again', async () => {
    const { appState } = await midRound();
    let result = appState.step(policy(peek(appState), appState.battleState));
    while (result.kind === 'awaiting') result = appState.step(policy(result.at, result.state));
    const applied = appState.battleState;
    appState.reopenLastRound();
    expect(appState.battleState.round).toBe(0);
    expect(appState.battleState.roundAnswers.length).toBeGreaterThan(0);
    expect(appState.step().state).toEqual(applied);
  });

  it('starts a new battle from an edit to the starting values once the battle has started', async () => {
    const { appState } = await midRound();
    appState.editStartingValues((s) => ({ ...s, allies: { ...s.allies, thorald: true } }));
    expect(appState.battleState.round).toBe(0);
    expect(appState.battleState.roundAnswers).toEqual([]);
    expect(appState.battleState.allies.thorald).toBe(true);
  });
});

function peek(appState: { step(answer?: Answer): StepResult }) {
  const result = appState.step();
  if (result.kind !== 'awaiting') throw new Error('expected a pending decision');
  return result.at;
}

describe('new battle', () => {
  it('goes back to the configuration at round 0 under a new seed and autosaves the outgoing battle', async () => {
    const { appState, storage } = await setup();
    appState.editConfig((s) => ({
      ...s,
      creature: { ...s.creature, health: { unit: 'willpower', current: 999 } },
    }));
    appState.setMode('play');
    const config = appState.configState;

    let result = appState.step();
    while (result.kind === 'awaiting') result = appState.step(policy(result.at, result.state));
    expect(appState.battleState.round).toBe(1);

    appState.newBattle();
    expect(appState.battleState.round).toBe(0);
    expect(appState.snapshots).toEqual([]);
    expect(appState.marginalNotes).toEqual([]);
    expect(appState.battleState.heroes).toEqual(config.heroes);
    expect(appState.battleState.seed).not.toBe(config.seed);
    expect(appState.mode).toBe('play');

    await new Promise((resolve) => setTimeout(resolve, 0));
    const saved = await storage.history.list();
    expect(saved).toHaveLength(1);
    expect(saved[0]!.record.origin).toBe('auto');
    expect(saved[0]!.record.state.round).toBe(1);
  });

  it('is a no-op at round 0, and does not save the finished battle a second time', async () => {
    const { appState, storage } = await setup();
    appState.setMode('autopilot');
    const seed = appState.battleState.seed;
    appState.newBattle();
    expect(appState.battleState.seed).toBe(seed);

    appState.autopilotToEnd();
    await new Promise((resolve) => setTimeout(resolve, 0));
    appState.newBattle();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await storage.history.list()).toHaveLength(1);
    expect(appState.battleState.round).toBe(0);
  });
});

describe('config events (spec §10.4, §10.12, ticket 17)', () => {
  it('records a marginal note only once the fight has started, and only when marked as a config event', async () => {
    const { appState } = await setup();
    appState.setMode('play');

    // Round 0: editing here is ordinary setup, not a correction.
    appState.editBattleState((s) => ({ ...s, dieTrainWaits: true }), { configEvent: true });
    expect(appState.marginalNotes).toEqual([]);

    let result = appState.step();
    while (result.kind === 'awaiting') {
      result = appState.step(policy(result.at, result.state));
    }
    expect(appState.battleState.round).toBe(1);

    // Mid-fight, unmarked: the round sheet's own raw-field edits (the round number, the die
    // train toggle, a die override) are not config events and stay silent.
    appState.editBattleState((s) => ({ ...s, dieTrainWaits: false }));
    expect(appState.marginalNotes).toEqual([]);

    // Mid-fight, marked: a hero panel edit lands as a marginal line on the round in progress.
    appState.editBattleState(
      (s) => ({ ...s, heroes: s.heroes.map((h) => ({ ...h, strength: h.strength + 1 })) }),
      { configEvent: true },
    );
    expect(appState.marginalNotes).toEqual([{ round: 1, kind: 'config', at: expect.any(Number) }]);
  });
});

describe('the battle-end autosave and naming it (spec §10.13, §14.7, ticket 17)', () => {
  it('autosaves the moment the battle ends and exposes the entry for "Name this fight" to promote', async () => {
    const { appState, storage } = await setup();
    appState.setMode('autopilot');

    let result = appState.autopilotStep();
    for (let guard = 0; guard < 200 && result.kind !== 'done'; guard += 1) {
      result = appState.autopilotStep();
    }
    expect(result.kind).toBe('done');

    // `#autosaveOnBattleEnd` fires the save and picks up its id asynchronously; let that
    // microtask settle before reading `finishedFightAutosaveId`.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const id = appState.finishedFightAutosaveId;
    expect(id).not.toBeNull();
    const saved = await storage.history.get(id!);
    expect(saved?.record.origin).toBe('auto');
    expect(saved?.record.name).toBeNull();

    expect(await appState.nameFinishedFight('the gor at the bridge')).toBe(true);
    expect(appState.finishedFightAutosaveId).toBeNull();
    const renamed = await storage.history.get(id!);
    expect(renamed?.record.name).toBe('the gor at the bridge');
    // Promotion is the same entry renamed, not a second one.
    expect((await storage.history.list()).filter((e) => e.record.origin === 'auto')).toHaveLength(
      1,
    );
  });

  it('reports a failed rename instead of claiming the fight was named', async () => {
    const { appState, fake } = await setup();
    appState.setMode('autopilot');
    let result = appState.autopilotStep();
    for (let guard = 0; guard < 200 && result.kind !== 'done'; guard += 1) {
      result = appState.autopilotStep();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(appState.finishedFightAutosaveId).not.toBeNull();

    fake.failHistorySaves();
    expect(await appState.nameFinishedFight('the gor at the bridge')).toBe(false);
    expect(appState.saveFailed).toBe(true);
    // Still promotable: the user can try again once the disk has room.
    expect(appState.finishedFightAutosaveId).not.toBeNull();
  });

  it('clears the pointer once anything else mutates the session', async () => {
    const { appState } = await setup();
    appState.setMode('autopilot');
    let result = appState.autopilotStep();
    for (let guard = 0; guard < 200 && result.kind !== 'done'; guard += 1) {
      result = appState.autopilotStep();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(appState.finishedFightAutosaveId).not.toBeNull();

    appState.setMode('odds');
    expect(appState.finishedFightAutosaveId).toBeNull();
  });
});

/** Plays the live battle to its end, answering every decision with the auto-policy. */
function playToEnd(appState: { battleState: BattleState; step(answer?: Answer): StepResult }) {
  for (let guard = 0; guard < 200 && appState.battleState.outcome === null; guard += 1) {
    let result = appState.step();
    while (result.kind === 'awaiting') result = appState.step(policy(result.at, result.state));
  }
}

/** Fight `index` exactly as the worker plays it (`simulateOneFight`): the run's template,
 *  reseeded from the run seed, every decision answered by the auto-policy. */
function workerFight(template: BattleState, runSeed: number, index: number): BattleState {
  let result = step(reseed(template, deriveFightSeed(runSeed, index)));
  while (result.kind !== 'done') {
    result =
      result.kind === 'ready'
        ? step(result.state)
        : step(result.state, policy(result.at, result.state));
  }
  return result.state;
}

describe('opening an example fight (spec §8.4)', () => {
  it('opens exactly the fight the worker ran, even after an earlier fight left snapshots behind', async () => {
    const { appState, worker } = await setup();
    appState.editConfig((s) => ({
      ...s,
      creature: { ...s.creature, health: { unit: 'willpower', current: 999 } },
    }));
    // An earlier fight, one round in: `snapshots[0]` now holds the round-0 document.
    appState.setMode('play');
    let result = appState.step();
    while (result.kind === 'awaiting') result = appState.step(policy(result.at, result.state));
    expect(appState.snapshots.length).toBeGreaterThan(0);

    appState.setMode('odds');
    appState.runManual();
    const { runId, state: template } = worker.runs.at(-1)!;
    worker.emit({
      type: 'done',
      runId,
      aggregate: makeAggregate(),
      fightsRun: 100,
      reason: 'cap',
      runSeed: template.seed,
      elapsedMs: 5,
    });

    appState.openExampleFight(3);
    expect(appState.mode).toBe('play');
    expect(appState.battleState.round).toBe(0);
    expect(appState.snapshots).toEqual([]);

    const expected = workerFight(template, template.seed, 3);
    playToEnd(appState);
    expect(appState.battleState.outcome).toBe(expected.outcome);
    expect(appState.battleState.round).toBe(expected.round);
    expect(appState.battleState.heroes).toEqual(expected.heroes);
  });

  it('continues a live fight mid-round exactly as the worker did, adding no snapshot', async () => {
    const { appState, worker } = await setup();
    appState.editConfig((s) => ({
      ...s,
      creature: { ...s.creature, health: { unit: 'willpower', current: 999 } },
    }));
    appState.setMode('play');
    let result = appState.step();
    while (result.kind === 'awaiting') result = appState.step(policy(result.at, result.state));
    // Into round 2, one decision answered: the run continues from this half-played round.
    result = appState.step();
    if (result.kind !== 'awaiting') throw new Error('expected a pending decision');
    appState.step(policy(result.at, result.state));
    expect(appState.battleState.roundAnswers).toHaveLength(1);
    const snapshotsBefore = appState.snapshots.length;

    appState.runManual();
    const { runId, state: template } = worker.runs.at(-1)!;
    worker.emit({
      type: 'done',
      runId,
      aggregate: makeAggregate(),
      fightsRun: 100,
      reason: 'cap',
      runSeed: template.seed,
      elapsedMs: 5,
    });

    appState.openExampleFight(2);
    // Resuming the half-played round must not take it for a fresh round and snapshot it again.
    appState.step();
    expect(appState.snapshots).toHaveLength(snapshotsBefore);
    const expected = workerFight(template, template.seed, 2);
    playToEnd(appState);
    expect(appState.battleState.outcome).toBe(expected.outcome);
    expect(appState.battleState.round).toBe(expected.round);
    expect(appState.battleState.heroes).toEqual(expected.heroes);
  });

  it("does nothing once the run's numbers are stale", async () => {
    const { appState, worker } = await setup();
    appState.runManual();
    const { runId, state: template } = worker.runs.at(-1)!;
    worker.emit({
      type: 'done',
      runId,
      aggregate: makeAggregate(),
      fightsRun: 100,
      reason: 'cap',
      runSeed: template.seed,
      elapsedMs: 5,
    });
    appState.editConfig((s) => ({ ...s, dieTrainWaits: true }));

    appState.openExampleFight(0);
    expect(appState.mode).toBe('odds');
  });
});

describe('settings (spec §14.9)', () => {
  it('persists a setting through storage and updates it immediately', async () => {
    const { appState, storage } = await setup();
    appState.setSetting('manualFightCount', 5_000);
    expect(appState.settings.manualFightCount).toBe(5_000);
    expect(await storage.settings.get<number>('manualFightCount')).toBe(5_000);
  });

  it('starts from the documented defaults', async () => {
    const { appState } = await setup();
    expect(appState.settings).toEqual(DEFAULT_SETTINGS);
  });
});

function liveRecordWithSeed(seed: number): LiveRecord {
  return {
    appVersion: '1.0.0',
    mode: 'odds',
    state: createDefaultBattleState(seed),
    snapshots: [],
    winChanceTrace: [],
    aggregate: null,
    marginalNotes: [],
  };
}

describe('another tab and failed saves (spec §14.7, §14.8)', () => {
  it('re-reads the live document when another tab writes it, and says so briefly', async () => {
    vi.useFakeTimers();
    try {
      const { appState, fake } = await setup();
      fake.writeFromOtherTab(liveRecordWithSeed(77));
      await vi.waitFor(() => expect(appState.battleState.seed).toBe(77));
      expect(appState.updatedInAnotherTab).toBe(true);
      vi.advanceTimersByTime(UPDATED_ELSEWHERE_NOTE_MS);
      expect(appState.updatedInAnotherTab).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not re-run numbers another tab has already brought up to date', async () => {
    // Two tabs re-running each other's finished result would never stop: each run's progress
    // writes wake the other tab, which re-runs and wakes this one back.
    vi.useFakeTimers();
    try {
      const { worker, fake } = await setup();
      fake.writeFromOtherTab({
        ...liveRecordWithSeed(77),
        aggregate: toStoredAggregate(makeAggregate(), '1.0.0', 'current'),
      });
      await vi.advanceTimersByTimeAsync(DEFAULT_DEBOUNCE_MS);
      expect(worker.runs).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('still auto-runs a document another tab left without current numbers', async () => {
    vi.useFakeTimers();
    try {
      const { worker, fake } = await setup();
      fake.writeFromOtherTab(liveRecordWithSeed(77));
      await vi.advanceTimersByTimeAsync(DEFAULT_DEBOUNCE_MS);
      expect(worker.runs).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('while previewing, keeps the preview and swaps only the parked live document', async () => {
    const { appState, storage, fake } = await setup();
    const savedId = await storage.history.save({
      ...liveRecordWithSeed(99),
      savedAt: 1,
      name: 'saved fight',
      origin: 'manual',
      run: null,
    });
    await appState.openHistoryEntry(savedId);

    fake.writeFromOtherTab(liveRecordWithSeed(77));
    await vi.waitFor(() => expect(appState.updatedInAnotherTab).toBe(true));
    expect(appState.battleState.seed).toBe(99);

    appState.returnToLive();
    expect(appState.battleState.seed).toBe(77);
  });

  it('never writes back a read-only record from a newer build', async () => {
    const { appState, fake } = await setup();
    const newer = liveRecordWithSeed(77);
    fake.writeFromOtherTab(newer, true);
    await vi.waitFor(() => expect(appState.readOnly).toBe(true));

    appState.editConfig((state) => ({ ...state, dieTrainWaits: true }));
    expect(fake.liveRecord).toBe(newer);
  });

  it('reports a failed live save', async () => {
    const { appState, fake } = await setup();
    expect(appState.saveFailed).toBe(false);
    fake.failLiveSave();
    expect(appState.saveFailed).toBe(true);
  });

  it('reports a failed save of the outgoing live state on adopting a preview', async () => {
    const { appState, storage, fake } = await setup();
    const savedId = await storage.history.save({
      ...liveRecordWithSeed(99),
      savedAt: 1,
      name: 'saved fight',
      origin: 'manual',
      run: null,
    });
    await appState.openHistoryEntry(savedId);
    fake.failHistorySaves();

    appState.editConfig((state) => ({ ...state, dieTrainWaits: true }));
    await vi.waitFor(() => expect(appState.saveFailed).toBe(true));
  });
});

type Harness = Awaited<ReturnType<typeof setup>>;

describe('win-chance trace (spec §8.7, ticket 19)', () => {
  function finishRun(
    appState: Harness['appState'],
    worker: Harness['worker'],
    reason: 'cap' | 'user-stopped' = 'cap',
  ) {
    appState.runManual();
    const { runId } = worker.runs.at(-1)!;
    if (reason === 'user-stopped') {
      worker.emit({ type: 'cancelled', runId, reason, aggregate: makeAggregate(), fightsRun: 5 });
    } else {
      worker.emit({
        type: 'done',
        runId,
        aggregate: makeAggregate(),
        fightsRun: 100,
        reason,
        runSeed: 1,
        elapsedMs: 5,
      });
    }
  }

  it('stays empty in odds', async () => {
    const { appState, worker } = await setup();
    finishRun(appState, worker);
    expect(appState.winChanceTrace).toEqual([]);
  });

  it('records a point per completed run keyed by round, skips user-stopped runs, and step back drops later rounds', async () => {
    const { appState, worker } = await setup();
    // Sturdy enough that round 1 cannot end the fight — an ended fight starts no run.
    appState.editConfig((s) => ({
      ...s,
      creature: { ...s.creature, health: { unit: 'willpower', current: 999 } },
    }));
    appState.setMode('autopilot');
    finishRun(appState, worker, 'user-stopped');
    expect(appState.winChanceTrace).toEqual([]);
    finishRun(appState, worker);
    finishRun(appState, worker);
    expect(appState.winChanceTrace.map((p) => p.round)).toEqual([0]);

    appState.autopilotStep();
    expect(appState.battleState.round).toBe(1);
    finishRun(appState, worker);
    expect(appState.winChanceTrace.map((p) => p.round)).toEqual([0, 1]);

    appState.stepBack();
    expect(appState.winChanceTrace.map((p) => p.round)).toEqual([0]);
  });

  it('seeds the round-0 baseline from current odds numbers when leaving odds', async () => {
    const { appState, worker } = await setup();
    finishRun(appState, worker);
    appState.setMode('play');
    expect(appState.winChanceTrace.map((p) => p.round)).toEqual([0]);
  });

  it("does not let a run from a half-played round overwrite that round's point", async () => {
    const { appState, worker } = await setup();
    appState.editConfig((s) => ({
      ...s,
      creature: { ...s.creature, health: { unit: 'willpower', current: 999 } },
    }));
    appState.setMode('play');
    finishRun(appState, worker);
    const before = appState.winChanceTrace;
    const result = appState.step();
    if (result.kind !== 'awaiting') throw new Error('expected a pending decision');
    appState.step(policy(result.at, result.state));
    expect(appState.battleState.roundAnswers).toHaveLength(1);
    appState.runManual();
    worker.emit({
      type: 'done',
      runId: worker.runs.at(-1)!.runId,
      aggregate: makeAggregate({
        outcomeCounts: { ...makeAggregate().outcomeCounts, 'creature-defeated': 1 },
      }),
      fightsRun: 100,
      reason: 'cap',
      runSeed: 1,
      elapsedMs: 5,
    });
    expect(appState.winChanceTrace).toEqual(before);
  });
});

describe('history list and actions (ticket 22)', () => {
  const entry = (over: Partial<HistoryEntry>): Omit<HistoryEntry, 'id'> => ({
    appVersion: '1.0.0',
    mode: 'odds',
    state: createDefaultBattleState(99),
    snapshots: [],
    winChanceTrace: [],
    aggregate: null,
    marginalNotes: [],
    savedAt: 1,
    name: null,
    origin: 'auto',
    run: null,
    ...over,
  });

  it('adopting lists the outgoing live state as an autosave', async () => {
    const { appState, storage } = await setup();
    const id = await storage.history.save(entry({ name: 'kept', origin: 'manual' }));
    await appState.refreshHistory();
    await appState.openHistoryEntry(id);
    appState.editConfig((state) => ({ ...state, dieTrainWaits: true }));
    await vi.waitFor(() => expect(appState.historyEntries).toHaveLength(2));
    expect(appState.historyEntries.some((e) => e.origin === 'auto')).toBe(true);
  });

  it('renaming an autosave keeps it through Remove autosaves; clear all removes the rest', async () => {
    const { appState, storage } = await setup();
    const keep = await storage.history.save(entry({}));
    await storage.history.save(entry({}));
    await appState.renameHistoryEntry(keep, '  the good one ');
    await appState.renameHistoryEntry(keep + 1, '   '); // blank: ignored, not un-keeping
    await appState.removeAutosaves();
    expect(appState.historyEntries.map((e) => e.name)).toEqual(['the good one']);
    await appState.clearHistory();
    expect(appState.historyEntries).toEqual([]);
  });

  it('single delete leaves the rest', async () => {
    const { appState, storage } = await setup();
    const a = await storage.history.save(entry({ name: 'a' }));
    await storage.history.save(entry({ name: 'b' }));
    await appState.deleteHistoryEntry(a);
    expect(appState.historyEntries.map((e) => e.name)).toEqual(['b']);
  });

  it('carries the loader warnings, and a read-only entry is never adopted', async () => {
    const { appState, storage, fake } = await setup();
    const id = await storage.history.save(entry({ name: 'newer' }));
    fake.viewFlags.readOnly = true;
    fake.viewFlags.warnings = ['dropped field x'];
    await appState.openHistoryEntry(id);
    expect(appState.viewingWarnings).toEqual(['dropped field x']);
    expect(appState.readOnly).toBe(true);

    appState.editConfig((state) => ({ ...state, dieTrainWaits: true }));
    expect(appState.viewingEntry?.id).toBe(id);
    expect(fake.history).toHaveLength(1); // no autosave of the live state, nothing adopted

    appState.returnToLive();
    expect(appState.readOnly).toBe(false);
    expect(appState.viewingWarnings).toEqual([]);
  });

  it('never autosaves a read-only preview when its battle ends', async () => {
    const { appState, storage, fake } = await setup();
    appState.setMode('play');
    const id = await storage.history.save(entry({ name: 'newer', mode: 'play' }));
    fake.viewFlags.readOnly = true;
    await appState.openHistoryEntry(id);
    const before = fake.history.length;
    playToEnd(appState);
    await Promise.resolve();
    expect(fake.history).toHaveLength(before);
  });

  it('renaming the viewed entry updates the banner name', async () => {
    const { appState, storage } = await setup();
    const id = await storage.history.save(entry({ name: 'old', origin: 'manual' }));
    await appState.openHistoryEntry(id);
    await appState.renameHistoryEntry(id, 'new');
    expect(appState.viewingEntry?.name).toBe('new');
  });

  it('deleting the viewed entry returns to the live battle', async () => {
    const { appState, storage } = await setup();
    const id = await storage.history.save(entry({ name: 'gone', origin: 'manual' }));
    await appState.openHistoryEntry(id);
    await appState.deleteHistoryEntry(id);
    expect(appState.viewingEntry).toBeNull();
  });

  it('an older, slower refresh cannot overwrite a newer list', async () => {
    const { appState, storage } = await setup();
    await storage.history.save(entry({ name: 'a', origin: 'manual' }));
    const real = storage.history.summaries;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    storage.history.summaries = async () => {
      const stale = await real();
      await gate;
      return stale;
    };
    const slow = appState.refreshHistory(); // sees one entry, finishes last
    storage.history.summaries = real;
    await storage.history.save(entry({ name: 'b', origin: 'manual' }));
    await appState.refreshHistory();
    release();
    await slow;
    expect(appState.historyEntries).toHaveLength(2);
  });
});

describe('flushForReload (spec §15.3)', () => {
  it('closes storage, whose close flushes the live write queue first', async () => {
    const { appState, storage } = await setup();
    const close = vi.spyOn(storage, 'close');
    await appState.flushForReload();
    expect(close).toHaveBeenCalledOnce();
  });
});
