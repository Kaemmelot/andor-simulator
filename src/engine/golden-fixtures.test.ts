// Replays the committed golden fights (spec §16.2) and asserts they still reproduce the log and
// outcome they were recorded with. Each fixture is self-driving: its `expectedLog` already
// carries the exact answer given at every decision point, in order, so replaying it needs no
// policy — just feed each recorded answer back to `step` when it asks.

import { describe, expect, it } from 'vitest';
import { type Answer, type BattleState, type StepResult, playRound, reseed, step } from './battle';
import { policy } from './policy';
import { deriveFightSeed } from './rng';

import forcedLeave from './__fixtures__/forced-leave-from-a-spent-buffer.json';
import fullParty from './__fixtures__/full-party-vs-troll.json';
import preRoundWithdrawal from './__fixtures__/pre-round-withdrawal.json';
import shieldedLoss from './__fixtures__/shielded-loss.json';
import soloWarrior from './__fixtures__/solo-warrior-vs-gor.json';

interface Fixture {
  description: string;
  state: BattleState;
  seed: number;
  expectedLog: BattleState['log'];
  expectedOutcome: BattleState['outcome'];
}

// A plain array, not a directory scan: every committed fixture under __fixtures__/ must be
// imported here explicitly, or it is dead evidence nothing ever checks (spec §16.2).
const fixtures = [
  soloWarrior,
  fullParty,
  preRoundWithdrawal,
  forcedLeave,
  shieldedLoss,
] as unknown as Fixture[];

describe('golden fixtures', () => {
  it.each(fixtures)('$description', (fixture) => {
    let result = step(fixture.state);
    let cursor = 0;
    while (result.kind !== 'done') {
      if (result.kind === 'ready') {
        result = step(result.state);
        continue;
      }
      const entry = fixture.expectedLog[cursor];
      if (entry === undefined) {
        throw new Error('ran out of recorded answers before the fight ended');
      }
      if (entry.id !== result.at.id) {
        throw new Error(
          `recorded answer #${cursor} is for ${entry.id}, but the engine is offering ${result.at.id}`,
        );
      }
      const answer: Answer = {
        id: entry.id,
        value: entry.answer,
        answerer: entry.answerer,
        rationale: entry.rationale,
      } as Answer;
      result = step(result.state, answer);
      cursor += 1;
    }

    expect(result.state.log).toEqual(fixture.expectedLog);
    expect(result.state.outcome).toBe(fixture.expectedOutcome);
  });
});

// `playRound` is the fast path the worker and autopilot drive: the same round loop, run straight
// through instead of replayed from round start once per decision. Its contract is to commit the
// exact round `step` would, so it is checked against `step` itself over many derived fights.
describe('playRound', () => {
  function playByStepping(state: BattleState): StepResult[] {
    const rounds: StepResult[] = [];
    let result = step(state);
    for (;;) {
      if (result.kind === 'awaiting') {
        result = step(result.state, policy(result.at, result.state));
        continue;
      }
      rounds.push(result);
      if (result.kind === 'done') return rounds;
      result = step(result.state);
    }
  }

  function playByRounds(state: BattleState): StepResult[] {
    const rounds: StepResult[] = [];
    let result = playRound(state, policy);
    rounds.push(result);
    while (result.kind !== 'done') {
      result = playRound(result.state, policy);
      rounds.push(result);
    }
    return rounds;
  }

  it.each(fixtures)('commits every round exactly as step does: $description', (fixture) => {
    for (let index = 0; index < 50; index += 1) {
      const fight = reseed(fixture.state, deriveFightSeed(fixture.seed, index));
      expect(playByRounds(fight)).toEqual(playByStepping(fight));
    }
  });

  it('finishes a round already in progress from its recorded answers', () => {
    const fixture = fixtures[1]!;
    const started = step(fixture.state);
    if (started.kind !== 'awaiting') throw new Error('expected the round to pause');
    const midRound = step(started.state, policy(started.at, started.state));
    if (midRound.kind !== 'awaiting') throw new Error('expected the round to pause again');

    expect(playRound(midRound.state, policy)).toEqual(playByStepping(midRound.state)[0]);
  });
});
