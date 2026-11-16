import { describe, expect, it } from 'vitest';
import {
  imprecisionLabel,
  traceDots,
  traceGridlines,
  traceLabelParts,
  traceRoundLabels,
} from './trace';

const pt = (round: number, winChance: number, halfWidth = 0.01) => ({
  round,
  winChance,
  halfWidth,
});

describe('trace', () => {
  it('places dots by round number, leaving gaps, and sizes them by half-width', () => {
    const [a, b, c] = traceDots([pt(0, 0.6), pt(1, 0.5, 0.08), pt(4, 0.4)]);
    expect(b!.x - a!.x).toBeCloseTo((c!.x - b!.x) / 3);
    expect(b!.r).toBeGreaterThan(a!.r);
  });

  it('labels the last reading as current', () => {
    expect(traceLabelParts([pt(0, 0.62), pt(1, 0.55), pt(2, 0.38)])).toEqual({
      earlier: '62 %, 55 %',
      current: '38 %',
    });
  });

  it('reports imprecision only past the target', () => {
    expect(imprecisionLabel([pt(0, 0.5, 0.01)], 0.02)).toBeNull();
    expect(imprecisionLabel([pt(0, 0.5, 0.01), pt(1, 0.5, 0.05)], 0.02)).toBe('5.0');
  });

  it('draws gridlines at 0, 50 and 100 % that dots of those values sit on', () => {
    const lines = traceGridlines();
    expect(lines.map((l) => l.label)).toEqual(['0 %', '50 %', '100 %']);
    const [zero, half, full] = traceDots([pt(0, 0, 0), pt(1, 0.5, 0), pt(2, 1, 0)]);
    expect(lines.map((l) => l.y)).toEqual([zero!.y, half!.y, full!.y]);
    expect(full!.y).toBeLessThan(zero!.y);
  });

  it('labels every round up to eight points, then only the first and last', () => {
    const few = [pt(0, 0.5), pt(1, 0.5), pt(3, 0.5)];
    expect(traceRoundLabels(few).map((l) => l.round)).toEqual([0, 1, 3]);
    expect(traceRoundLabels(few).map((l) => l.x)).toEqual(traceDots(few).map((d) => d.x));

    const many = Array.from({ length: 9 }, (_, i) => pt(i, 0.5));
    expect(traceRoundLabels(many).map((l) => l.round)).toEqual([0, 8]);
  });
});
