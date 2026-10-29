import { describe, expect, it } from 'vitest';
import { AUTO_RUN_FLOOR_FIGHTS, AUTO_RUN_MAX_FIGHTS } from '../config';
import type { Aggregate } from '../stats';
import { autoRunStopping, manualStopping, toStoredAggregate, upsertTracePoint } from './run';

describe('manualStopping', () => {
  it('is a fixed fight cap, taken straight from the setting', () => {
    expect(manualStopping({ manualFightCount: 10_000 })).toEqual({
      kind: 'fixed',
      fightCap: 10_000,
    });
  });
});

describe('autoRunStopping', () => {
  it('is adaptive, with the floor and ceiling from config', () => {
    const stopping = autoRunStopping({ autoRunPrecision: 0.02, timeBudgetMs: 2_000 });
    expect(stopping).toEqual({
      kind: 'adaptive',
      targetHalfWidth: 0.02,
      floorFights: AUTO_RUN_FLOOR_FIGHTS,
      maxFights: AUTO_RUN_MAX_FIGHTS,
      timeBudgetMs: 2_000,
    });
  });

  it('turns a 0 ms time budget into "no limit" (null) on the wire', () => {
    const stopping = autoRunStopping({ autoRunPrecision: 0.02, timeBudgetMs: 0 });
    expect(stopping.kind === 'adaptive' && stopping.timeBudgetMs).toBeNull();
  });
});

describe('toStoredAggregate', () => {
  it('reshapes a worker Aggregate into the persisted, provenance-carrying shape', () => {
    const aggregate: Aggregate = {
      fights: 10,
      outcomeCounts: { 'creature-defeated': 7, 'heroes-defeated': 2, withdrawal: 1, aborted: 0 },
      heroes: [{ kind: 'warrior', knockOuts: 1, willpower: { n: 9, mean: 10, m2: 4 } }],
      itemLossFights: 0,
      roundHistogram: [1, 2, 3],
      firstFightIndex: {
        'creature-defeated': 0,
        'heroes-defeated': 1,
        withdrawal: 4,
        aborted: null,
      },
    };
    expect(toStoredAggregate(aggregate, '1.2.3', 'current')).toEqual({
      appVersion: '1.2.3',
      staleness: 'current',
      fightsRun: 10,
      outcomeCounts: aggregate.outcomeCounts,
      heroes: [{ kind: 'warrior', knockOuts: 1, willpower: { n: 9, mean: 10, m2: 4 } }],
      itemLossFights: 0,
      roundHistogram: [1, 2, 3],
      firstFightIndex: aggregate.firstFightIndex,
    });
  });
});

describe('upsertTracePoint', () => {
  it('keys by round: replaces the same round and keeps rounds sorted', () => {
    const a = { round: 0, winChance: 0.6, halfWidth: 0.01 };
    const c = { round: 2, winChance: 0.4, halfWidth: 0.01 };
    const b = { round: 1, winChance: 0.5, halfWidth: 0.01 };
    const c2 = { round: 2, winChance: 0.3, halfWidth: 0.02 };
    expect(upsertTracePoint(upsertTracePoint([a, c], b), c2)).toEqual([a, b, c2]);
  });
});
