import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, SAFETY_ROUND_LIMIT } from '../config';
import {
  type Answer,
  type BattleState,
  type CreatureState,
  type DecisionPoint,
  type DieOverride,
  type HeroState,
  type StepResult,
  loadBattleState,
  reseed,
  step,
} from './battle';
import { type HeroKind } from './domain';
import { createPrngState } from './rng';

// ---------------------------------------------------------------------------
// Fixture builders — a config is a battle state with no holes (spec §4.3).
// ---------------------------------------------------------------------------

function makeHero(kind: HeroKind, overrides: Partial<HeroState> = {}): HeroState {
  return {
    kind,
    participating: true,
    currentWillpower: 10,
    strength: 5,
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
    cardWillpowerGain: 4,
    ...overrides,
  };
}

function makeState(overrides: Partial<BattleState> = {}): BattleState {
  const seed = overrides.seed ?? 12345;
  return {
    schemaVersion: SCHEMA_VERSION,
    seed,
    prngState: createPrngState(seed),
    round: 0,
    outcome: null,
    dieTrainWaits: false,
    heroes: [makeHero('warrior')],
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

/** Picks the first legal option unless a per-decision-point override says otherwise. */
function defaultPick(dp: DecisionPoint): Answer['value'] {
  const [first] = dp.legalOptions;
  if (first === undefined) throw new Error('a decision point with no legal options');
  return first;
}

function answerFor(dp: DecisionPoint, pick: (dp: DecisionPoint) => Answer['value']): Answer {
  return { id: dp.id, value: pick(dp), answerer: 'human', rationale: { kind: 'human' } } as Answer;
}

/** Drives `step` to a terminal outcome, answering every suspension via `pick`. */
function runToOutcome(
  initial: BattleState,
  pick: (dp: DecisionPoint) => Answer['value'] = defaultPick,
): BattleState {
  let result = step(initial);
  for (let guard = 0; guard < 2000; guard += 1) {
    if (result.kind === 'done') return result.state;
    if (result.kind === 'ready') {
      result = step(result.state);
      continue;
    }
    result = step(result.state, answerFor(result.at, pick));
  }
  throw new Error('runToOutcome: exceeded the test guard without reaching an outcome');
}

// ---------------------------------------------------------------------------
// A configuration is a battle state with no holes (spec §4.3)
// ---------------------------------------------------------------------------

describe('a round-0 configuration', () => {
  it('has no `start` — `step` on round 0 runs round 1', () => {
    const state = makeState();
    const result = step(state);
    expect(result.state.round).toBe(0);
    if (result.kind !== 'awaiting') throw new Error('expected an awaiting suspension');
    expect(result.at.round).toBe(1);
  });

  it('rejects being stepped again once it has an outcome', () => {
    const finished = runToOutcome(
      makeState({ heroes: [makeHero('warrior', { hours: 0, overtime: 0 })] }),
    );
    expect(finished.outcome).not.toBeNull();
    expect(() => step(finished)).toThrow(/already ended/);
  });
});

// ---------------------------------------------------------------------------
// Determinism and reseed (spec §16.3)
// ---------------------------------------------------------------------------

describe('determinism', () => {
  it('plays identically, round for round, from the same seed', () => {
    const a = runToOutcome(makeState({ seed: 777 }));
    const b = runToOutcome(makeState({ seed: 777 }));
    expect(a.log).toEqual(b.log);
    expect(a.outcome).toBe(b.outcome);
    expect(a.heroes).toEqual(b.heroes);
    expect(a.creature).toEqual(b.creature);
  });

  it('plays differently from a different seed (statistically, over many fights)', () => {
    const outcomes = new Set<string>();
    for (let seed = 1; seed <= 30; seed += 1) {
      const finished = runToOutcome(makeState({ seed }));
      outcomes.add(JSON.stringify(finished.log));
    }
    expect(outcomes.size).toBeGreaterThan(1);
  });
});

describe('reseed', () => {
  it('returns a deep, independent copy with a new seed and prng state', () => {
    const original = makeState({ seed: 1 });
    const copy = reseed(original, 2);

    expect(copy.seed).toBe(2);
    expect(copy.prngState).not.toBe(original.prngState);
    expect(copy).not.toBe(original);
    expect(copy.heroes).not.toBe(original.heroes);
    expect(copy.creature).not.toBe(original.creature);

    // Fight n never inherits fight n − 1's item uses: mutating the copy must not reach the original.
    copy.heroes[0]!.items.brewPortions = 2;
    expect(original.heroes[0]!.items.brewPortions).toBe(0);
  });

  it('leaves the original seed’s battle untouched', () => {
    const original = makeState({ seed: 5 });
    const before = structuredCloneCompat(original);
    reseed(original, 6);
    expect(original).toEqual(before);
  });

  /** Steps `initial` with `pick` until `stopAt` says the pending decision is the one to pause on. */
  function pauseAt(
    initial: BattleState,
    stopAt: (dp: DecisionPoint, seen: number) => boolean,
    pick: (dp: DecisionPoint) => Answer['value'] = defaultPick,
  ): Extract<StepResult, { kind: 'awaiting' }> {
    let result = step(initial);
    for (let seen = 0; seen < 500; seen += 1) {
      if (result.kind !== 'awaiting') throw new Error('the round committed before the pause point');
      if (stopAt(result.at, seen)) return result;
      result = step(result.state, answerFor(result.at, pick));
    }
    throw new Error('pauseAt: no pause point');
  }

  it('mid-round, keeps every die already drawn and lets only the rest vary (spec §11.6)', () => {
    const paused = pauseAt(
      makeState({ heroes: [makeHero('archer', { currentWillpower: 14 })] }),
      (dp) => dp.id === 'DP-ARCHER-STOP' && dp.diceRolled === 2,
      (dp) => (dp.id === 'DP-ARCHER-STOP' ? 'continue' : defaultPick(dp)),
    );
    if (paused.at.id !== 'DP-ARCHER-STOP') throw new Error('unreachable');

    const laterFaces = new Set<number>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const resumed = step(reseed(paused.state, seed));
      if (resumed.kind !== 'awaiting' || resumed.at.id !== 'DP-ARCHER-STOP') {
        throw new Error('expected the reseeded fight to pause on the same archer stop');
      }
      expect(resumed.at.die).toBe(paused.at.die);
      const onward = step(
        resumed.state,
        answerFor(resumed.at, () => 'continue'),
      );
      if (onward.kind === 'awaiting' && onward.at.id === 'DP-ARCHER-STOP')
        laterFaces.add(onward.at.die);
    }
    expect(laterFaces.size).toBeGreaterThan(1);
  });

  it('mid-round, replays answers whose existence depended on the dice (the second shield)', () => {
    const shielded = { items: { ...makeHero('warrior').items, shieldUses: 2 as const } };
    const paused = pauseAt(
      makeState({
        heroes: [makeHero('warrior', shielded), makeHero('dwarf', shielded)],
        // Strong enough that the heroes usually lose a round, close enough that a reroll often wins.
        creature: makeCreature({ strength: 20, health: { unit: 'willpower', current: 30 } }),
      }),
      (dp, seen) => dp.id === 'DP-SHIELD' && dp.hero === 'dwarf' && seen > 0,
      (dp) => (dp.id === 'DP-SHIELD' ? 'no-shield' : defaultPick(dp)),
    );
    for (let seed = 1; seed <= 40; seed += 1) {
      const resumed = step(reseed(paused.state, seed));
      expect(resumed.kind === 'awaiting' && resumed.at).toEqual(paused.at);
    }
  });

  it('mid-round, leaves an override the table already set as it was', () => {
    const paused = pauseAt(
      makeState({ heroes: [makeHero('archer', { currentWillpower: 14 })] }),
      (dp) => dp.id === 'DP-ARCHER-STOP',
    );
    const override = { value: 6, replacedValue: 2 };
    const copy = reseed({ ...paused.state, roundDieOverrides: [override] }, 99);
    expect(copy.roundDieOverrides).toEqual([override]);
  });

  it('between rounds, pins nothing', () => {
    expect(reseed(makeState(), 7).roundDieOverrides).toEqual([]);
  });
});

function structuredCloneCompat<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

// ---------------------------------------------------------------------------
// No invariants outside the state object (spec §5.3)
// ---------------------------------------------------------------------------

describe('playing on from an edited state', () => {
  it('accepts a mid-battle hand-edit and keeps going', () => {
    // Deep buffers on both sides: round 1 can neither kill the creature nor knock the hero out,
    // so this is guaranteed to land on 'ready' rather than 'done'.
    const configured = makeState({
      heroes: [makeHero('warrior', { currentWillpower: 1000 })],
      creature: makeCreature({ health: { unit: 'willpower', current: 1000 } }),
    });
    const roundOne = runToReady(configured);

    // A table edit: the willpower track is bumped up between rounds.
    const edited: BattleState = {
      ...roundOne,
      heroes: roundOne.heroes.map((h) => ({ ...h, currentWillpower: h.currentWillpower + 100 })),
    };

    const result = step(edited);
    expect(result.state.round).toBe(1); // unchanged until round 2 completes
    if (result.kind !== 'awaiting') throw new Error('expected an awaiting suspension');
    if (result.at.id !== 'DP-RETREAT') throw new Error('expected DP-RETREAT first');
    expect(result.at.effectiveWillpower).toBe(edited.heroes[0]!.currentWillpower);
  });
});

function runToReady(
  initial: BattleState,
  pick: (dp: DecisionPoint) => Answer['value'] = defaultPick,
): BattleState {
  let result = step(initial);
  for (let guard = 0; guard < 2000; guard += 1) {
    if (result.kind === 'ready' || result.kind === 'done') return result.state;
    result = step(result.state, answerFor(result.at, pick));
  }
  throw new Error('runToReady: exceeded the test guard');
}

// ---------------------------------------------------------------------------
// Within-round replay (spec §5.2)
// ---------------------------------------------------------------------------

describe('within-round replay', () => {
  it('rejects an answer to the wrong decision point', () => {
    const state = makeState();
    const first = step(state);
    if (first.kind !== 'awaiting') throw new Error('expected an awaiting suspension');
    const wrongAnswer: Answer = {
      id: 'DP-SHIELD',
      value: 'no-shield',
      answerer: 'human',
      rationale: { kind: 'human' },
    };
    expect(() => step(first.state, wrongAnswer)).toThrow(/expected an answer to/);
  });

  it('rejects an answer that is not among the legal options', () => {
    const state = makeState();
    const first = step(state);
    if (first.kind !== 'awaiting') throw new Error('expected an awaiting suspension');
    if (first.at.id !== 'DP-RETREAT') throw new Error('expected DP-RETREAT first');
    const illegal: Answer = {
      id: 'DP-RETREAT',
      value: 'sit-down' as never,
      answerer: 'human',
      rationale: { kind: 'human' },
    };
    expect(() => step(first.state, illegal)).toThrow(/not a legal answer/);
  });

  it('compares object-valued answers by their fields: an unknown herb token is illegal', () => {
    const herbs = [{ bonus: 3 as const, locked: false }];
    const warrior = makeHero('warrior', {
      items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 0, herbs },
    });
    const human = { answerer: 'human' as const, rationale: { kind: 'human' as const } };
    let result = step(makeState({ heroes: [warrior] }));
    if (result.kind !== 'awaiting') throw new Error('expected DP-RETREAT');
    result = step(result.state, { id: 'DP-RETREAT', value: 'stay', ...human });
    if (result.kind !== 'awaiting' || result.at.id !== 'DP-HERB') {
      throw new Error('expected DP-HERB after the warrior rolled');
    }
    const herbState = result.state;
    expect(() =>
      step(herbState, { id: 'DP-HERB', value: { decision: 'use', tokenIndex: 1 }, ...human }),
    ).toThrow(/not a legal answer/);
    expect(() =>
      step(herbState, { id: 'DP-HERB', value: { decision: 'use', tokenIndex: 0 }, ...human }),
    ).not.toThrow();
  });

  it('keeps the round-start heroes/creature fixed while roundAnswers grows, never mutating them', () => {
    // The archer rolls one die at a time and yields DP-ARCHER-STOP before every die but the last;
    // always answering 'continue' forces every one of those decisions to fire, guaranteeing
    // several suspensions inside round 1 (DP-RETREAT, then three DP-ARCHER-STOPs) before it ends.
    const state = makeState({ heroes: [makeHero('archer')] });
    const pick: (dp: DecisionPoint) => Answer['value'] = (dp) =>
      dp.id === 'DP-ARCHER-STOP' ? 'continue' : defaultPick(dp);

    let result = step(state);
    if (result.kind !== 'awaiting') throw new Error('expected round 1 to suspend at least once');
    const roundStartHeroes = result.state.heroes;
    const roundStartCreature = result.state.creature;
    let suspensions = 0;

    while (result.kind === 'awaiting') {
      expect(result.state.heroes).toBe(roundStartHeroes);
      expect(result.state.creature).toBe(roundStartCreature);
      expect(result.state.roundAnswers).toHaveLength(suspensions);
      suspensions += 1;
      result = step(result.state, answerFor(result.at, pick));
    }
    expect(suspensions).toBe(4); // DP-RETREAT + three DP-ARCHER-STOPs (a 4-dice row, band 1)
  });

  it('recomputes identically when replayed twice from the same mid-round state', () => {
    // Calling `step` again on the very same 'awaiting' state — the "recompute from round-start
    // plus ordered answers" path — must be side-effect-free and answer-order-independent of
    // anything but the state object itself.
    const state = makeState({ heroes: [makeHero('archer')] });
    const first = step(state);
    if (first.kind !== 'awaiting') throw new Error('expected an awaiting suspension');

    const replayA = step(first.state);
    const replayB = step(first.state);
    expect(replayA).toEqual(replayB);
  });
});

