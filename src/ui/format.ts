// Pure number formatting for the rail (spec §8.2, §13.1): every reported estimate is one decimal
// place, `value ± halfWidth`, never a `[lo, hi]` bracket pair — kept out of the `.svelte` files so
// the rounding rule is unit-testable without a component harness.

import type { Estimate } from '../stats';

const DECIMALS = 1;

/** A proportion's percentage figure, one decimal place — the caller supplies the `%` and the
 *  `±` glyph, since neither is a translatable word. */
export function formatPercent(value: number): string {
  return (value * 100).toFixed(DECIMALS);
}

/** Any other quantity (mean rounds, willpower left), one decimal place (spec §8.2). */
export function formatNumber(value: number): string {
  return value.toFixed(DECIMALS);
}

/** A temporary modifier as the round sheet prints it: `+2`, `+0`, `-1`. */
export function formatSigned(value: number): string {
  return value >= 0 ? `+${value}` : String(value);
}

/** `estimate.value` and `estimate.halfWidth`, both already ×100 and rounded — for a proportion. */
export function formatPercentEstimate(estimate: Estimate): { value: string; halfWidth: string } {
  return { value: formatPercent(estimate.value), halfWidth: formatPercent(estimate.halfWidth) };
}

/** For the one conditional mean (spec §8.2) — same rounding, no ×100. */
export function formatMeanEstimate(estimate: Estimate): { value: string; halfWidth: string } {
  return { value: formatNumber(estimate.value), halfWidth: formatNumber(estimate.halfWidth) };
}

export interface HistogramBin {
  label: string;
  count: number;
}

/** Tier 3's collapsed-by-default histogram (spec §8.6): bins 1-6 individually, everything from 7
 *  up folded into one `7+` bin. `bins` is the full 20-bin `roundHistogram` — index `i` is round
 *  `i + 1` (spec §17.2). */
export function collapseHistogramTo7(bins: readonly number[]): HistogramBin[] {
  const collapsed: HistogramBin[] = [];
  for (let round = 1; round <= 6; round += 1) {
    collapsed.push({ label: String(round), count: bins[round - 1] ?? 0 });
  }
  const overflow = bins.slice(6).reduce((sum, count) => sum + count, 0);
  collapsed.push({ label: '7+', count: overflow });
  return collapsed;
}

/** Tier 3's "Show all 20" toggle — the full histogram, labelled 1-20 (spec §8.6). */
export function fullHistogram(bins: readonly number[]): HistogramBin[] {
  return bins.map((count, index) => ({ label: String(index + 1), count }));
}
