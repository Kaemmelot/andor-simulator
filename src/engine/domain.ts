// The domain model — hero boards, creature presets, the dragon's cards — see spec §4.1, §4.2,
// §4.6, §9.1. Static tables only: nothing here is serialised, and nothing here is user-editable.

// ---------------------------------------------------------------------------
// Heroes
// ---------------------------------------------------------------------------

export type HeroKind = 'warrior' | 'archer' | 'dwarf' | 'wizard';

export interface HeroBoard {
  /** Willpower bands 1–6, 7–13, 14–20 (GAME_RULES.md §6). */
  dieCounts: [number, number, number];
  /** The archer: rolls one die at a time, only the last kept die counts. */
  rollsOneAtATime: boolean;
  /** The wizard: may flip one die per round onto its opposite face. */
  mayFlipOneDie: boolean;
  /** False for the archer and the wizard — a warning, not a ban (spec §4.1). */
  helmEffective: boolean;
}

export const HERO_BOARDS: Record<HeroKind, HeroBoard> = {
  warrior: {
    dieCounts: [2, 3, 4],
    rollsOneAtATime: false,
    mayFlipOneDie: false,
    helmEffective: true,
  },
  archer: {
    dieCounts: [3, 4, 5],
    rollsOneAtATime: true,
    mayFlipOneDie: false,
    helmEffective: false,
  },
  dwarf: {
    dieCounts: [1, 2, 3],
    rollsOneAtATime: false,
    mayFlipOneDie: false,
    helmEffective: true,
  },
  wizard: {
    dieCounts: [1, 1, 1],
    rollsOneAtATime: false,
    mayFlipOneDie: true,
    helmEffective: false,
  },
};

// ---------------------------------------------------------------------------
// Dice and creatures — one shape, gor through dragon (spec §4.2)
// ---------------------------------------------------------------------------

export type Die = 'd6' | 'black';

export interface DiceTable {
  die: Die;
  /** Dice count per willpower band; `null` = no field on the display (GAME_RULES.md §9). */
  counts: [number, number | null, number | null];
}

/** A hero's own-dice row as a `DiceTable` — every hero rolls plain d6s (GAME_RULES.md §6). */
export function heroDiceTable(kind: HeroKind): DiceTable {
  return { die: 'd6', counts: HERO_BOARDS[kind].dieCounts };
}

export type HealthShape =
  { unit: 'willpower'; startingValue: number } | { unit: 'lives'; startingValue: 5 };

export type CreaturePreset = 'gor' | 'skral' | 'wardrak' | 'troll' | 'towerSkral' | 'dragon';

export interface CreaturePresetData {
  /** `null` when the strength comes from a legend card (tower skral, dragon) — see the strength tables below. */
  strength: number | null;
  health: HealthShape;
  dice: DiceTable;
}

export const CREATURE_PRESETS: Record<CreaturePreset, CreaturePresetData> = {
  gor: {
    strength: 2,
    health: { unit: 'willpower', startingValue: 4 },
    dice: { die: 'd6', counts: [2, 3, 3] },
  },
  skral: {
    strength: 6,
    health: { unit: 'willpower', startingValue: 6 },
    dice: { die: 'd6', counts: [2, 3, 3] },
  },
  wardrak: {
    strength: 10,
    health: { unit: 'willpower', startingValue: 7 },
    dice: { die: 'black', counts: [1, 2, null] },
  },
  troll: {
    strength: 14,
    health: { unit: 'willpower', startingValue: 12 },
    dice: { die: 'd6', counts: [2, 3, 3] },
  },
  towerSkral: {
    strength: null,
    health: { unit: 'willpower', startingValue: 6 },
    dice: { die: 'd6', counts: [2, 3, 3] },
  },
  dragon: {
    strength: null,
    health: { unit: 'lives', startingValue: 5 },
    dice: { die: 'black', counts: [3, 3, 3] },
  },
};

// ---------------------------------------------------------------------------
// Legend-card strength tables, by difficulty × player count (GAME_RULES.md §11, §12)
// ---------------------------------------------------------------------------

export type Difficulty = 'easy' | 'normal';
export type PlayerCount = 2 | 3 | 4;
export type LegendCardStrengthTable = Record<Difficulty, Record<PlayerCount, number>>;

export const TOWER_SKRAL_STRENGTH: LegendCardStrengthTable = {
  easy: { 2: 10, 3: 20, 4: 30 },
  normal: { 2: 20, 3: 30, 4: 40 },
};

