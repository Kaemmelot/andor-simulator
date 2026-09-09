// Minimal fixture builders shared by storage's own tests — a smaller mirror of
// `engine/battle.test.ts`'s builders, since storage never needs a battle that can actually be
// stepped, only one that round-trips through the persisted schema faithfully.

import { SCHEMA_VERSION } from '../../config';
import type { BattleState, CreatureState, HeroState } from '../../engine';
import type { HistoryEntry, LiveRecord } from '../types';

export function makeHero(overrides: Partial<HeroState> = {}): HeroState {
  return {
    kind: 'warrior',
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

export function makeCreature(overrides: Partial<CreatureState> = {}): CreatureState {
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

export function makeState(overrides: Partial<BattleState> = {}): BattleState {
  return {
    schemaVersion: SCHEMA_VERSION,
    seed: 12345,
    prngState: 12345,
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

export function makeLiveRecord(overrides: Partial<LiveRecord> = {}): LiveRecord {
  return {
    appVersion: '1.0.0',
    mode: 'odds',
    state: makeState(),
    snapshots: [],
    pendingAnswers: [],
    decisionLog: [],
    winChanceTrace: [],
    aggregate: null,
    marginalNotes: [],
    ...overrides,
  };
}

export function makeHistoryEntry(
  overrides: Partial<Omit<HistoryEntry, 'id'>> = {},
): Omit<HistoryEntry, 'id'> {
  return {
    savedAt: Date.now(),
    name: null,
    origin: 'auto',
    run: null,
    ...makeLiveRecord(),
    ...overrides,
  };
}
