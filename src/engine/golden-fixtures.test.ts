// Replays the committed golden fights (spec §16.2) and asserts they still reproduce the log and
// outcome they were recorded with. Each fixture is self-driving: its `expectedLog` already
// carries the exact answer given at every decision point, in order, so replaying it needs no
// policy — just feed each recorded answer back to `step` when it asks.

import { describe, expect, it } from 'vitest';
import { type Answer, type BattleState, step } from './battle';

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
