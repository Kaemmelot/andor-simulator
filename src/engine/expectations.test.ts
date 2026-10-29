import { describe, expect, it } from 'vitest';
import {
  ARCHER_OPTIMAL_STOPPING,
  BLACK_DIE_EXPECTED_VALUE,
  RUNE_STONE_ROWS,
  archerOptimalStopping,
  blackDieWinsEveryShippedRow,
  expectedValue,
  resolveValue,
} from './expectations';

// The eight expectation assertions of spec §5.10.
describe('the eight published expectations', () => {
  it('archer optimal stopping: 3.500 / 4.250 / 4.667 / 4.944 / 5.130', () => {
    expect(ARCHER_OPTIMAL_STOPPING[1].expectedValue).toBeCloseTo(3.5, 3);
    expect(ARCHER_OPTIMAL_STOPPING[2].expectedValue).toBeCloseTo(4.25, 3);
    expect(ARCHER_OPTIMAL_STOPPING[3].expectedValue).toBeCloseTo(4.667, 3);
    expect(ARCHER_OPTIMAL_STOPPING[4].expectedValue).toBeCloseTo(4.944, 3);
    expect(ARCHER_OPTIMAL_STOPPING[5].expectedValue).toBeCloseTo(5.13, 3);
  });

  it('the large black die: 8.667', () => {
    expect(expectedValue('black', 1, false)).toBeCloseTo(8.667, 3);
  });

  it('two black dice with sums: 12.222', () => {
    expect(expectedValue('black', 2, true)).toBeCloseTo(12.222, 3);
  });

  it('helm with three d6: 6.306', () => {
    expect(expectedValue('d6', 3, true)).toBeCloseTo(6.306, 3);
  });
});

describe('archerOptimalStopping', () => {
  it('is forced on the last die, keeping whatever it shows', () => {
    expect(archerOptimalStopping(1).keepAt).toBe(1);
  });

  it('keeps the current die at increasing thresholds as more dice remain', () => {
    expect(archerOptimalStopping(2).keepAt).toBe(4);
    expect(archerOptimalStopping(3).keepAt).toBe(5);
    expect(archerOptimalStopping(4).keepAt).toBe(5);
    expect(archerOptimalStopping(5).keepAt).toBe(5);
  });

  it('is memoised: repeated calls return the same computed value', () => {
    expect(archerOptimalStopping(4)).toEqual(archerOptimalStopping(4));
  });
});

describe('resolveValue', () => {
  it('is the highest single without the helm', () => {
    expect(resolveValue([4, 3, 3], false)).toBe(4);
  });

  it('is max(highest single, best identical sum) with the helm', () => {
    // GAME_RULES.md §7 / spec §5.10: 4/3/3 with the helm is 6, not 4.
    expect(resolveValue([4, 3, 3], true)).toBe(6);
    expect(resolveValue([6, 6, 6], true)).toBe(18);
    expect(resolveValue([1, 2, 3], true)).toBe(3);
  });
});

describe('expectedValue', () => {
  it('matches the plain (highest single) row of the rune-stone table', () => {
    expect(expectedValue('d6', 1, false)).toBeCloseTo(3.5, 3);
    expect(expectedValue('d6', 2, false)).toBeCloseTo(4.472, 3);
    expect(expectedValue('d6', 3, false)).toBeCloseTo(4.958, 3);
    expect(expectedValue('d6', 4, false)).toBeCloseTo(5.245, 3);
    expect(expectedValue('d6', 5, false)).toBeCloseTo(5.431, 3);
  });

  it('matches the helm (best identical sum) row of the rune-stone table', () => {
    expect(expectedValue('d6', 1, true)).toBeCloseTo(3.5, 3);
    expect(expectedValue('d6', 2, true)).toBeCloseTo(5.056, 3);
    expect(expectedValue('d6', 3, true)).toBeCloseTo(6.306, 3);
    expect(expectedValue('d6', 4, true)).toBeCloseTo(7.528, 3);
    expect(expectedValue('d6', 5, true)).toBeCloseTo(8.754, 3);
  });

  it('is memoised: repeated calls return the identical cached value', () => {
    expect(expectedValue('black', 2, true)).toBe(expectedValue('black', 2, true));
  });
});

describe('the rune-stone comparison', () => {
  it('comes out black for every shipped row (spec §7.6)', () => {
    expect(RUNE_STONE_ROWS.length).toBeGreaterThan(0);
    expect(blackDieWinsEveryShippedRow()).toBe(true);
    for (const row of RUNE_STONE_ROWS) {
      expect(BLACK_DIE_EXPECTED_VALUE).toBeGreaterThan(row.expectedValue);
    }
  });

  it('gives the black die its published expected value', () => {
    expect(BLACK_DIE_EXPECTED_VALUE).toBeCloseTo(8.667, 3);
  });
});
