// Exact expected-value arithmetic by enumeration — see spec §5.10, §7.1, §7.6. Pure, and
// memoised at module level keyed by (die type, dice count, helm) — the cache is bounded by row
// shapes, not by fights, so it carries none of the mid-battle-edit hazard that forbids memoising
// inside the engine (spec §5.3, §5.10).

import { HERO_BOARDS, type Die } from './domain';

/**
 * Exported for `dice` (spec §5.10): the actual face set each die type can land on, shared so the
 * two modules never drift on what a "black die roll" or "d6 roll" means.
 */
export const DIE_FACES: Record<Die, readonly number[]> = {
  d6: [1, 2, 3, 4, 5, 6],
  // Not a 1–6 die: 6 and 10 each come up twice as often as 8 or 12 (GAME_RULES.md §10).
  black: [6, 6, 8, 10, 10, 12],
};

function* enumerateOutcomes(faces: readonly number[], diceCount: number): Generator<number[]> {
  if (diceCount === 0) {
    yield [];
    return;
  }
  for (const face of faces) {
    for (const rest of enumerateOutcomes(faces, diceCount - 1)) {
      yield [face, ...rest];
    }
  }
}

/**
 * A hero's or creature's resolved die value: `max(highest single, best identical sum)` when
 * identical dice may be added (the helm, or a creature's innate ability) — GAME_RULES.md §7, §9.
 * Exported for `dice` (spec §5.10), which resolves the same way for an actually-rolled hand.
 */
export function resolveValue(faces: readonly number[], identicalSumEnabled: boolean): number {
  const highestSingle = Math.max(...faces);
  if (!identicalSumEnabled) return highestSingle;

  const sumsByFace = new Map<number, number>();
  for (const face of faces) {
    sumsByFace.set(face, (sumsByFace.get(face) ?? 0) + face);
  }
  const bestIdenticalSum = Math.max(...sumsByFace.values());
  return Math.max(highestSingle, bestIdenticalSum);
}

const expectedValueCache = new Map<string, number>();

/**
 * Exact `E[resolved die value]` for `diceCount` dice of `die`, rolled simultaneously, with or
 * without the ability to add identical dice (the helm, or a creature's innate ability).
 */
export function expectedValue(die: Die, diceCount: number, identicalSumEnabled: boolean): number {
  const key = `${die}|${diceCount}|${identicalSumEnabled}`;
  const cached = expectedValueCache.get(key);
  if (cached !== undefined) return cached;

  const faces = DIE_FACES[die];
  let total = 0;
  let count = 0;
  for (const outcome of enumerateOutcomes(faces, diceCount)) {
    total += resolveValue(outcome, identicalSumEnabled);
    count += 1;
  }
  const value = total / count;
  expectedValueCache.set(key, value);
  return value;
}

// ---------------------------------------------------------------------------
// The archer's optimal-stopping table (spec §7.1, GAME_RULES.md §6.3)
// ---------------------------------------------------------------------------

export interface ArcherStoppingRow {
  expectedValue: number;
  /** The face at or above which the archer keeps the current die; forced (any face) at 1. */
  keepAt: number;
}

const archerStoppingCache = new Map<number, ArcherStoppingRow>();

/**
 * Backward induction over the dice still to roll, current one included. `diceRemaining === 1` is
 * forced — the archer must keep whatever the last die shows.
 */
export function archerOptimalStopping(diceRemaining: number): ArcherStoppingRow {
  const cached = archerStoppingCache.get(diceRemaining);
  if (cached !== undefined) return cached;

  if (diceRemaining <= 1) {
    const row: ArcherStoppingRow = { expectedValue: expectedValue('d6', 1, false), keepAt: 1 };
    archerStoppingCache.set(diceRemaining, row);
    return row;
  }

  const continuation = archerOptimalStopping(diceRemaining - 1).expectedValue;
  const faces = DIE_FACES.d6;
  const value = faces.reduce((sum, face) => sum + Math.max(face, continuation), 0) / faces.length;
  const row: ArcherStoppingRow = { expectedValue: value, keepAt: Math.ceil(continuation) };
  archerStoppingCache.set(diceRemaining, row);
  return row;
}

export const ARCHER_OPTIMAL_STOPPING: Record<1 | 2 | 3 | 4 | 5, ArcherStoppingRow> = {
  1: archerOptimalStopping(1),
  2: archerOptimalStopping(2),
  3: archerOptimalStopping(3),
  4: archerOptimalStopping(4),
  5: archerOptimalStopping(5),
};

// ---------------------------------------------------------------------------
// The rune-stone comparison (spec §7.6) — arithmetic, not tuning, so it stays out of config.ts.
// ---------------------------------------------------------------------------

/** The large black die's expected value: rolled alone, since a rune-stone carrier rolls one. */
export const BLACK_DIE_EXPECTED_VALUE = expectedValue('black', 1, false);

interface RuneStoneRow {
  label: string;
  expectedValue: number;
}

/**
 * Every row a hero can actually field (spec §7.6): every (hero, band, helm) combination that
 * exists on a real hero board — **not** every (dice count, helm) combination in the abstract.
 * Five dice only ever comes from the archer, and the archer is barred from the helm (§7), so a
 * five-dice-with-helm row — the one combination that would beat the black die — never appears
 * here, because no hero can actually field it.
 */
export const RUNE_STONE_ROWS: RuneStoneRow[] = Object.entries(HERO_BOARDS).flatMap(
  ([kind, board]) => {
    const helmOptions = board.helmEffective ? [false, true] : [false];
    return board.dieCounts.flatMap((diceCount, bandIndex) =>
      helmOptions.map((helm) => ({
        label: `${kind}, band ${bandIndex + 1}, ${diceCount} dice${helm ? ', helm' : ''}`,
        expectedValue: board.rollsOneAtATime
          ? archerOptimalStopping(diceCount).expectedValue
          : expectedValue('d6', diceCount, helm),
      })),
    );
  },
);

/**
 * True iff the black die beats every shipped row — the reason the rune-stone carrier always
 * rolls it, every band, every round (spec §7.6). Asserted by a test, so the assumption becomes
 * visible the moment a row changes.
 */
export function blackDieWinsEveryShippedRow(): boolean {
  return RUNE_STONE_ROWS.every((row) => BLACK_DIE_EXPECTED_VALUE > row.expectedValue);
}