// ---------------------------------------------------------------------------
// Die overrides (spec §10.4, ticket 16)
// ---------------------------------------------------------------------------

describe('die overrides', () => {
  /** Drives a solo warrior's single round to its close, given optional overrides on the round's
   *  draws, answering `DP-RETREAT` with `stay` (the only other decision his uncontested round
   *  asks) and returning the whole `StepResult` — a test can read the hero's resolved die value
   *  or faces off `roundProgress` (spec §10.8's committed line), and the round's own `prngState`
   *  off `state`, without a full multi-round `runToOutcome` (which cannot be compared draw-for-
   *  draw across two runs once an override changes which round the fight ends on). Band 0 at
   *  `currentWillpower: 5` rolls **two** d6 (`HERO_BOARDS.warrior.dieCounts`), so the round's
   *  first two draws (index 0, 1) are the warrior's whole hand; a solo warrior with no items and
   *  no archer resolves — hero row, then the creature's row (R4) — to `done` off this one answer. */
  function runWarriorRound(
    overrides: (DieOverride | null)[] = [],
  ): Extract<StepResult, { kind: 'done' | 'ready' }> {
    const state: BattleState = {
      ...makeState({ heroes: [makeHero('warrior', { currentWillpower: 5 })] }),
      roundDieOverrides: overrides,
    };
    let result = step(state);
    if (result.kind !== 'awaiting' || result.at.id !== 'DP-RETREAT') {
      throw new Error('expected DP-RETREAT first');
    }
    result = step(result.state, {
      id: 'DP-RETREAT',
      value: 'stay',
      answerer: 'human',
      rationale: { kind: 'human' },
    });
    if (result.kind === 'awaiting') throw new Error('expected the round to finish uncontested');
    return result;
  }

  it('lets an override replace a drawn face, and the round settles on the overridden value', () => {
    // Overriding both of the warrior's draws pins his resolved value exactly — asserting against
    // a *natural* roll would be coincidence-prone (the un-overridden die can still be the larger
    // of the two and win `resolveValue`'s max, as it did for the seed this suite pins).
    const overridden = runWarriorRound([
      { value: 1, replacedValue: -1 },
      { value: 1, replacedValue: -1 },
    ]);
    expect(overridden.roundProgress.heroes[0]?.dieValue).toBe(1);
    expect(overridden.roundProgress.heroes[0]?.diceFaces).toEqual([1, 1]);
  });

  it('advances the PRNG identically whether or not a draw is overridden — the app draws regardless', () => {
    const natural = runWarriorRound();
    const overridden = runWarriorRound([{ value: 1, replacedValue: -1 }]);
    // Same round, same participants, same number of draws either way — only the face handed back
    // at index 0 differs, never how far the PRNG stream advances to produce it.
    expect(overridden.state.prngState).toBe(natural.state.prngState);
  });

  it('resets to `[]` when the round commits, exactly like `roundAnswers`', () => {
    const result = runWarriorRound([{ value: 3, replacedValue: -1 }]);
    expect(result.state.roundDieOverrides).toEqual([]);
    expect(result.state.roundAnswers).toEqual([]);
  });

  it('lets an unoverridden draw (a `null` hole) fall through to the natural roll', () => {
    const natural = runWarriorRound();
    const naturalFirstFace = natural.roundProgress.heroes[0]?.diceFaces[0];
    // Only the second draw is overridden; the first must fall through to the same natural face.
    const result = runWarriorRound([null, { value: 6, replacedValue: -1 }]);
    expect(result.roundProgress.heroes[0]?.diceFaces).toEqual([naturalFirstFace, 6]);
  });
});

