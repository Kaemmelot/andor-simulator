import { describe, expect, it } from 'vitest';
import {
  CARD1_WILLPOWER_GAIN,
  CREATURE_PRESETS,
  DRAGON_CARDS,
  DRAGON_STRENGTH,
  HERO_BOARDS,
  TOWER_SKRAL_STRENGTH,
} from './domain';

describe('HERO_BOARDS', () => {
  it('gives each hero its die counts per GAME_RULES.md §6', () => {
    expect(HERO_BOARDS.warrior.dieCounts).toEqual([2, 3, 4]);
    expect(HERO_BOARDS.archer.dieCounts).toEqual([3, 4, 5]);
    expect(HERO_BOARDS.dwarf.dieCounts).toEqual([1, 2, 3]);
    expect(HERO_BOARDS.wizard.dieCounts).toEqual([1, 1, 1]);
  });

  it('marks the archer and wizard as helm-ineffective, the rest as helm-effective', () => {
    expect(HERO_BOARDS.warrior.helmEffective).toBe(true);
    expect(HERO_BOARDS.dwarf.helmEffective).toBe(true);
    expect(HERO_BOARDS.archer.helmEffective).toBe(false);
    expect(HERO_BOARDS.wizard.helmEffective).toBe(false);
  });

  it('gives only the archer rollsOneAtATime and only the wizard mayFlipOneDie', () => {
    for (const kind of ['warrior', 'archer', 'dwarf', 'wizard'] as const) {
      expect(HERO_BOARDS[kind].rollsOneAtATime).toBe(kind === 'archer');
      expect(HERO_BOARDS[kind].mayFlipOneDie).toBe(kind === 'wizard');
    }
  });
});

describe('CREATURE_PRESETS', () => {
  it('gives every creature the same shape — a dice table and a health shape', () => {
    for (const preset of Object.values(CREATURE_PRESETS)) {
      expect(preset.dice.counts).toHaveLength(3);
      expect(['willpower', 'lives']).toContain(preset.health.unit);
    }
  });

  it('fixes strength for the four base creatures and defers it for the legend-card ones', () => {
    expect(CREATURE_PRESETS.gor.strength).toBe(2);
    expect(CREATURE_PRESETS.skral.strength).toBe(6);
    expect(CREATURE_PRESETS.wardrak.strength).toBe(10);
    expect(CREATURE_PRESETS.troll.strength).toBe(14);
    expect(CREATURE_PRESETS.towerSkral.strength).toBeNull();
    expect(CREATURE_PRESETS.dragon.strength).toBeNull();
  });

  it("gives the wardrak's black die a null top band, and the dragon's black die every band", () => {
    expect(CREATURE_PRESETS.wardrak.dice).toEqual({ die: 'black', counts: [1, 2, null] });
    expect(CREATURE_PRESETS.dragon.dice).toEqual({ die: 'black', counts: [3, 3, 3] });
  });

  it('gives only the dragon a lives-based health pool', () => {
    expect(CREATURE_PRESETS.dragon.health).toEqual({ unit: 'lives', startingValue: 5 });
    for (const kind of ['gor', 'skral', 'wardrak', 'troll', 'towerSkral'] as const) {
      expect(CREATURE_PRESETS[kind].health.unit).toBe('willpower');
    }
  });
});

describe('legend-card strength tables', () => {
  it("gives the tower skral's strength by difficulty × player count", () => {
    expect(TOWER_SKRAL_STRENGTH.easy).toEqual({ 2: 10, 3: 20, 4: 30 });
    expect(TOWER_SKRAL_STRENGTH.normal).toEqual({ 2: 20, 3: 30, 4: 40 });
  });

  it("gives the dragon's strength by difficulty × player count", () => {
    expect(DRAGON_STRENGTH.easy).toEqual({ 2: 20, 3: 30, 4: 40 });
    expect(DRAGON_STRENGTH.normal).toEqual({ 2: 30, 3: 44, 4: 58 });
  });

  it("gives card 1's willpower gain by player count", () => {
    expect(CARD1_WILLPOWER_GAIN).toEqual({ 2: 4, 3: 3, 4: 2 });
  });
});

describe('DRAGON_CARDS', () => {
  it('carries all five cards, each with a stable, non-positional id', () => {
    expect(DRAGON_CARDS).toHaveLength(5);
    expect(DRAGON_CARDS.map((card) => card.id)).toEqual([
      'card1',
      'card2',
      'card3',
      'card4',
      'card5',
    ]);
  });

  it('marks exactly 7 of the 15 sections blockable — card 1 win, all of card 2, all of card 5', () => {
    const sections = DRAGON_CARDS.flatMap((card) => [card.win, card.draw, card.lose]);
    expect(sections).toHaveLength(15);
    expect(sections.filter((section) => section.blockable)).toHaveLength(7);

    const byId = new Map(DRAGON_CARDS.map((card) => [card.id, card]));
    expect(byId.get('card1')?.win.blockable).toBe(true);
    expect(byId.get('card1')?.draw.blockable).toBe(false);
    expect(byId.get('card1')?.lose.blockable).toBe(false);
    for (const section of ['win', 'draw', 'lose'] as const) {
      expect(byId.get('card2')?.[section].blockable).toBe(true);
      expect(byId.get('card5')?.[section].blockable).toBe(true);
    }
    for (const section of ['win', 'draw', 'lose'] as const) {
      expect(byId.get('card3')?.[section].blockable).toBe(false);
      expect(byId.get('card4')?.[section].blockable).toBe(false);
    }
  });

  it("carries a NaN sentinel, not a real number, for card 1's willpower gain", () => {
    // The real number is `creature.cardWillpowerGain` (spec §9.1); NaN pins the intent so a
    // reader who reaches for `DRAGON_CARDS` directly gets a loud, propagating wrong answer
    // instead of a quiet one.
    const byId = new Map(DRAGON_CARDS.map((card) => [card.id, card]));
    const draw = byId.get('card1')?.draw.effects[0];
    const lose = byId.get('card1')?.lose.effects[0];
    expect(draw?.kind).toBe('gainWillpower');
    expect(lose?.kind).toBe('gainWillpower');
    expect(draw?.kind === 'gainWillpower' && draw.amount).toBeNaN();
    expect(lose?.kind === 'gainWillpower' && lose.amount).toBeNaN();
  });

  it('offers two branches only where the rules name an "or" (GAME_RULES.md §12.2–§12.6)', () => {
    const byId = new Map(DRAGON_CARDS.map((card) => [card.id, card]));
    expect(byId.get('card2')?.win.effects).toHaveLength(2);
    expect(byId.get('card2')?.draw.effects).toHaveLength(2);
    expect(byId.get('card2')?.lose.effects).toHaveLength(2);
    expect(byId.get('card5')?.win.effects).toHaveLength(2);

    expect(byId.get('card1')?.win.effects).toHaveLength(1);
    expect(byId.get('card3')?.win.effects).toHaveLength(1);
    expect(byId.get('card4')?.win.effects).toHaveLength(1);
    expect(byId.get('card5')?.draw.effects).toHaveLength(1);
    expect(byId.get('card5')?.lose.effects).toHaveLength(1);
  });
});
