// Seeded PRNG — see spec §5.10. Plain, serialisable state; no hidden mutation, no global. The
// only consumers in the whole application are the dice and the dragon-card shuffle (spec §5.10).

/** A uint32. Mutating it is meaningless — `next` always returns a new one. */
export type PrngState = number;

const UINT32_MODULUS = 0x1_0000_0000;

const toUint32 = (n: number): number => n >>> 0;

/** A fresh PRNG state from a uint32 seed. */
export function createPrngState(seed: number): PrngState {
  return toUint32(seed);
}

/**
 * mulberry32: advances `state` by one step and returns `[value, nextState]`, `value` uniform in
 * `[0, 1)`. Pure — the input state is never mutated.
 */
export function next(state: PrngState): [number, PrngState] {
  const nextState = toUint32(state + 0x6d2b79f5);
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = toUint32(t ^ (t >>> 14)) / UINT32_MODULUS;
  return [value, nextState];
}

/**
 * One hash call per fight (spec §4.6): derives fight `i`'s seed from the run seed, so any single
 * fight is reachable without replaying the stream that led to it.
 */
export function deriveFightSeed(runSeed: number, fightIndex: number): number {
  // splitmix32 finalizer, applied to the run seed mixed with the fight index.
  let h = toUint32(toUint32(runSeed) + Math.imul(toUint32(fightIndex) + 1, 0x9e3779b9));
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
  h = Math.imul(h ^ (h >>> 15), 0x735a2d97);
  h ^= h >>> 15;
  return toUint32(h);
}
