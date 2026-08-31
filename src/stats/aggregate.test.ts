import { describe, expect, it } from 'vitest';
import { ROUND_HISTOGRAM_BINS } from '../config';
import type { HeroKind } from '../engine';
import { type FightResult, OUTCOMES, addFight, createAggregate } from './aggregate';

const HEROES: HeroKind[] = ['warrior', 'archer'];

function makeFight(overrides: Partial<FightResult> = {}): FightResult {
  return {
    index: 0,
    outcome: 'creature-defeated',
    rounds: 3,
    heroes: HEROES.map((kind) => ({ kind, knockedOut: false, willpowerLeft: 8 })),
    itemLost: false,
    ...overrides,
  };
}

describe('createAggregate', () => {
  it('starts every count at zero and every example index at null', () => {
    const aggregate = createAggregate(HEROES);
    expect(aggregate.fights).toBe(0);
    for (const outcome of OUTCOMES) {
      expect(aggregate.outcomeCounts[outcome]).toBe(0);
      expect(aggregate.firstFightIndex[outcome]).toBeNull();
    }
    expect(aggregate.roundHistogram).toHaveLength(ROUND_HISTOGRAM_BINS);
    expect(aggregate.roundHistogram.every((count) => count === 0)).toBe(true);
    expect(aggregate.heroes).toEqual([
      { kind: 'warrior', knockOuts: 0, willpower: { n: 0, mean: 0, m2: 0 } },
      { kind: 'archer', knockOuts: 0, willpower: { n: 0, mean: 0, m2: 0 } },
    ]);
  });
});

describe('addFight', () => {
  it('never mutates the aggregate passed in', () => {
    const before = createAggregate(HEROES);
    const snapshot = structuredClone(before);
    addFight(before, makeFight());
    expect(before).toEqual(snapshot);
  });

  it('counts fights and the fight’s outcome', () => {
    let aggregate = createAggregate(HEROES);
    aggregate = addFight(aggregate, makeFight({ outcome: 'creature-defeated' }));
    aggregate = addFight(aggregate, makeFight({ outcome: 'withdrawal' }));
    expect(aggregate.fights).toBe(2);
    expect(aggregate.outcomeCounts['creature-defeated']).toBe(1);
    expect(aggregate.outcomeCounts.withdrawal).toBe(1);
    expect(aggregate.outcomeCounts['heroes-defeated']).toBe(0);
    expect(aggregate.outcomeCounts.aborted).toBe(0);
  });

  it('bins a fight into roundHistogram[rounds - 1]', () => {
    let aggregate = createAggregate(HEROES);
    aggregate = addFight(aggregate, makeFight({ rounds: 1 }));
    aggregate = addFight(aggregate, makeFight({ rounds: 20 }));
    aggregate = addFight(aggregate, makeFight({ rounds: 20 }));
    expect(aggregate.roundHistogram[0]).toBe(1);
    expect(aggregate.roundHistogram[19]).toBe(2);
    expect(aggregate.roundHistogram.reduce((a, b) => a + b, 0)).toBe(3);
  });

  it('rejects a round count outside 1..ROUND_HISTOGRAM_BINS', () => {
    const aggregate = createAggregate(HEROES);
    expect(() => addFight(aggregate, makeFight({ rounds: 0 }))).toThrow();
    expect(() => addFight(aggregate, makeFight({ rounds: 21 }))).toThrow();
  });

  it('records the fight index of the first fight seen in each outcome class only', () => {
    let aggregate = createAggregate(HEROES);
    aggregate = addFight(aggregate, makeFight({ index: 0, outcome: 'creature-defeated' }));
    aggregate = addFight(aggregate, makeFight({ index: 1, outcome: 'creature-defeated' }));
    aggregate = addFight(aggregate, makeFight({ index: 2, outcome: 'withdrawal' }));
    expect(aggregate.firstFightIndex['creature-defeated']).toBe(0);
    expect(aggregate.firstFightIndex.withdrawal).toBe(2);
    expect(aggregate.firstFightIndex['heroes-defeated']).toBeNull();
    expect(aggregate.firstFightIndex.aborted).toBeNull();
  });

  it('counts a knock-out and excludes that fight from the willpower accumulator', () => {
    let aggregate = createAggregate(HEROES);
    aggregate = addFight(
      aggregate,
      makeFight({
        heroes: [
          { kind: 'warrior', knockedOut: true, willpowerLeft: 0 },
          { kind: 'archer', knockedOut: false, willpowerLeft: 6 },
        ],
      }),
    );
    const warrior = aggregate.heroes.find((h) => h.kind === 'warrior');
    const archer = aggregate.heroes.find((h) => h.kind === 'archer');
    expect(warrior?.knockOuts).toBe(1);
    expect(warrior?.willpower.n).toBe(0);
    expect(archer?.knockOuts).toBe(0);
    expect(archer?.willpower).toEqual({ n: 1, mean: 6, m2: 0 });
  });

  it('counts item-loss fights', () => {
    let aggregate = createAggregate(HEROES);
    aggregate = addFight(aggregate, makeFight({ itemLost: true }));
    aggregate = addFight(aggregate, makeFight({ itemLost: false }));
    expect(aggregate.itemLossFights).toBe(1);
  });

  it('throws when a fight is missing a result for one of the run’s heroes', () => {
    const aggregate = createAggregate(HEROES);
    const fight = makeFight({ heroes: [{ kind: 'warrior', knockedOut: false, willpowerLeft: 5 }] });
    expect(() => addFight(aggregate, fight)).toThrow();
  });

  it('accumulates over many fights consistently with a from-scratch reduction', () => {
    const fights: FightResult[] = Array.from({ length: 50 }, (_, i) => {
      const outcome: FightResult['outcome'] = i % 5 === 0 ? 'heroes-defeated' : 'creature-defeated';
      return makeFight({
        index: i,
        outcome,
        rounds: (i % 20) + 1,
        heroes: HEROES.map((kind) => ({
          kind,
          knockedOut: outcome === 'heroes-defeated',
          willpowerLeft: 10 - (i % 5),
        })),
      });
    });

    const aggregate = fights.reduce(addFight, createAggregate(HEROES));
    expect(aggregate.fights).toBe(50);
    expect(aggregate.outcomeCounts['heroes-defeated']).toBe(10);
    expect(aggregate.outcomeCounts['creature-defeated']).toBe(40);
    const warrior = aggregate.heroes.find((h) => h.kind === 'warrior');
    expect(warrior?.knockOuts).toBe(10);
    expect(warrior?.willpower.n).toBe(40);
  });
});
