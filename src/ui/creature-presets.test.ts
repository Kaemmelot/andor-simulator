import { describe, expect, it } from 'vitest';
import type { CreatureState, HeroState } from '../engine';
import { applyCreaturePreset, effectivePlayerCount } from './creature-presets';

function hero(kind: HeroState['kind'], participating: boolean): HeroState {
  return {
    kind,
    participating,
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

const BASE_CREATURE: CreatureState = {
  presetKind: null,
  name: 'Custom',
  note: 'a note',
  strength: 99,
  health: { unit: 'willpower', current: 1 },
  dice: { die: 'd6', counts: [1, 1, 1] },
  wpModifier: 0,
  strModifier: 0,
  dragonCards: ['card1'],
  dragonCardsPinned: true,
  cardWillpowerGain: 0,
};

describe('effectivePlayerCount', () => {
  it('uses the override when set', () => {
    expect(effectivePlayerCount([hero('warrior', true)], 3)).toBe(3);
  });

  it('falls back to the participating hero count, clamped to 2-4', () => {
    expect(effectivePlayerCount([hero('warrior', true)], null)).toBe(2);
    expect(
      effectivePlayerCount(
        [hero('warrior', true), hero('archer', true), hero('dwarf', false)],
        null,
      ),
    ).toBe(2);
    expect(
      effectivePlayerCount(
        [hero('warrior', true), hero('archer', true), hero('dwarf', true), hero('wizard', true)],
        null,
      ),
    ).toBe(4);
  });
});

describe('applyCreaturePreset', () => {
  it('fills a flat-strength preset (gor) and clears the dragon stack', () => {
    const result = applyCreaturePreset(BASE_CREATURE, 'gor', 'normal', 4);
    expect(result.presetKind).toBe('gor');
    expect(result.strength).toBe(2);
    expect(result.health).toEqual({ unit: 'willpower', current: 4 });
    expect(result.dice).toEqual({ die: 'd6', counts: [2, 3, 3] });
    expect(result.cardWillpowerGain).toBe(2);
    expect(result.dragonCards).toEqual([]);
    expect(result.dragonCardsPinned).toBe(false);
    // name/note untouched
    expect(result.name).toBe('Custom');
    expect(result.note).toBe('a note');
  });

  it('reads the tower skral strength off the legend table by difficulty and player count', () => {
    expect(applyCreaturePreset(BASE_CREATURE, 'towerSkral', 'easy', 3).strength).toBe(20);
    expect(applyCreaturePreset(BASE_CREATURE, 'towerSkral', 'normal', 4).strength).toBe(40);
  });

  it('reads the dragon strength off its own table and gives the dragon lives health', () => {
    const result = applyCreaturePreset(BASE_CREATURE, 'dragon', 'normal', 3);
    expect(result.strength).toBe(44);
    expect(result.health).toEqual({ unit: 'lives' });
  });
});
