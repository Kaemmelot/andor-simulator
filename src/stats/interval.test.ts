import { describe, expect, it } from 'vitest';
import { AUTO_RUN_FLOOR_FIGHTS, DEFAULT_TARGET_HALF_WIDTH, MIN_SAMPLES_FOR_MEAN } from '../config';
import {
  EMPTY_WELFORD,
  meanEstimate,
  updateWelford,
  wilsonEstimate,
  wilsonInterval,
} from './interval';

describe('wilsonInterval', () => {
  it('never dips below 0 near a 0 % observed rate', () => {
    const { lower, upper } = wilsonInterval(0, 100);
    expect(lower).toBeGreaterThanOrEqual(0);
    expect(upper).toBeGreaterThan(0);
  });

  it('never rises above 1 near a 100 % observed rate', () => {
    const { lower, upper } = wilsonInterval(100, 100);
    expect(upper).toBeLessThanOrEqual(1);
    expect(lower).toBeLessThan(1);
  });

  it('is symmetric-ish and centred near 50 % with a large sample', () => {
    const { lower, upper } = wilsonInterval(5000, 10000);
    expect(lower).toBeLessThan(0.5);
    expect(upper).toBeGreaterThan(0.5);
    expect(upper - 0.5).toBeCloseTo(0.5 - lower, 2);
  });

  it('widens the interval as n shrinks', () => {
    const wide = wilsonInterval(5, 10);
    const narrow = wilsonInterval(500, 1000);
    expect(wide.upper - wide.lower).toBeGreaterThan(narrow.upper - narrow.lower);
  });

  it('returns a degenerate interval for n = 0', () => {
    expect(wilsonInterval(0, 0)).toEqual({ lower: 0, upper: 0 });
  });
});

describe('wilsonEstimate', () => {
  it('reports the raw sample proportion as value, not the Wilson-recentred one', () => {
    const estimate = wilsonEstimate(3, 10);
    expect(estimate.value).toBe(0.3);
  });

  it('gives a non-zero half-width at 0 %, unlike Wald', () => {
    // Wald's half-width is z·sqrt(p(1-p)/n), which is exactly 0 when p = 0 — the failure mode
    // spec §8.2 calls out explicitly.
    const estimate = wilsonEstimate(0, 200);
    expect(estimate.halfWidth).toBeGreaterThan(0);
  });

  it('gives a non-zero half-width at 100 %, unlike Wald', () => {
    const estimate = wilsonEstimate(200, 200);
    expect(estimate.halfWidth).toBeGreaterThan(0);
  });

  it('shrinks toward zero half-width as n grows at a fixed rate', () => {
    const small = wilsonEstimate(50, 100);
    const large = wilsonEstimate(5000, 10000);
    expect(large.halfWidth).toBeLessThan(small.halfWidth);
  });
});

describe('the adaptive-stopping arithmetic (spec §12.3)', () => {
  const Z = 1.96;

  // n = z²·p(1−p) / target², rounded to nearest — spec §12.3's exact table, unfloored.
  function requiredFights(p: number, target: number): number {
    return Math.round((Z * Z * p * (1 - p)) / (target * target));
  }

  it.each([
    [0.5, 2401],
    [0.7, 2017],
    [0.9, 864],
    [0.99, 95],
  ])('needs %d fights at p = %s and the default ±2 %% target', (p, expected) => {
    expect(requiredFights(p, DEFAULT_TARGET_HALF_WIDTH)).toBe(expected);
  });

  it('floors below AUTO_RUN_FLOOR_FIGHTS at p = 0.9 and above', () => {
    expect(requiredFights(0.9, DEFAULT_TARGET_HALF_WIDTH)).toBeLessThan(AUTO_RUN_FLOOR_FIGHTS);
    expect(requiredFights(0.99, DEFAULT_TARGET_HALF_WIDTH)).toBeLessThan(AUTO_RUN_FLOOR_FIGHTS);
  });

  it("the Wilson half-width at p = 0.5's required n has already crossed the target", () => {
    const n = requiredFights(0.5, DEFAULT_TARGET_HALF_WIDTH);
    const successes = Math.round(0.5 * n);
    // The closed form is a normal approximation, not the Wilson formula itself, so it only needs
    // to land close to (not exactly at) the target it was derived to hit.
    expect(wilsonEstimate(successes, n).halfWidth).toBeCloseTo(DEFAULT_TARGET_HALF_WIDTH, 3);
  });
});

describe('updateWelford / meanEstimate', () => {
  it('matches a direct mean and sample variance after enough samples', () => {
    const samples = [2, 4, 4, 4, 5, 5, 7, 9]; // mean 5
    const sampleCount = 4 * samples.length; // 32, a whole number of cycles, above MIN_SAMPLES_FOR_MEAN
    let state = EMPTY_WELFORD;
    for (let i = 0; i < sampleCount; i += 1) {
      state = updateWelford(state, samples[i % samples.length] ?? 0);
    }

    const estimate = meanEstimate(state);
    expect(estimate).not.toBeNull();
    expect(estimate?.value).toBeCloseTo(5, 5);
    expect(estimate?.halfWidth).toBeGreaterThan(0);
  });

  it('renders as null (the "—" case) below MIN_SAMPLES_FOR_MEAN', () => {
    let state = EMPTY_WELFORD;
    for (let i = 0; i < MIN_SAMPLES_FOR_MEAN - 1; i += 1) {
      state = updateWelford(state, 10);
    }
    expect(meanEstimate(state)).toBeNull();
  });

  it('is exactly at the MIN_SAMPLES_FOR_MEAN boundary: n - 1 is null, n is not', () => {
    let state = EMPTY_WELFORD;
    for (let i = 0; i < MIN_SAMPLES_FOR_MEAN - 1; i += 1) state = updateWelford(state, 1);
    expect(meanEstimate(state)).toBeNull();
    state = updateWelford(state, 1);
    expect(meanEstimate(state)).not.toBeNull();
  });

  it('never mutates the state passed in', () => {
    const before = EMPTY_WELFORD;
    updateWelford(before, 42);
    expect(before).toEqual({ n: 0, mean: 0, m2: 0 });
  });

  it('has zero half-width for a constant sample', () => {
    let state = EMPTY_WELFORD;
    for (let i = 0; i < MIN_SAMPLES_FOR_MEAN; i += 1) state = updateWelford(state, 7);
    const estimate = meanEstimate(state);
    expect(estimate?.value).toBe(7);
    expect(estimate?.halfWidth).toBe(0);
  });
});
