// Pure logic behind the creature card's preset re-fill (spec §13.5, ticket 14): "choosing a
// preset or changing difficulty / player count re-fills the fields; editing a field afterwards
// simply wins." That second half needs no bookkeeping here — `applyCreaturePreset` only ever runs
// again when the caller decides a preset/difficulty/player-count change happened, never on a
// plain field edit, so a field edit is simply never overwritten until the next such change.

import {
  CARD1_WILLPOWER_GAIN,
  CREATURE_PRESETS,
  DRAGON_STRENGTH,
  TOWER_SKRAL_STRENGTH,
  type CreaturePreset,
  type CreatureState,
  type Difficulty,
  type HeroState,
} from '../engine';

export type PlayerCountValue = 2 | 3 | 4;

/** "The effective player count" (spec §4.3): the override if the user set one, else the number of
 *  participating heroes, clamped to the 2-4 the legend-card tables are indexed by. */
export function effectivePlayerCount(
  heroes: readonly HeroState[],
  override: number | null,
): PlayerCountValue {
  const raw = override ?? heroes.filter((hero) => hero.participating).length;
  return Math.min(4, Math.max(2, raw)) as PlayerCountValue;
}

/** Re-fills every preset-derived field of `creature`: strength (the preset's own number, or the
 *  legend table for the tower skral / dragon), the health starting value, the dice table and
 *  card 1's willpower gain. `name` and `note` are left untouched — a preset supplies a display
 *  fallback for the name (spec §4.3), not a value to overwrite a custom one. Any dragon stack is
 *  unpinned and cleared: the next reseed deals a fresh one for the newly chosen creature. */
export function applyCreaturePreset(
  creature: CreatureState,
  preset: CreaturePreset,
  difficulty: Difficulty,
  playerCount: PlayerCountValue,
): CreatureState {
  const data = CREATURE_PRESETS[preset];
  const strength =
    data.strength ??
    (preset === 'towerSkral' ? TOWER_SKRAL_STRENGTH : DRAGON_STRENGTH)[difficulty][playerCount];
  const health: CreatureState['health'] =
    data.health.unit === 'lives'
      ? { unit: 'lives' }
      : { unit: 'willpower', current: data.health.startingValue };

  return {
    ...creature,
    presetKind: preset,
    strength,
    health,
    dice: data.dice,
    cardWillpowerGain: CARD1_WILLPOWER_GAIN[playerCount],
    dragonCards: [],
    dragonCardsPinned: false,
  };
}
