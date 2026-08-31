// Confidence-interval arithmetic — see spec §8.2. Pure, and the only place either formula lives:
// `wilsonEstimate` for every proportion, `meanEstimate` for the one conditional mean. Wald never
// appears here (spec §8.2 — it produces intervals that cross 0 % / 100 % exactly where this app
// spends its time).

import { CONFIDENCE_LEVEL, MIN_SAMPLES_FOR_MEAN } from '../config';

// Both formulas in spec §8.2 are stated directly at z = 1.96 rather than derived from a
// confidence level via an inverse-normal-CDF routine, so `Z` is the one hardcoded number here —
// asserted against `CONFIDENCE_LEVEL` rather than silently drifting from it if that ever changes.
const Z = 1.96;
if (CONFIDENCE_LEVEL !== 0.95) {
  throw new Error('stats: Z = 1.96 is only valid for config.CONFIDENCE_LEVEL = 0.95');
}

/**
 * An estimate (spec §8.3): sampled, so it always carries a half-width. Rendered as `value ±
 * halfWidth`, never as a `[lower, upper]` bracket pair (spec §8.2).
 */
export interface Estimate {
  value: number;
  halfWidth: number;
}

/** The Wilson score bounds for `successes` out of `n` trials, at `CONFIDENCE_LEVEL`. */
export function wilsonInterval(successes: number, n: number): { lower: number; upper: number } {
  if (n === 0) return { lower: 0, upper: 0 };

  const phat = successes / n;
  const z2 = Z * Z;
  const denominator = 1 + z2 / n;
  const center = phat + z2 / (2 * n);
  const margin = Z * Math.sqrt((phat * (1 - phat)) / n + z2 / (4 * n * n));
  return {
    lower: (center - margin) / denominator,
    upper: (center + margin) / denominator,
  };
}

/**
 * `successes / n` reported with a Wilson half-width (spec §8.2) — the width is the Wilson
 * interval's, the reported value is the raw sample proportion, since the Wilson center is a
 * recentring artefact and not itself the quantity being reported.
 */
export function wilsonEstimate(successes: number, n: number): Estimate {
  const { lower, upper } = wilsonInterval(successes, n);
  return { value: n === 0 ? 0 : successes / n, halfWidth: (upper - lower) / 2 };
}

/** A Welford accumulator's running state — mean and sum-of-squared-deviations, never raw samples. */
export interface WelfordState {
  n: number;
  mean: number;
  m2: number;
}

export const EMPTY_WELFORD: WelfordState = { n: 0, mean: 0, m2: 0 };

/** Folds one more sample into `state`. Pure — `state` itself is never mutated. */
export function updateWelford(state: WelfordState, value: number): WelfordState {
  const n = state.n + 1;
  const delta = value - state.mean;
  const mean = state.mean + delta / n;
  const delta2 = value - mean;
  const m2 = state.m2 + delta * delta2;
  return { n, mean, m2 };
}

/**
 * `mean ± 1.96·s/√n` off a Welford accumulator (spec §8.2). `n` below `MIN_SAMPLES_FOR_MEAN`
 * renders as `null` (the caller shows `—`) rather than a mean with a meaningless interval — this
 * is the guard against the survived-fight count collapsing toward zero when knock-out chance is
 * high.
 */
export function meanEstimate(state: WelfordState): Estimate | null {
  if (state.n < MIN_SAMPLES_FOR_MEAN) return null;
  const variance = state.n > 1 ? state.m2 / (state.n - 1) : 0;
  const standardError = Math.sqrt(variance / state.n);
  return { value: state.mean, halfWidth: Z * standardError };
}