export const DRAGON_STRENGTH: LegendCardStrengthTable = {
  easy: { 2: 20, 3: 30, 4: 40 },
  normal: { 2: 30, 3: 44, 4: 58 },
};

/**
 * Card 1's willpower gain (GAME_RULES.md §12.2), preset-filled onto
 * `creature.cardWillpowerGain` at setup and never looked up by the engine while a fight runs
 * (spec §4.2, §9.1).
 */
export const CARD1_WILLPOWER_GAIN: Record<PlayerCount, number> = { 2: 4, 3: 3, 4: 2 };

// ---------------------------------------------------------------------------
// The dragon's cards — effects are data (spec §9.1)
// ---------------------------------------------------------------------------

export type CardId = 'card1' | 'card2' | 'card3' | 'card4' | 'card5';

export type Effect =
  | { kind: 'loseStrength'; amount: number; scope: 'group' | 'hero' }
  | { kind: 'loseWillpower'; amount: number; scope: 'group' | 'hero' }
  | { kind: 'gainWillpower'; amount: number; scope: 'group' }
  | { kind: 'raiseWillpower'; to: number } // card 3 draw / lose
  | { kind: 'refillBrew'; upTo: number } // card 3 win
  | { kind: 'loseItem' } // card 2 draw / lose, branch (a)
  | { kind: 'exchangeItemForStrength'; amount: number } // card 4 draw / lose
  | { kind: 'nothing' }; // card 4 win

export interface CardSection {
  effects: [Effect] | [Effect, Effect];
  /** An explicit boolean on the section, not derived (spec §9.1): a shield cancels the whole section. */
  blockable: boolean;
}

export interface DragonCard {
  id: CardId;
  win: CardSection;
  draw: CardSection;
  lose: CardSection;
}

// Card 1's `gainWillpower` amount is a sentinel, not data: the real number is
// `creature.cardWillpowerGain`, preset-filled from the player count at setup, and battle must
// never read this field for card 1 (spec §9.1). NaN rather than a plausible-looking number, so a
// reader who reaches for it by mistake gets a loud, propagating wrong answer instead of a quiet
// one.
const CARD1_GAIN_UNUSED = NaN;

export const DRAGON_CARDS: DragonCard[] = [
  {
    id: 'card1',
    win: { effects: [{ kind: 'loseStrength', amount: 2, scope: 'group' }], blockable: true },
    draw: {
      effects: [{ kind: 'gainWillpower', amount: CARD1_GAIN_UNUSED, scope: 'group' }],
      blockable: false,
    },
    lose: {
      effects: [{ kind: 'gainWillpower', amount: CARD1_GAIN_UNUSED, scope: 'group' }],
      blockable: false,
    },
  },
  {
    id: 'card2',
    win: {
      effects: [
        { kind: 'loseWillpower', amount: 4, scope: 'hero' },
        { kind: 'loseWillpower', amount: 6, scope: 'group' },
      ],
      blockable: true,
    },
    draw: {
      effects: [{ kind: 'loseItem' }, { kind: 'loseStrength', amount: 2, scope: 'group' }],
      blockable: true,
    },
    lose: {
      effects: [{ kind: 'loseItem' }, { kind: 'loseStrength', amount: 2, scope: 'group' }],
      blockable: true,
    },
  },
  {
    id: 'card3',
    win: { effects: [{ kind: 'refillBrew', upTo: 2 }], blockable: false },
    draw: { effects: [{ kind: 'raiseWillpower', to: 14 }], blockable: false },
    lose: { effects: [{ kind: 'raiseWillpower', to: 10 }], blockable: false },
  },
  {
    id: 'card4',
    win: { effects: [{ kind: 'nothing' }], blockable: false },
    draw: { effects: [{ kind: 'exchangeItemForStrength', amount: 2 }], blockable: false },
    lose: { effects: [{ kind: 'exchangeItemForStrength', amount: 2 }], blockable: false },
  },
  {
    id: 'card5',
    win: {
      effects: [
        { kind: 'loseWillpower', amount: 3, scope: 'hero' },
        { kind: 'loseWillpower', amount: 5, scope: 'group' },
      ],
      blockable: true,
    },
    draw: { effects: [{ kind: 'loseStrength', amount: 1, scope: 'hero' }], blockable: true },
    lose: { effects: [{ kind: 'loseStrength', amount: 2, scope: 'hero' }], blockable: true },
  },
];
