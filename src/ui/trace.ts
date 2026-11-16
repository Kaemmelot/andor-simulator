// Pure side of the win-chance trace strip (spec §8.7): dot geometry and the label's numbers, kept
// out of the `.svelte` file so they are unit-testable.

import type { TracePoint } from '../storage';
import { formatPercent } from './format';

export const TRACE_WIDTH = 240;
export const TRACE_HEIGHT = 64;
/** The plot area inside the SVG: room on the left for the `100 %` axis label, on the right for
 *  the current value printed beside the last dot, and below for the round numbers. */
export const PLOT_LEFT = 30;
export const PLOT_RIGHT = TRACE_WIDTH - 44;
export const PLOT_TOP = 6;
export const PLOT_BOTTOM = TRACE_HEIGHT - 14;
const MIN_DOT_RADIUS = 2.5;
const RADIUS_PER_HALF_WIDTH = 50;
/** Past this half-width a dot stops growing, so it cannot swamp the strip. */
const MAX_DRAWN_HALF_WIDTH = 0.1;
/** Fewer points than this is not a story; the strip collapses. */
export const MIN_TRACE_POINTS = 2;
/** Up to this many points every round gets its number; past it only the first and last. */
const MAX_LABELLED_ROUNDS = 8;

export interface TraceDot {
  x: number;
  y: number;
  r: number;
}

const yOf = (winChance: number): number => PLOT_TOP + (1 - winChance) * (PLOT_BOTTOM - PLOT_TOP);

/** Dots placed against round number, so gaps in the trace show as gaps; a dot grows with its own
 *  half-width, which is how an imprecise point stays visible instead of being dropped. */
export function traceDots(trace: readonly TracePoint[]): TraceDot[] {
  const last = trace.at(-1)?.round ?? 0;
  return trace.map((p) => ({
    x: PLOT_LEFT + (last === 0 ? 0 : (p.round / last) * (PLOT_RIGHT - PLOT_LEFT)),
    y: yOf(p.winChance),
    r: MIN_DOT_RADIUS + Math.min(p.halfWidth, MAX_DRAWN_HALF_WIDTH) * RADIUS_PER_HALF_WIDTH,
  }));
}

/** The y-axis reference: 0, 50 and 100 %, the middle one being the coin flip. */
export function traceGridlines(): { value: number; label: string; y: number }[] {
  return [0, 0.5, 1].map((value) => ({ value, label: `${value * 100} %`, y: yOf(value) }));
}

/** Round numbers under the dots: all of them while few, else just the first and last. */
export function traceRoundLabels(trace: readonly TracePoint[]): { round: number; x: number }[] {
  const dots = traceDots(trace);
  const labels = trace.map((p, i) => ({ round: p.round, x: dots[i]!.x }));
  return labels.length <= MAX_LABELLED_ROUNDS ? labels : [labels[0]!, labels.at(-1)!];
}

/** Whole-percent figures for the label: every reading but the last, then the last. */
export function traceLabelParts(trace: readonly TracePoint[]): {
  earlier: string;
  current: string;
} {
  const pct = (p: TracePoint): string => `${Math.round(p.winChance * 100)} %`;
  return { earlier: trace.slice(0, -1).map(pct).join(', '), current: pct(trace.at(-1)!) };
}

/** The widest half-width, as a percentage figure, when any point exceeds the auto-run's target. */
export function imprecisionLabel(trace: readonly TracePoint[], target: number): string | null {
  const widest = Math.max(...trace.map((p) => p.halfWidth));
  return widest > target ? formatPercent(widest) : null;
}
