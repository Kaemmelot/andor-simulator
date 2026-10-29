import { describe, expect, it } from 'vitest';
import { imprecisionLabel, traceDots, traceLabelParts } from './trace';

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
});
