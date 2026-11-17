import { describe, expect, it } from 'vitest';
import type { HeroState } from '../engine';
import { createDefaultBattleState } from './bootstrap';
import { nextBattleHeroes } from './next-battle';

const base = createDefaultBattleState(1).heroes;
const hero = (kind: HeroState['kind'], overrides: Partial<HeroState> = {}): HeroState => ({
  ...base.find((h) => h.kind === kind)!,
  ...overrides,
});

describe('nextBattleHeroes', () => {
  it('carries each hero’s end-of-fight values, but clears the temporary modifiers', () => {
    const start = [hero('warrior', { strength: 6, currentWillpower: 12, hours: 7, wpModifier: 2 })];
    const end = [
      hero('warrior', {
        strength: 5,
        currentWillpower: 3,
        hours: 4,
        overtime: 1,
        wpModifier: 2,
        strModifier: -1,
        participating: false,
        items: { ...start[0]!.items, brewPortions: 1 },
      }),
    ];

    expect(nextBattleHeroes(start, end)).toEqual([
      {
        ...end[0],
        participating: true,
        wpModifier: 0,
        strModifier: 0,
      },
    ]);
  });

  it('keeps the starting line-up and order: a benched hero stays benched', () => {
    const start = [hero('archer', { participating: false }), hero('dwarf')];
    const end = [hero('dwarf', { currentWillpower: 9 }), hero('archer', { participating: false })];

    const next = nextBattleHeroes(start, end);
    expect(next.map((h) => [h.kind, h.participating, h.currentWillpower])).toEqual([
      ['archer', false, start[0]!.currentWillpower],
      ['dwarf', true, 9],
    ]);
  });
});
