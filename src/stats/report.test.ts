import { describe, expect, it } from 'vitest';
import { MIN_SAMPLES_FOR_MEAN } from '../config';
import type { HeroKind } from '../engine';
import { type FightResult, addFight, createAggregate } from './aggregate';
import { summarize } from './report';

const HEROES: HeroKind[] = ['warrior', 'archer'];
const STARTING_STRENGTH: Record<HeroKind, number> = { warrior: 5, archer: 5, dwarf: 5, wizard: 5 };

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

describe('summarize', () => {
  it('reports win chance as strictly the creature-defeated share', () => {
    let aggregate = createAggregate(HEROES);
    for (let i = 0; i < 7; i += 1) {
      aggregate = addFight(aggregate, makeFight({ index: i, outcome: 'creature-defeated' }));
    }
    for (let i = 7; i < 10; i += 1) {
      aggregate = addFight(aggregate, makeFight({ index: i, outcome: 'withdrawal' }));
    }
    const report = summarize(aggregate, STARTING_STRENGTH);
    expect(report.winChance).toEqual(report.outcomeShares['creature-defeated']);
    expect(report.winChance.value).toBeCloseTo(0.7, 5);
  });

  it('never folds heroes-defeated or withdrawal into win chance', () => {
    let aggregate = createAggregate(HEROES);
    aggregate = addFight(aggregate, makeFight({ outcome: 'heroes-defeated' }));
    aggregate = addFight(aggregate, makeFight({ outcome: 'withdrawal' }));
    const report = summarize(aggregate, STARTING_STRENGTH);
    expect(report.winChance.value).toBe(0);
    expect(report.outcomeShares['heroes-defeated'].value).toBe(0.5);
    expect(report.outcomeShares.withdrawal.value).toBe(0.5);
  });

  it('gives the four outcome shares that sum to 1', () => {
    let aggregate = createAggregate(HEROES);
    const outcomes: FightResult['outcome'][] = [
      'creature-defeated',
      'creature-defeated',
      'heroes-defeated',
      'withdrawal',
      'aborted',
    ];
    outcomes.forEach((outcome, index) => {
      aggregate = addFight(aggregate, makeFight({ index, outcome }));
    });
    const report = summarize(aggregate, STARTING_STRENGTH);
    const total = Object.values(report.outcomeShares).reduce((sum, e) => sum + e.value, 0);
    expect(total).toBeCloseTo(1, 10);
  });

  it('renders willpowerLeftIfSurvived as null below MIN_SAMPLES_FOR_MEAN survived fights', () => {
    let aggregate = createAggregate(HEROES);
    for (let i = 0; i < MIN_SAMPLES_FOR_MEAN - 1; i += 1) {
      aggregate = addFight(aggregate, makeFight({ index: i }));
    }
    const report = summarize(aggregate, STARTING_STRENGTH);
    expect(report.heroes.find((h) => h.kind === 'warrior')?.willpowerLeftIfSurvived).toBeNull();
  });

  it('produces a real willpowerLeftIfSurvived estimate at MIN_SAMPLES_FOR_MEAN survived fights', () => {
    let aggregate = createAggregate(HEROES);
    const heroes = HEROES.map((kind) => ({ kind, knockedOut: false, willpowerLeft: 6 }));
    for (let i = 0; i < MIN_SAMPLES_FOR_MEAN; i += 1) {
      aggregate = addFight(aggregate, makeFight({ index: i, heroes }));
    }
    const report = summarize(aggregate, STARTING_STRENGTH);
    const warrior = report.heroes.find((h) => h.kind === 'warrior');
    expect(warrior?.willpowerLeftIfSurvived).toEqual({ value: 6, halfWidth: 0 });
  });

  it('floors expected strength loss to 0 for a hero already at strength 1', () => {
    let aggregate = createAggregate(HEROES);
    for (let i = 0; i < 10; i += 1) {
      aggregate = addFight(
        aggregate,
        makeFight({
          index: i,
          heroes: HEROES.map((kind) => ({ kind, knockedOut: true, willpowerLeft: 0 })),
        }),
      );
    }
    const report = summarize(aggregate, { ...STARTING_STRENGTH, warrior: 1 });
    const warrior = report.heroes.find((h) => h.kind === 'warrior');
    const archer = report.heroes.find((h) => h.kind === 'archer');
    expect(warrior?.expectedStrengthLoss).toEqual({ value: 0, halfWidth: 0 });
    expect(archer?.expectedStrengthLoss.value).toBe(1);
    expect(archer?.expectedStrengthLoss).toEqual(archer?.knockOutChance);
  });

  it('carries the four example fight indices through untouched', () => {
    let aggregate = createAggregate(HEROES);
    aggregate = addFight(aggregate, makeFight({ index: 42, outcome: 'creature-defeated' }));
    const report = summarize(aggregate, STARTING_STRENGTH);
    expect(report.firstFightIndex['creature-defeated']).toBe(42);
    expect(report.firstFightIndex.aborted).toBeNull();
  });

  it('carries the round histogram through untouched', () => {
    let aggregate = createAggregate(HEROES);
    aggregate = addFight(aggregate, makeFight({ rounds: 5 }));
    const report = summarize(aggregate, STARTING_STRENGTH);
    expect(report.roundHistogram[4]).toBe(1);
  });
});
