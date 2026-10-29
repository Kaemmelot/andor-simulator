// Die rolling on top of rng — see spec §5.10. All of §7's fiddly arithmetic in one place, kept
// separate from `battle` and testable alone: resolving a willpower row into a dice count, rolling
// a die, the brew doubling and the wizard's flip. Resolving a hand with the helm is
// `expectations.resolveValue`, shared with the exact enumerations.

import { type Die, type DiceTable } from './domain';
import { DIE_FACES } from './expectations';
import { type PrngState, next } from './rng';

/** Which willpower band (0, 1, 2) a value falls in — GAME_RULES.md §6, §9: 1–6, 7–13, 14–20. */
export function willpowerBand(effectiveWillpower: number): 0 | 1 | 2 {
  if (effectiveWillpower <= 6) return 0;
  if (effectiveWillpower <= 13) return 1;
  return 2;
}

/**
 * The dice count for a willpower value against a dice table. Throws on a `null` band — every real
 * hero and creature board keeps its current willpower inside a band that has a count; a `null`
 * reached here means the state has been edited into a shape the table was never meant to answer,
 * which is `validate`'s job to warn about, not `dice`'s job to paper over.
 */
export function diceCountForWillpower(table: DiceTable, effectiveWillpower: number): number {
  const band = willpowerBand(effectiveWillpower);
  const count = table.counts[band];
  if (count === null) {
    throw new Error(`${table.die} has no dice count for willpower band ${band}`);
  }
  return count;
}

/** One die of `die`'s face set, uniformly. */
export function rollDie(die: Die, prngState: PrngState): [face: number, next: PrngState] {
  const faces = DIE_FACES[die];
  const [value, nextState] = next(prngState);
  const index = Math.min(faces.length - 1, Math.floor(value * faces.length));
  const face = faces[index];
  if (face === undefined) throw new Error('unreachable: die index out of range');
  return [face, nextState];
}

const D6_OPPOSITE: Record<number, number> = { 1: 6, 6: 1, 2: 5, 5: 2, 3: 4, 4: 3 };
// Physical faces are 6–10, 6–10, 8–12 (GAME_RULES.md §6.4); the two 6s and two 10s are
// interchangeable by value, so the flip is defined value-to-value, not face-to-face.
const BLACK_OPPOSITE: Record<number, number> = { 6: 10, 10: 6, 8: 12, 12: 8 };

/** The wizard's flip target: a die's value on its opposite face (GAME_RULES.md §6.4). */
export function oppositeFace(die: Die, face: number): number {
  const table = die === 'd6' ? D6_OPPOSITE : BLACK_OPPOSITE;
  const opposite = table[face];
  if (opposite === undefined) throw new Error(`${face} is not a face of ${die}`);
  return opposite;
}

/**
 * The witch's brew: doubles the highest single die, forfeiting any helm sum (spec §5.4, R3e;
 * GAME_RULES.md §7).
 */
export function brewDoubledValue(faces: readonly number[]): number {
  return 2 * Math.max(...faces);
}
