import { describe, expect, it } from 'vitest';
import type { BattleState, HeroState } from '../engine';
import { createDefaultBattleState } from '../state';
import { summarizeOutcome } from './outcome-block';

function makeHero(overrides: Partial<HeroState> = {}): HeroState {
  return {
    kind: 'warrior',
    participating: true,
    currentWillpower: 10,
    strength: 5,
    wpModifier: 0,
    strModifier: 0,
    hours: 7,
    overtime: 3,
    retreatThreshold: 0,
    items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 0, herbs: [] },
    locks: { brew: false, shield: false },
    ...overrides,
  };
}

function makeState(overrides: Partial<BattleState> = {}): BattleState {
  return { ...createDefaultBattleState(1), ...overrides };
}

describe('summarizeOutcome (spec §10.13, ticket 17)', () => {
  it('throws on a battle with no outcome', () => {
    expect(() => summarizeOutcome(makeState(), makeState())).toThrow();
  });

  it('reports each hero’s final willpower and strength, and the outcome', () => {
    const start = makeState({ heroes: [makeHero({ kind: 'warrior', hours: 7, overtime: 3 })] });
    const final = makeState({
      outcome: 'creature-defeated',
      heroes: [
        makeHero({ kind: 'warrior', currentWillpower: 8, strength: 5, hours: 7, overtime: 3 }),
      ],
    });

    const summary = summarizeOutcome(final, start);

    expect(summary.outcome).toBe('creature-defeated');
    expect(summary.heroes).toEqual([
      {
        hero: 'warrior',
        willpower: 8,
        strength: 5,
        knockedOut: false,
        hoursSpent: 0,
        overtimeSpent: 0,
      },
    ]);
  });

  it('leaves out a hero who never took part in the fight', () => {
    const benched = makeHero({ kind: 'wizard', participating: false, currentWillpower: 3 });
    const start = makeState({ heroes: [makeHero({ kind: 'warrior' }), benched] });
    const final = makeState({
      outcome: 'creature-defeated',
      heroes: [makeHero({ kind: 'warrior' }), benched],
    });

    expect(summarizeOutcome(final, start).heroes.map((row) => row.hero)).toEqual(['warrior']);
  });

  it('shows a knocked-out hero as one — restored to 3 willpower, down a strength point', () => {
    const start = makeState({ heroes: [makeHero({ kind: 'dwarf', strength: 6, hours: 7 })] });
    const final = makeState({
      outcome: 'heroes-defeated',
      heroes: [
        makeHero({
          kind: 'dwarf',
          participating: false,
          currentWillpower: 3,
          strength: 5,
          hours: 4,
        }),
      ],
    });

    const summary = summarizeOutcome(final, start);

    expect(summary.heroes).toEqual([
      {
        hero: 'dwarf',
        willpower: 3,
        strength: 5,
        knockedOut: true,
        hoursSpent: 3,
        overtimeSpent: 0,
      },
    ]);
  });

  it('does not call a voluntary leave/withdrawal a knock-out, even though both are non-participating', () => {
    const start = makeState({ heroes: [makeHero({ kind: 'archer' })] });
    const final = makeState({
      outcome: 'withdrawal',
      heroes: [makeHero({ kind: 'archer', participating: false, currentWillpower: 6 })],
    });

    expect(summarizeOutcome(final, start).heroes).toEqual([
      {
        hero: 'archer',
        willpower: 6,
        strength: 5,
        knockedOut: false,
        hoursSpent: 0,
        overtimeSpent: 0,
      },
    ]);
  });

  it('counts hours and overtime spent across the whole fight, per hero', () => {
    const start = makeState({
      heroes: [
        makeHero({ kind: 'warrior', hours: 7, overtime: 3 }),
        makeHero({ kind: 'wizard', hours: 7, overtime: 3 }),
      ],
    });
    const final = makeState({
      outcome: 'creature-defeated',
      heroes: [
        makeHero({ kind: 'warrior', hours: 4, overtime: 2 }),
        makeHero({ kind: 'wizard', hours: 5, overtime: 3 }),
      ],
    });

    const summary = summarizeOutcome(final, start);

    expect(summary.heroes.map((row) => [row.hoursSpent, row.overtimeSpent])).toEqual([
      [3, 1],
      [2, 0],
    ]);
  });
});
