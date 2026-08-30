import { describe, expect, it } from 'vitest';
import { createPrngState, deriveFightSeed, next } from './rng';

describe('rng', () => {
  it('never mutates the state passed in', () => {
    const state = createPrngState(42);
    const before = state;
    next(state);
    expect(state).toBe(before);
  });

  it('produces the same stream from the same seed', () => {
    const a = createPrngState(1234);
    const b = createPrngState(1234);

    let stateA = a;
    let stateB = b;
    const valuesA: number[] = [];
    const valuesB: number[] = [];
    for (let i = 0; i < 20; i += 1) {
      const [valueA, nextA] = next(stateA);
      const [valueB, nextB] = next(stateB);
      valuesA.push(valueA);
      valuesB.push(valueB);
      stateA = nextA;
      stateB = nextB;
    }

    expect(valuesA).toEqual(valuesB);
  });

  it('produces values in [0, 1)', () => {
    let state = createPrngState(7);
    for (let i = 0; i < 500; i += 1) {
      const [value, nextState] = next(state);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      state = nextState;
    }
  });

  it('keeps state a uint32', () => {
    let state = createPrngState(0xffffffff);
    for (let i = 0; i < 50; i += 1) {
      const [, nextState] = next(state);
      expect(Number.isInteger(nextState)).toBe(true);
      expect(nextState).toBeGreaterThanOrEqual(0);
      expect(nextState).toBeLessThanOrEqual(0xffffffff);
      state = nextState;
    }
  });

  it("produces different streams from different seeds' first values", () => {
    const [valueA] = next(createPrngState(1));
    const [valueB] = next(createPrngState(2));
    expect(valueA).not.toBe(valueB);
  });
});

describe('deriveFightSeed', () => {
  it('is deterministic: same run seed and index give the same fight seed', () => {
    expect(deriveFightSeed(99, 3)).toBe(deriveFightSeed(99, 3));
  });

  it('gives different fights different seeds', () => {
    const seeds = Array.from({ length: 50 }, (_, i) => deriveFightSeed(12345, i));
    expect(new Set(seeds).size).toBe(seeds.length);
  });

  it('gives different run seeds different fight-0 seeds', () => {
    expect(deriveFightSeed(1, 0)).not.toBe(deriveFightSeed(2, 0));
  });

  it('always returns a uint32', () => {
    for (let i = 0; i < 100; i += 1) {
      const seed = deriveFightSeed(0xdeadbeef, i);
      expect(Number.isInteger(seed)).toBe(true);
      expect(seed).toBeGreaterThanOrEqual(0);
      expect(seed).toBeLessThanOrEqual(0xffffffff);
    }
  });
});
