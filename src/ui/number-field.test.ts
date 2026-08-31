import { describe, expect, it } from 'vitest';
import { clampToField, parseFieldText, stepField } from './number-field';

describe('clampToField', () => {
  it('clamps to the bounds', () => {
    expect(clampToField(0, 1, 24)).toBe(1);
    expect(clampToField(99, 1, 24)).toBe(24);
    expect(clampToField(12, 1, 24)).toBe(12);
  });
});

describe('stepField', () => {
  it('steps up and down by step, clamped', () => {
    expect(stepField(5, 1, 1, 0, 24)).toBe(6);
    expect(stepField(5, -1, 1, 0, 24)).toBe(4);
    expect(stepField(24, 1, 1, 0, 24)).toBe(24);
    expect(stepField(0, -1, 1, 0, 24)).toBe(0);
  });

  it('honours a step other than 1', () => {
    expect(stepField(10, 1, 5, 0, 100)).toBe(15);
  });
});

describe('parseFieldText', () => {
  it('parses a plain integer', () => {
    expect(parseFieldText('17')).toBe(17);
    expect(parseFieldText('10000')).toBe(10_000);
  });

  it('parses a negative integer', () => {
    expect(parseFieldText('-3')).toBe(-3);
  });

  it('trims surrounding whitespace', () => {
    expect(parseFieldText('  17  ')).toBe(17);
  });

  it('is null for text that is not yet a committable number', () => {
    expect(parseFieldText('')).toBeNull();
    expect(parseFieldText('-')).toBeNull();
    expect(parseFieldText('abc')).toBeNull();
    expect(parseFieldText('1.5')).toBeNull();
    expect(parseFieldText('1,5')).toBeNull();
  });
});
