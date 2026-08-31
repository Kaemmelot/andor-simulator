import { describe, expect, it } from 'vitest';
import { hasBlockingError, validate } from '../engine';
import { createDefaultBattleState } from './bootstrap';

describe('createDefaultBattleState', () => {
  it('is structurally valid — validate() reports no blocking error', () => {
    const state = createDefaultBattleState(1);
    expect(hasBlockingError(validate(state))).toBe(false);
  });

  it('starts at round 0, with no outcome and no log', () => {
    const state = createDefaultBattleState(1);
    expect(state.round).toBe(0);
    expect(state.outcome).toBeNull();
    expect(state.log).toEqual([]);
    expect(state.roundAnswers).toEqual([]);
  });

  it('carries the seed it was given', () => {
    const state = createDefaultBattleState(12345);
    expect(state.seed).toBe(12345);
  });

  it('fields at least one participating hero', () => {
    const state = createDefaultBattleState(1);
    expect(state.heroes.some((hero) => hero.participating)).toBe(true);
  });

  it('is deterministic for the same seed', () => {
    const a = createDefaultBattleState(7);
    const b = createDefaultBattleState(7);
    expect(a).toEqual(b);
  });
});
