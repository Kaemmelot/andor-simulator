import { describe, expect, it } from 'vitest';
import type { HeroKind, HeroState } from '../engine';
import { assignHerbSlot, herbSlotStates, releaseHerbSlot, setHerbSlotLocked } from './herb-tokens';

function hero(kind: HeroKind, herbs: HeroState['items']['herbs'] = []): HeroState {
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
    items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 0, herbs },
    locks: { brew: false, shield: false },
  };
}

const ORDER: HeroKind[] = ['warrior', 'archer', 'dwarf', 'wizard'];

describe('herbSlotStates', () => {
  it('is unheld for a fresh party', () => {
    const heroes = ORDER.map((kind) => hero(kind));
    expect(herbSlotStates(heroes)).toEqual([
      { id: 'herb3', bonus: 3, holder: null, locked: false },
      { id: 'herb4a', bonus: 4, holder: null, locked: false },
      { id: 'herb4b', bonus: 4, holder: null, locked: false },
    ]);
  });

  it('identifies the two +4 tokens positionally, in hero order', () => {
    const heroes = [
      hero('warrior', [{ bonus: 4, locked: false }]),
      hero('archer'),
      hero('dwarf', [{ bonus: 4, locked: true }]),
      hero('wizard'),
    ];
    const states = herbSlotStates(heroes);
    expect(states.find((s) => s.id === 'herb4a')).toEqual({
      id: 'herb4a',
      bonus: 4,
      holder: 'warrior',
      locked: false,
    });
    expect(states.find((s) => s.id === 'herb4b')).toEqual({
      id: 'herb4b',
      bonus: 4,
      holder: 'dwarf',
      locked: true,
    });
  });
});

describe('assignHerbSlot', () => {
  it('creates the token fresh, unlocked, on first assignment', () => {
    const heroes = ORDER.map((kind) => hero(kind));
    const next = assignHerbSlot(heroes, 'herb3', 'archer');
    expect(next.find((h) => h.kind === 'archer')!.items.herbs).toEqual([
      { bonus: 3, locked: false },
    ]);
    expect(next.find((h) => h.kind !== 'archer' && h.items.herbs.length > 0)).toBeUndefined();
  });

  it('moves the token, preserving its lock, and is a no-op if already there', () => {
    const heroes = [
      hero('warrior', [{ bonus: 3, locked: true }]),
      hero('archer'),
      hero('dwarf'),
      hero('wizard'),
    ];
    const moved = assignHerbSlot(heroes, 'herb3', 'archer');
    expect(moved.find((h) => h.kind === 'warrior')!.items.herbs).toEqual([]);
    expect(moved.find((h) => h.kind === 'archer')!.items.herbs).toEqual([
      { bonus: 3, locked: true },
    ]);

    const again = assignHerbSlot(moved, 'herb3', 'archer');
    expect(again).toEqual(moved);
  });

  it('leaves a second same-hero token alone when only one is being moved', () => {
    const heroes = [
      hero('warrior', [{ bonus: 4, locked: false }]),
      hero('archer', [{ bonus: 4, locked: true }]),
      hero('dwarf'),
      hero('wizard'),
    ];
    const next = assignHerbSlot(heroes, 'herb4a', 'dwarf');
    expect(next.find((h) => h.kind === 'warrior')!.items.herbs).toEqual([]);
    expect(next.find((h) => h.kind === 'dwarf')!.items.herbs).toEqual([
      { bonus: 4, locked: false },
    ]);
    // herb4b (the archer's) is untouched
    expect(next.find((h) => h.kind === 'archer')!.items.herbs).toEqual([
      { bonus: 4, locked: true },
    ]);
  });
});

describe('releaseHerbSlot', () => {
  it('takes the token away from its holder and gives it to nobody', () => {
    const heroes = [
      hero('warrior', [{ bonus: 3, locked: true }]),
      hero('archer'),
      hero('dwarf'),
      hero('wizard'),
    ];
    const next = releaseHerbSlot(heroes, 'herb3');
    expect(next.find((h) => h.kind === 'warrior')!.items.herbs).toEqual([]);
    expect(herbSlotStates(next).find((slot) => slot.id === 'herb3')!.holder).toBeNull();
  });

  it('is a no-op for an unassigned slot', () => {
    const heroes = ORDER.map((kind) => hero(kind));
    expect(releaseHerbSlot(heroes, 'herb4b')).toEqual(heroes);
  });
});

describe('setHerbSlotLocked', () => {
  it('toggles the holder-specific token', () => {
    const heroes = [
      hero('warrior', [{ bonus: 3, locked: false }]),
      hero('archer'),
      hero('dwarf'),
      hero('wizard'),
    ];
    const next = setHerbSlotLocked(heroes, 'herb3', true);
    expect(next.find((h) => h.kind === 'warrior')!.items.herbs).toEqual([
      { bonus: 3, locked: true },
    ]);
  });

  it('is a no-op for an unassigned slot', () => {
    const heroes = ORDER.map((kind) => hero(kind));
    expect(setHerbSlotLocked(heroes, 'herb3', true)).toEqual(heroes);
  });
});
