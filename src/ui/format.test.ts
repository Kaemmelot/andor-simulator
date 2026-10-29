import { describe, expect, it } from 'vitest';
import {
  collapseHistogramTo7,
  formatMeanEstimate,
  formatNumber,
  formatPercent,
  formatPercentEstimate,
  formatSigned,
  fullHistogram,
} from './format';

describe('formatPercent', () => {
  it('renders a proportion as a percentage, one decimal place', () => {
    expect(formatPercent(0.623)).toBe('62.3');
    expect(formatPercent(0)).toBe('0.0');
    expect(formatPercent(1)).toBe('100.0');
  });
});

describe('formatNumber', () => {
  it('rounds to one decimal place', () => {
    expect(formatNumber(3.14159)).toBe('3.1');
  });
});

describe('formatPercentEstimate', () => {
  it('scales both value and half-width by 100', () => {
    expect(formatPercentEstimate({ value: 0.623, halfWidth: 0.018 })).toEqual({
      value: '62.3',
      halfWidth: '1.8',
    });
  });
});

describe('formatMeanEstimate', () => {
  it('leaves the scale alone, unlike a proportion', () => {
    expect(formatMeanEstimate({ value: 12.34, halfWidth: 0.9 })).toEqual({
      value: '12.3',
      halfWidth: '0.9',
    });
  });
});

describe('collapseHistogramTo7', () => {
  it('keeps bins 1-6 as-is and folds the rest into 7+', () => {
    const bins = [10, 20, 30, 5, 3, 2, 1, 1, 0, ...new Array(11).fill(0)];
    expect(collapseHistogramTo7(bins)).toEqual([
      { label: '1', count: 10 },
      { label: '2', count: 20 },
      { label: '3', count: 30 },
      { label: '4', count: 5 },
      { label: '5', count: 3 },
      { label: '6', count: 2 },
      { label: '7+', count: 2 },
    ]);
  });

  it('is a no-op fold when nothing lands past round 6', () => {
    const bins = [1, 2, 3, 4, 5, 6, ...new Array(14).fill(0)];
    expect(collapseHistogramTo7(bins).at(-1)).toEqual({ label: '7+', count: 0 });
  });
});

describe('fullHistogram', () => {
  it('labels every bin 1-20 with no folding', () => {
    const bins = new Array(20).fill(0).map((_, i) => i);
    const full = fullHistogram(bins);
    expect(full).toHaveLength(20);
    expect(full[0]).toEqual({ label: '1', count: 0 });
    expect(full[19]).toEqual({ label: '20', count: 19 });
  });
});

describe('formatSigned', () => {
  it('prints a sign on every value, zero included', () => {
    expect(formatSigned(2)).toBe('+2');
    expect(formatSigned(0)).toBe('+0');
    expect(formatSigned(-1)).toBe('-1');
  });
});
