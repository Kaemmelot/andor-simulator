import { describe, expect, it } from 'vitest';
import type { HeroState } from '../engine';
import type { StoredAggregate } from '../state';
import { EMPTY_WELFORD, meanEstimate, updateWelford } from '../stats';
import { meanRoundsEstimate, startingStrengthByKind, toReport } from './report';

function makeHero(kind: HeroState['kind'], strength: number): HeroState {
  return {
    kind,
    participating: true,
    currentWillpower: 10,
    strength,
    wpModifier: 0,
    strModifier: 0,
    hours: 0,
    overtime: 0,
    retreatThreshold: 0,
    items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 0, herbs: [] },
    locks: { brew: false, shield: false },
  };
}

const stored: StoredAggregate = {
  appVersion: '0.1.0',
  staleness: 'current',
  fightsRun: 100,
  outcomeCounts: {
    'creature-defeated': 60,
    'heroes-defeated': 30,
    withdrawal: 8,
    aborted: 2,
  },
  heroes: [
    { kind: 'warrior', knockOuts: 20, willpower: { n: 80, mean: 10, m2: 90 } },
    { kind: 'dwarf', knockOuts: 100, willpower: { n: 0, mean: 0, m2: 0 } },
  ],
  itemLossFights: 5,
  roundHistogram: new Array(20).fill(0).map((_, i) => (i === 0 ? 100 : 0)),
  firstFightIndex: {
    'creature-defeated': 0,
    'heroes-defeated': 1,
    withdrawal: 5,
    aborted: 9,
  },
};

describe('startingStrengthByKind', () => {
  it('keys each hero strength by kind', () => {
    expect(startingStrengthByKind([makeHero('warrior', 5), makeHero('dwarf', 1)])).toEqual({
      warrior: 5,
      dwarf: 1,
    });
  });
});

describe('meanRoundsEstimate', () => {
  it('is null below MIN_SAMPLES_FOR_MEAN (spec §8.2)', () => {
    const bins = new Array(20).fill(0);
    bins[0] = 10; // 10 fights, all resolved in round 1
    expect(meanRoundsEstimate(bins)).toBeNull();
  });

  it('recovers the exact mean from the histogram once samples clear the floor', () => {
    const bins = new Array(20).fill(0);
    bins[0] = 40; // 40 fights resolved in round 1 - unambiguous mean of exactly 1
    const estimate = meanRoundsEstimate(bins);
    expect(estimate).not.toBeNull();
    expect(estimate?.value).toBe(1);
    expect(estimate?.halfWidth).toBe(0);
  });

  it('matches folding every fight through Welford one at a time', () => {
    const bins = [120, 340, 95, 30, 7, 2, 1, ...new Array(13).fill(0)];
    let state = EMPTY_WELFORD;
    bins.forEach((count, index) => {
      for (let i = 0; i < count; i += 1) state = updateWelford(state, index + 1);
    });
    const expected = meanEstimate(state);

    const estimate = meanRoundsEstimate(bins);
    expect(estimate?.value).toBeCloseTo(expected?.value ?? NaN, 10);
    expect(estimate?.halfWidth).toBeCloseTo(expected?.halfWidth ?? NaN, 10);
  });
});

describe('toReport', () => {
  it('reshapes a StoredAggregate into a stats.Report with the given starting strengths', () => {
    const report = toReport(stored, [makeHero('warrior', 5), makeHero('dwarf', 1)]);

    expect(report.fights).toBe(100);
    expect(report.winChance.value).toBeCloseTo(0.6);
    // dwarf starts at 1 strength: spec §8.1.2's floor-to-0, not the raw knock-out chance.
    expect(report.heroes.find((h) => h.kind === 'dwarf')?.expectedStrengthLoss).toEqual({
      value: 0,
      halfWidth: 0,
    });
    expect(report.heroes.find((h) => h.kind === 'warrior')?.willpowerLeftIfSurvived).not.toBeNull();
    expect(report.firstFightIndex).toEqual(stored.firstFightIndex);
  });
});
