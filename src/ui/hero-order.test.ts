import { describe, expect, it } from 'vitest';
import type { HeroKind, HeroState } from '../engine';
import { reorderHeroesByKind } from './hero-order';

function hero(kind: HeroKind): HeroState {
  return {
    kind,
    participating: true,
    currentWillpower: 14,
    strength: 5,
    wpModifier: 0,
    strModifier: 0,
    hours: 7,
    overtime: 3,
    retreatThreshold: 0,
    items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 0, herbs: [] },
    locks: { brew: false, shield: false },
  };
}

describe('reorderHeroesByKind', () => {
  it('re-sorts heroes to match the given kind order', () => {
    const heroes = [hero('warrior'), hero('archer'), hero('dwarf'), hero('wizard')];
    const reordered = reorderHeroesByKind(heroes, ['wizard', 'warrior', 'dwarf', 'archer']);
    expect(reordered.map((h) => h.kind)).toEqual(['wizard', 'warrior', 'dwarf', 'archer']);
  });

  it('keeps a kind missing from the order at the end, in its original relative position', () => {
    const heroes = [hero('warrior'), hero('archer'), hero('dwarf'), hero('wizard')];
    const reordered = reorderHeroesByKind(heroes, ['dwarf', 'warrior']);
    expect(reordered.map((h) => h.kind)).toEqual(['dwarf', 'warrior', 'archer', 'wizard']);
  });
});
