// Pure side of the win-chance trace strip (spec §8.7): dot geometry and the label's numbers, kept
// out of the `.svelte` file so they are unit-testable.

import type { TracePoint } from '../storage';
import { formatPercent } from './format';

export const TRACE_WIDTH = 100;
export const TRACE_HEIGHT = 24;
const PAD = 4;
const MIN_DOT_RADIUS = 1.5;
const RADIUS_PER_HALF_WIDTH = 30;
/** Past this half-width a dot stops growing, so it cannot swamp the strip. */
const MAX_DRAWN_HALF_WIDTH = 0.1;
/** Fewer points than this is not a story; the strip collapses. */
export const MIN_TRACE_POINTS = 2;

export interface TraceDot {
  x: number;
  y: number;
  r: number;
}

/** Dots placed against round number, so gaps in the trace show as gaps; a dot grows with its own
 *  half-width, which is how an imprecise point stays visible instead of being dropped. */
export function traceDots(trace: readonly TracePoint[]): TraceDot[] {
  const last = trace.at(-1)?.round ?? 0;
  return trace.map((p) => ({
    x: PAD + (last === 0 ? 0 : (p.round / last) * (TRACE_WIDTH - 2 * PAD)),
    y: PAD + (1 - p.winChance) * (TRACE_HEIGHT - 2 * PAD),
    r: MIN_DOT_RADIUS + Math.min(p.halfWidth, MAX_DRAWN_HALF_WIDTH) * RADIUS_PER_HALF_WIDTH,
  }));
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
