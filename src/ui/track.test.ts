import { describe, expect, it } from 'vitest';
import {
  bandColorForCell,
  clampToTrack,
  commitDigitBuffer,
  trackRows,
  trackStepForKey,
  type TrackBand,
} from './track';

describe('trackRows', () => {
  it('breaks willpower 1–20 into 7/7/6 rows, like the printed board', () => {
    expect(trackRows(1, 20, 7)).toEqual([
      [1, 2, 3, 4, 5, 6, 7],
      [8, 9, 10, 11, 12, 13, 14],
      [15, 16, 17, 18, 19, 20],
    ]);
  });

  // The shipped willpower track (spec §13.2 as amended): the printed 0 is what makes the rows
  // break 7/7/7 *and* line up with the die-count bands at 6 and 13. `Track` refuses the 0 through
  // `minSelectable`; `trackRows` only lays it out.
  it('breaks willpower 0–20 into three rows of seven', () => {
    expect(trackRows(0, 20, 7)).toEqual([
      [0, 1, 2, 3, 4, 5, 6],
      [7, 8, 9, 10, 11, 12, 13],
      [14, 15, 16, 17, 18, 19, 20],
    ]);
  });

  it('breaks strength 1–14 into 7/7 rows', () => {
    expect(trackRows(1, 14, 7)).toEqual([
      [1, 2, 3, 4, 5, 6, 7],
      [8, 9, 10, 11, 12, 13, 14],
    ]);
  });
});

describe('bandColorForCell', () => {
  const bands: TrackBand[] = [
    { upTo: 6, color: 'lo' },
    { upTo: 13, color: 'mid' },
    { upTo: 20, color: 'hi' },
  ];

  it('picks the band whose upTo first covers the cell', () => {
    expect(bandColorForCell(1, bands)).toBe('lo');
    expect(bandColorForCell(6, bands)).toBe('lo');
    expect(bandColorForCell(7, bands)).toBe('mid');
    expect(bandColorForCell(13, bands)).toBe('mid');
    expect(bandColorForCell(14, bands)).toBe('hi');
    expect(bandColorForCell(20, bands)).toBe('hi');
  });

  it('is undefined for an unbanded track', () => {
    expect(bandColorForCell(5, [])).toBeUndefined();
  });

  it('is undefined past the last band', () => {
    expect(bandColorForCell(21, bands)).toBeUndefined();
  });
});

describe('clampToTrack', () => {
  it('clamps to the bounds', () => {
    expect(clampToTrack(0, 1, 20)).toBe(1);
    expect(clampToTrack(99, 1, 20)).toBe(20);
    expect(clampToTrack(11, 1, 20)).toBe(11);
  });

  it('rounds a fractional value', () => {
    expect(clampToTrack(11.6, 1, 20)).toBe(12);
  });
});

describe('trackStepForKey', () => {
  it('maps the arrow keys to ±1', () => {
    expect(trackStepForKey('ArrowLeft', 7)).toEqual({ kind: 'delta', amount: -1 });
    expect(trackStepForKey('ArrowDown', 7)).toEqual({ kind: 'delta', amount: -1 });
    expect(trackStepForKey('ArrowRight', 7)).toEqual({ kind: 'delta', amount: 1 });
    expect(trackStepForKey('ArrowUp', 7)).toEqual({ kind: 'delta', amount: 1 });
  });

  it('maps PageUp/PageDown to ±rowSize', () => {
    expect(trackStepForKey('PageDown', 7)).toEqual({ kind: 'delta', amount: -7 });
    expect(trackStepForKey('PageUp', 7)).toEqual({ kind: 'delta', amount: 7 });
  });

  it('maps Home/End to the bounds', () => {
    expect(trackStepForKey('Home', 7)).toEqual({ kind: 'bound', to: 'min' });
    expect(trackStepForKey('End', 7)).toEqual({ kind: 'bound', to: 'max' });
  });

  it('maps a digit to a digit step', () => {
    expect(trackStepForKey('4', 7)).toEqual({ kind: 'digit', digit: '4' });
    expect(trackStepForKey('0', 7)).toEqual({ kind: 'digit', digit: '0' });
  });

  it('maps Escape to clear', () => {
    expect(trackStepForKey('Escape', 7)).toEqual({ kind: 'clear' });
  });

  it('maps anything else to none', () => {
    expect(trackStepForKey('Tab', 7)).toEqual({ kind: 'none' });
    expect(trackStepForKey('a', 7)).toEqual({ kind: 'none' });
  });
});

describe('commitDigitBuffer', () => {
  it('is null for an empty buffer', () => {
    expect(commitDigitBuffer('', 1, 20)).toBeNull();
  });

  it('parses and clamps the buffer', () => {
    expect(commitDigitBuffer('17', 1, 20)).toBe(17);
    expect(commitDigitBuffer('99', 1, 20)).toBe(20);
    expect(commitDigitBuffer('0', 1, 20)).toBe(1);
  });
});
