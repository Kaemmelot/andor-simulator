import { describe, expect, it } from 'vitest';
import { type DiceTable } from './domain';
import { DIE_FACES } from './expectations';
import { createPrngState, next } from './rng';
import {
  bestIdenticalSum,
  brewDoubledValue,
  diceCountForWillpower,
  highestSingle,
  oppositeFace,
  resolveDieValue,
  rollDice,
  rollDie,
  willpowerBand,
} from './dice';

describe('willpowerBand', () => {
  it('is band 0 for 1–6', () => {
    expect(willpowerBand(1)).toBe(0);
    expect(willpowerBand(6)).toBe(0);
  });

  it('is band 1 for 7–13', () => {
    expect(willpowerBand(7)).toBe(1);
    expect(willpowerBand(13)).toBe(1);
  });

  it('is band 2 for 14 and above', () => {
    expect(willpowerBand(14)).toBe(2);
    expect(willpowerBand(20)).toBe(2);
    expect(willpowerBand(99)).toBe(2);
  });

  it('treats non-positive willpower as band 0', () => {
    expect(willpowerBand(0)).toBe(0);
    expect(willpowerBand(-5)).toBe(0);
  });
});

describe('diceCountForWillpower', () => {
  const warriorTable: DiceTable = { die: 'd6', counts: [2, 3, 4] };
  const wardrakTable: DiceTable = { die: 'black', counts: [1, 2, null] };

  it('reads the count for the matching band', () => {
    expect(diceCountForWillpower(warriorTable, 5)).toBe(2);
    expect(diceCountForWillpower(warriorTable, 10)).toBe(3);
    expect(diceCountForWillpower(warriorTable, 18)).toBe(4);
  });

  it('throws on a null band rather than papering over it', () => {
    expect(() => diceCountForWillpower(wardrakTable, 18)).toThrow(/band 2/);
  });
});

describe('rollDie', () => {
  it('advances the prng state exactly like a bare `next` call', () => {
    const state = createPrngState(42);
    const [, nextFromRoll] = rollDie('d6', state);
    const [, nextFromRng] = next(state);
    expect(nextFromRoll).toBe(nextFromRng);
  });

  it('only ever returns faces from the die’s face set', () => {
    let state = createPrngState(7);
    for (let i = 0; i < 200; i += 1) {
      const [face, nextState] = rollDie('d6', state);
      expect(DIE_FACES.d6).toContain(face);
      state = nextState;
    }
    state = createPrngState(11);
    for (let i = 0; i < 200; i += 1) {
      const [face, nextState] = rollDie('black', state);
      expect(DIE_FACES.black).toContain(face);
      state = nextState;
    }
  });

  it('is deterministic from the same state', () => {
    const state = createPrngState(123);
    const [faceA] = rollDie('d6', state);
    const [faceB] = rollDie('d6', state);
    expect(faceA).toBe(faceB);
  });
});

describe('rollDice', () => {
  it('rolls the requested count, chaining state one `next` at a time', () => {
    const state = createPrngState(99);
    const [faces, finalState] = rollDice('d6', 4, state);
    expect(faces).toHaveLength(4);

    let manualState = state;
    const manualFaces: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const [face, nextState] = rollDie('d6', manualState);
      manualFaces.push(face);
      manualState = nextState;
    }
    expect(faces).toEqual(manualFaces);
    expect(finalState).toBe(manualState);
  });

  it('rolls zero dice as a no-op', () => {
    const state = createPrngState(1);
    const [faces, finalState] = rollDice('d6', 0, state);
    expect(faces).toEqual([]);
    expect(finalState).toBe(state);
  });
});

describe('oppositeFace', () => {
  it('flips a d6 face-to-face', () => {
    expect(oppositeFace('d6', 1)).toBe(6);
    expect(oppositeFace('d6', 6)).toBe(1);
    expect(oppositeFace('d6', 2)).toBe(5);
    expect(oppositeFace('d6', 3)).toBe(4);
  });

  it('flips a black die value-to-value, not face-to-face', () => {
    expect(oppositeFace('black', 6)).toBe(10);
    expect(oppositeFace('black', 10)).toBe(6);
    expect(oppositeFace('black', 8)).toBe(12);
    expect(oppositeFace('black', 12)).toBe(8);
  });

  it('throws on a value that is not a face of the given die', () => {
    expect(() => oppositeFace('d6', 8)).toThrow();
    expect(() => oppositeFace('black', 1)).toThrow();
  });
});

describe('highestSingle', () => {
  it('is the largest die in the hand', () => {
    expect(highestSingle([2, 5, 3])).toBe(5);
    expect(highestSingle([4])).toBe(4);
  });
});

describe('bestIdenticalSum', () => {
  it('sums the largest group of identical dice', () => {
    expect(bestIdenticalSum([4, 3, 3])).toBe(6);
    expect(bestIdenticalSum([6, 6, 6])).toBe(18);
  });

  it('falls back to a single die when nothing repeats', () => {
    expect(bestIdenticalSum([1, 2, 3])).toBe(3);
  });
});

describe('resolveDieValue', () => {
  it('is the highest single without the helm', () => {
    expect(resolveDieValue([4, 3, 3], false)).toBe(4);
  });

  it('is max(highest single, best identical sum) with the helm', () => {
    // GAME_RULES.md §7 / spec §5.10: 4/3/3 with the helm is 6, not 4.
    expect(resolveDieValue([4, 3, 3], true)).toBe(6);
  });
});

describe('brewDoubledValue', () => {
  it('doubles the highest single die, ignoring any identical-sum alternative', () => {
    // spec §5.4 R3e: with a helm and 4/3/3, the helm gives 6 but the brew gives 2 × 4 = 8.
    expect(brewDoubledValue([4, 3, 3])).toBe(8);
  });
});