// ---------------------------------------------------------------------------
// Temporary modifiers (spec §5.6, §5.7)
// ---------------------------------------------------------------------------

describe('temporary modifiers', () => {
  it('effective willpower ≤ 0 at round start is a leave, not a knock-out', () => {
    const hero = makeHero('warrior', { currentWillpower: 5, wpModifier: -5 });
    const state = makeState({ heroes: [hero] });
    const result = step(state);
    if (result.kind !== 'awaiting') throw new Error('expected an awaiting suspension');
    if (result.at.id !== 'DP-RETREAT') throw new Error('expected DP-RETREAT first');
    expect(result.at.effectiveWillpower).toBe(0);
    expect(result.at.legalOptions).toEqual(['leave']);

    const afterLeave = step(
      result.state,
      answerFor(result.at, () => 'leave'),
    );
    if (afterLeave.kind !== 'done') throw new Error('the only hero left; expected withdrawal');
    expect(afterLeave.state.outcome).toBe('withdrawal');
    // Not a knock-out: untouched willpower, no strength loss.
    expect(afterLeave.state.heroes[0]!.currentWillpower).toBe(5);
    expect(afterLeave.state.heroes[0]!.strength).toBe(hero.strength);
  });

  it('pays the overtime cost from the buffer first, never driving currentWillpower negative', () => {
    // Overtime legality reads *effective* willpower (spec §5.7): a hero with a big temporary
    // buffer and almost no current willpower is legally allowed to pay. The 2-point cost must
    // come out of the buffer first, the same way a round loss does, or currentWillpower goes
    // negative.
    const hero = makeHero('warrior', {
      currentWillpower: 1,
      wpModifier: 10,
      hours: 0,
      overtime: 1,
      strength: 1000, // guarantees this hero's group wins the round outright: R6 never touches it
    });
    const finished = runToReady(makeState({ heroes: [hero] }), (dp) =>
      dp.id === 'DP-OVERTIME' ? 'pay' : defaultPick(dp),
    );
    expect(finished.heroes[0]!.currentWillpower).toBe(1); // fully covered by the buffer
    expect(finished.heroes[0]!.overtime).toBe(0);
  });

  it('clears every temporary modifier at the close of the round', () => {
    const hero = makeHero('warrior', { wpModifier: 3, strModifier: 2 });
    const creature = makeCreature({ wpModifier: 1, strModifier: 1 });
    const finished = runToReady(makeState({ heroes: [hero], creature }));
    expect(finished.heroes[0]!.wpModifier).toBe(0);
    expect(finished.heroes[0]!.strModifier).toBe(0);
    expect(finished.creature.wpModifier).toBe(0);
    expect(finished.creature.strModifier).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// The shield is reactive and resolves before knock-out (spec §5.4 R5b)
// ---------------------------------------------------------------------------

describe('the shield', () => {
  it('protects its raiser from an otherwise knock-out loss', () => {
    const hero = makeHero('warrior', {
      currentWillpower: 3,
      strength: 1,
      items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 1, herbs: [] },
    });
    // A creature the hero group cannot possibly out-value: forces a loss every round.
    const creature = makeCreature({ strength: 200, health: { unit: 'willpower', current: 1000 } });
    const state = makeState({ heroes: [hero], creature });

    const finished = runToReady(state, (dp) => {
      if (dp.id === 'DP-SHIELD') return 'shield';
      return defaultPick(dp);
    });

    expect(finished.heroes[0]!.currentWillpower).toBe(3); // shielded: no loss at all
    expect(finished.heroes[0]!.items.shieldUses).toBe(0); // but the use is spent
    expect(finished.heroes[0]!.participating).toBe(true); // never knocked out
  });

  it('a hero who declines the shield takes the loss and can be knocked out', () => {
    const hero = makeHero('warrior', {
      currentWillpower: 3,
      strength: 1,
      items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 1, herbs: [] },
    });
    const creature = makeCreature({ strength: 200, health: { unit: 'willpower', current: 1000 } });
    const state = makeState({ heroes: [hero], creature });

    const finished = runToOutcome(state, (dp) => {
      if (dp.id === 'DP-SHIELD') return 'no-shield';
      return defaultPick(dp);
    });

    expect(finished.outcome).toBe('heroes-defeated');
    expect(finished.heroes[0]!.items.shieldUses).toBe(1); // never spent
  });
});

// ---------------------------------------------------------------------------
// The outcome taxonomy (spec §5.5)
// ---------------------------------------------------------------------------

describe('outcomes', () => {
  it('is withdrawal when the last hero leaves pre-round', () => {
    const state = makeState({ heroes: [makeHero('warrior')] });
    const finished = runToOutcome(state, (dp) =>
      dp.id === 'DP-RETREAT' ? 'leave' : defaultPick(dp),
    );
    expect(finished.outcome).toBe('withdrawal');
    // Leaving is pre-round only and pays no hour.
    expect(finished.heroes[0]!.hours).toBe(state.heroes[0]!.hours);
  });

  it('aborts at the safety round limit rather than running forever', () => {
    // Both sides start with far more of a buffer than 20 rounds of small dice swings can drain.
    const hero = makeHero('warrior', {
      currentWillpower: 1000,
      strength: 1000,
      hours: SAFETY_ROUND_LIMIT + 5,
    });
    const creature = makeCreature({
      strength: 1000,
      health: { unit: 'willpower', current: 1000 },
    });
    const finished = runToOutcome(makeState({ heroes: [hero], creature }));
    expect(finished.outcome).toBe('aborted');
    expect(finished.round).toBe(SAFETY_ROUND_LIMIT);
  });
});

// ---------------------------------------------------------------------------
// The lenient reader (spec §5.9)
// ---------------------------------------------------------------------------

describe('loadBattleState', () => {
  it('silently defaults a field a minor bump only added', () => {
    const raw = JSON.parse(JSON.stringify(makeState())) as Record<string, unknown>;
    delete raw.dieTrainWaits;
    const { state, warnings } = loadBattleState(raw);
    expect(state.dieTrainWaits).toBe(false);
    expect(warnings).toEqual([]);
  });

  it('silently ignores an unrecognised field when the major version still matches (a minor addition)', () => {
    const raw = JSON.parse(JSON.stringify(makeState())) as Record<string, unknown>;
    raw.newlyAddedField = 'from a minor bump of this same major';
    const { state, warnings } = loadBattleState(raw);
    expect(state).not.toHaveProperty('newlyAddedField');
    expect(warnings).toEqual([]);
  });

  it('drops an unrecognised top-level field and names it in a warning, on a major mismatch', () => {
    const raw = JSON.parse(JSON.stringify(makeState())) as Record<string, unknown>;
    raw.schemaVersion = '0.5.0'; // an older major than SCHEMA_VERSION
    raw.legacyField = 'from an old build';
    const { state, warnings } = loadBattleState(raw);
    expect(state).not.toHaveProperty('legacyField');
    expect(warnings.some((w) => w.includes('legacyField'))).toBe(true);
  });

  it('stamps an older-version state with the current schemaVersion, so the worker accepts it', () => {
    const raw = JSON.parse(JSON.stringify(makeState())) as Record<string, unknown>;
    raw.schemaVersion = '1.0.0';
    expect(loadBattleState(raw).state.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it('never fails to load, even from garbage input', () => {
    expect(() => loadBattleState(null)).not.toThrow();
    expect(() => loadBattleState(undefined)).not.toThrow();
    expect(() => loadBattleState('not an object')).not.toThrow();
    expect(() => loadBattleState({})).not.toThrow();
  });

  it('coerces a missing or null dragonCards to [] with a warning', () => {
    const rawMissing = JSON.parse(JSON.stringify(makeState())) as {
      creature: Record<string, unknown>;
    };
    delete rawMissing.creature.dragonCards;
    const missing = loadBattleState(rawMissing);
    expect(missing.state.creature.dragonCards).toEqual([]);
    expect(missing.warnings.some((w) => w.includes('dragon-card'))).toBe(true);

    const rawNull = JSON.parse(JSON.stringify(makeState())) as {
      creature: Record<string, unknown>;
    };
    rawNull.creature.dragonCards = null;
    const nullCase = loadBattleState(rawNull);
    expect(nullCase.state.creature.dragonCards).toEqual([]);
    expect(nullCase.warnings.some((w) => w.includes('dragon-card'))).toBe(true);
  });

  it('loads a higher major schemaVersion read-only', () => {
    const raw = JSON.parse(JSON.stringify(makeState())) as Record<string, unknown>;
    raw.schemaVersion = '99.0.0';
    const { readOnly } = loadBattleState(raw);
    expect(readOnly).toBe(true);
  });

  it('loads the current or a lower major version resumable', () => {
    const raw = JSON.parse(JSON.stringify(makeState())) as Record<string, unknown>;
    const { readOnly } = loadBattleState(raw);
    expect(readOnly).toBe(false);
  });
});

describe('the round as played (spec §10.2, §10.8)', () => {
  const human = { answerer: 'human' as const, rationale: { kind: 'human' as const } };

  /** The uneventful answer to whatever is pending — enough to walk a round to its end. */
  function uneventful(at: DecisionPoint): Answer {
    switch (at.id) {
      case 'DP-RETREAT':
        return { id: 'DP-RETREAT', value: 'stay', ...human };
      case 'DP-OVERTIME':
        return { id: 'DP-OVERTIME', value: 'pay', ...human };
      case 'DP-RUNESTONE':
        return { id: 'DP-RUNESTONE', value: 'own-dice', ...human };
      case 'DP-ARCHER-STOP':
        return { id: 'DP-ARCHER-STOP', value: 'stop', ...human };
      case 'DP-WIZARD-FLIP':
        return { id: 'DP-WIZARD-FLIP', value: { decision: 'decline' }, ...human };
      case 'DP-BREW':
        return { id: 'DP-BREW', value: 'decline', ...human };
      case 'DP-HERB':
        return { id: 'DP-HERB', value: { decision: 'none' }, ...human };
      case 'DP-SHIELD':
        return { id: 'DP-SHIELD', value: 'no-shield', ...human };
      case 'DP-CARD':
        throw new Error('no dragon in this test');
    }
  }

  function answerEverything(state: BattleState) {
    let result = step(state);
    while (result.kind === 'awaiting') {
      result = step(result.state, uneventful(result.at));
    }
    return result;
  }

  it('carries the creature`s own die value once R4 has rolled, and not before', () => {
    const state = makeState({ heroes: [makeHero('warrior'), makeHero('wizard')] });
    const first = step(state);
    if (first.kind !== 'awaiting') throw new Error('expected a first decision point');
    // Nothing has rolled at the round`s first decision, the creature least of all: it rolls after
    // every hero, which is why the foot reads `creature —` for most of a round.
    expect(first.at.roundProgress.creature.dieValue).toBeNull();

    // `answerEverything` only returns once the round has committed, so `roundProgress` is the
    // round as it was played.
    const finished = answerEverything(state);
    expect(finished.roundProgress.creature.dieValue).not.toBeNull();
    expect(finished.roundProgress.creature.strength).toBe(state.creature.strength);
  });

  it('is the round that produced the result, not its aftermath', () => {
    const state = makeState({ heroes: [makeHero('warrior'), makeHero('wizard')] });
    const finished = answerEverything(state);
    // Every hero`s die is in it, which no committed BattleState carries — that is the whole
    // reason the round sheet gets `roundProgress` back on the boundary result.
    for (const hero of finished.roundProgress.heroes) {
      expect(hero.dieValue).not.toBeNull();
    }
  });
});
