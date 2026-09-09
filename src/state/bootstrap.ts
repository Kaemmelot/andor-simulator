// The very first live document (spec §14.1) — built only when `storage.live.read()` comes back
// `undefined`, meaning this is the app's first ever open. Deliberately unambitious: one hero of
// each kind against a gor, at values that satisfy `validate()` with no errors. Ticket 14's config
// cards are expected to let the user replace every field of it; this only has to be legal, not
// well-chosen.

import {
  CARD1_WILLPOWER_GAIN,
  CREATURE_PRESETS,
  type BattleState,
  type CreatureState,
  type HeroKind,
  type HeroState,
  reseed,
} from '../engine';
import {
  DEFAULT_BREW_THRESHOLD,
  DEFAULT_ITEMS_POLICY,
  DEFAULT_SHIELD_THRESHOLD,
  DEFAULT_STRENGTH_THRESHOLD,
  SCHEMA_VERSION,
} from '../config';

const HERO_ORDER: HeroKind[] = ['warrior', 'dwarf', 'archer', 'wizard'];

function makeHero(kind: HeroKind): HeroState {
  return {
    kind,
    participating: true,
    currentWillpower: 14,
    strength: 5,
    wpModifier: 0,
    strModifier: 0,
    hours: 7,
    overtime: 3,
    retreatThreshold: 0,
    items: { helm: false, runeStones: false, brewPortions: 2, shieldUses: 2, herbs: [] },
    locks: { brew: false, shield: false },
  };
}

function makeCreature(): CreatureState {
  const preset = CREATURE_PRESETS.gor;
  return {
    presetKind: 'gor',
    name: null,
    note: '',
    strength: preset.strength ?? 0,
    health: { unit: 'willpower', current: preset.health.startingValue },
    dice: preset.dice,
    wpModifier: 0,
    strModifier: 0,
    dragonCards: [],
    dragonCardsPinned: false,
    cardWillpowerGain: CARD1_WILLPOWER_GAIN[4],
  };
}

/** A structurally-valid round-0 configuration, reseeded with `seed` (spec §11.7's "held run
 *  seed" — the caller supplies the first draw). */
export function createDefaultBattleState(seed: number): BattleState {
  const template: BattleState = {
    schemaVersion: SCHEMA_VERSION,
    seed: 0,
    prngState: 0,
    round: 0,
    outcome: null,
    dieTrainWaits: false,
    heroes: HERO_ORDER.map(makeHero),
    allies: { thorald: false, dwarves: false },
    creature: makeCreature(),
    setup: { difficulty: 'normal', playerCountOverride: null },
    policy: {
      itemsPolicy: DEFAULT_ITEMS_POLICY,
      shieldThreshold: DEFAULT_SHIELD_THRESHOLD,
      brewThreshold: DEFAULT_BREW_THRESHOLD,
      strengthThreshold: DEFAULT_STRENGTH_THRESHOLD,
    },
    log: [],
    roundAnswers: [],
    roundDieOverrides: [],
  };
  return reseed(template, seed);
}
