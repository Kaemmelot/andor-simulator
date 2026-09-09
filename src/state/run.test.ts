import { describe, expect, it } from 'vitest';
import { AUTO_RUN_FLOOR_FIGHTS, AUTO_RUN_MAX_FIGHTS } from '../config';
import type { Answer, DecisionPoint, RoundProgress, RoundProgressHero } from '../engine';
import type { Aggregate } from '../stats';
import { autoRunStopping, manualStopping, toLogEntry, toStoredAggregate } from './run';

/** An empty round-as-it-stands, for decision points these tests build by hand: no hero has rolled
 *  and the creature has not either (`RoundProgress.creature`, spec §10.2's last row). */
function emptyRoundProgress(heroes: RoundProgressHero[] = []): RoundProgress {
  return {
    heroes,
    allyBonus: 0,
    creature: { strength: 0, strModifier: 0, dieValue: null },
    drawIndex: 0,
  };
}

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

describe('toLogEntry', () => {
  it('carries the decision point round and legal options alongside the answer', () => {
    const at: DecisionPoint = {
      id: 'DP-ARCHER-STOP',
      round: 3,
      hero: 'archer',
      die: 4,
      diceRolled: 2,
      diceRemaining: 1,
      roundProgress: emptyRoundProgress(),
      legalOptions: ['stop', 'continue'],
    };
    const answer: Answer = {
      id: 'DP-ARCHER-STOP',
      value: 'stop',
      answerer: 'human',
      rationale: { kind: 'human' },
    };
    expect(toLogEntry(at, answer)).toEqual({
      round: 3,
      id: 'DP-ARCHER-STOP',
      answerer: 'human',
      answer: 'stop',
      options: ['stop', 'continue'],
      rationale: { kind: 'human' },
    });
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
