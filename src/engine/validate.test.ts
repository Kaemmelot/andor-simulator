import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '../config';
import { type BattleState, type CreatureState, type HeroState } from './battle';
import { type HeroKind } from './domain';
import { createPrngState } from './rng';
import { type Issue, type IssueCode, hasBlockingError, validate } from './validate';

function makeHero(kind: HeroKind, overrides: Partial<HeroState> = {}): HeroState {
  return {
    kind,
    participating: true,
    currentWillpower: 7,
    strength: 1,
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

function makeCreature(overrides: Partial<CreatureState> = {}): CreatureState {
  return {
    presetKind: 'gor',
    name: null,
    note: '',
    strength: 2,
    health: { unit: 'willpower', current: 4 },
    dice: { die: 'd6', counts: [2, 3, 3] },
    wpModifier: 0,
    strModifier: 0,
    dragonCards: [],
    dragonCardsPinned: false,
    cardWillpowerGain: 4,
    ...overrides,
  };
}

function makeState(overrides: Partial<BattleState> = {}): BattleState {
  return {
    schemaVersion: SCHEMA_VERSION,
    seed: 1,
    prngState: createPrngState(1),
    round: 0,
    outcome: null,
    dieTrainWaits: false,
    heroes: [makeHero('warrior')],
    allies: { thorald: false, dwarves: false },
    creature: makeCreature(),
    setup: { difficulty: 'normal', playerCountOverride: null },
    policy: { itemsPolicy: 'auto', shieldThreshold: 5, brewThreshold: 3, strengthThreshold: 1 },
    log: [],
    roundAnswers: [],
    roundDieOverrides: [],
    ...overrides,
  };
}

function codes(issues: readonly Issue[]): IssueCode[] {
  return issues.map((issue) => issue.code);
}

describe('a well-formed configuration', () => {
  it('has nothing to say about it', () => {
    expect(validate(makeState())).toEqual([]);
    expect(hasBlockingError(validate(makeState()))).toBe(false);
  });

  it('is a pure function of the state, safe to run on every keystroke', () => {
    const items = {
      helm: true,
      runeStones: false,
      brewPortions: 0 as const,
      shieldUses: 0 as const,
      herbs: [],
    };
    const state = makeState({ heroes: [makeHero('archer', { items })] });
    const before = JSON.parse(JSON.stringify(state)) as BattleState;
    expect(validate(state)).toEqual(validate(state));
    expect(state).toEqual(before);
  });
});

// ---------------------------------------------------------------------------
// Errors — and only these two block the Run button (spec §6)
// ---------------------------------------------------------------------------

describe('errors', () => {
  it('flags a group with no participating hero', () => {
    const state = makeState({ heroes: [makeHero('warrior', { participating: false })] });
    const issues = validate(state);
    expect(codes(issues)).toContain('no-participating-hero');
    expect(issues[0]?.severity).toBe('error');
    expect(issues[0]?.target).toEqual({ kind: 'group', field: 'heroes' });
    expect(hasBlockingError(issues)).toBe(true);
  });

  it('flags a creature already at 0 health in a round-0 state', () => {
    const creature = makeCreature({ health: { unit: 'willpower', current: 0 } });
    const issues = validate(makeState({ creature }));
    expect(codes(issues)).toContain('creature-already-defeated');
    const issue = issues.find((candidate) => candidate.code === 'creature-already-defeated');
    expect(issue?.severity).toBe('error');
    expect(issue?.target).toEqual({ kind: 'creature', field: 'health' });
  });

  it('says nothing about a creature at 0 in a fight that has already been stepped', () => {
    const creature = makeCreature({ health: { unit: 'willpower', current: 0 } });
    const issues = validate(makeState({ creature, round: 3 }));
    expect(codes(issues)).not.toContain('creature-already-defeated');
  });
});

// ---------------------------------------------------------------------------
// Warnings — every one of them blocks nothing (spec §6)
// ---------------------------------------------------------------------------

describe('warnings', () => {
  it('warns on a hero strength off the 1–14 track', () => {
    for (const strength of [0, 15]) {
      const issues = validate(makeState({ heroes: [makeHero('warrior', { strength })] }));
      const issue = issues.find((candidate) => candidate.code === 'hero-strength-out-of-range');
      expect(issue?.severity).toBe('warning');
      expect(issue?.params).toEqual({ value: strength, min: 1, max: 14 });
      expect(issue?.target).toEqual({ kind: 'hero', hero: 'warrior', field: 'strength' });
      expect(hasBlockingError(issues)).toBe(false);
    }
  });

  it('never counts a within-round herb bonus against the strength track', () => {
    // A hero at 13 eating a +4 herb contributes 17 and is entirely legal (GAME_RULES.md §5).
    const hero = makeHero('warrior', { strength: 13, strModifier: 4 });
    expect(codes(validate(makeState({ heroes: [hero] })))).not.toContain(
      'hero-strength-out-of-range',
    );
  });

  it('warns on a hero willpower off the 1–20 track', () => {
    for (const currentWillpower of [0, 21]) {
      const issues = validate(makeState({ heroes: [makeHero('dwarf', { currentWillpower })] }));
      const issue = issues.find((candidate) => candidate.code === 'hero-willpower-out-of-range');
      expect(issue?.severity).toBe('warning');
      expect(issue?.target).toEqual({ kind: 'hero', hero: 'dwarf', field: 'currentWillpower' });
    }
  });

  it('warns on a creature strength with no field on the display, never refusing it', () => {
    const issues = validate(makeState({ creature: makeCreature({ strength: 7 }) }));
    const issue = issues.find((c) => c.code === 'creature-strength-not-on-display');
    expect(issue?.severity).toBe('warning');
    expect(issue?.target).toEqual({ kind: 'creature', field: 'strength' });
    expect(hasBlockingError(issues)).toBe(false);
  });

  it('accepts every strength field the display actually carries', () => {
    for (const strength of [0, 2, 6, 10, 14, 20, 30, 40, 44, 58]) {
      const issues = validate(makeState({ creature: makeCreature({ strength }) }));
      expect(codes(issues)).not.toContain('creature-strength-not-on-display');
    }
  });

  it('blocks a creature whose willpower row has no field for its die', () => {
    // No creature with black dice ever reaches the top row (GAME_RULES.md §9), so the engine has
    // no dice count to roll there and every fight would throw.
    const creature = makeCreature({
      strength: 10,
      health: { unit: 'willpower', current: 15 },
      dice: { die: 'black', counts: [1, 2, null] },
    });
    const issues = validate(makeState({ creature }));
    expect(codes(issues)).toContain('creature-willpower-has-no-dice-row');
    expect(hasBlockingError(issues)).toBe(true);
  });

  it('lets a dragon with a stack through, and blocks one with no cards or an unknown one', () => {
    const dragon = { health: { unit: 'lives' as const }, strength: 30 };
    const stacked = validate(
      makeState({ creature: makeCreature({ ...dragon, dragonCards: ['card1', 'card2'] }) }),
    );
    expect(hasBlockingError(stacked)).toBe(false);
    const empty = validate(makeState({ creature: makeCreature(dragon) }));
    expect(codes(empty)).toContain('creature-already-defeated');
    const unknown = validate(
      makeState({ creature: makeCreature({ ...dragon, dragonCards: ['card9' as 'card1'] }) }),
    );
    expect(codes(unknown)).toContain('unknown-dragon-card');
    expect(hasBlockingError(unknown)).toBe(true);
  });

  it('warns once per duplicate card in a dragon stack, tolerating it', () => {
    const creature = makeCreature({
      health: { unit: 'lives' },
      strength: 30,
      dragonCards: ['card1', 'card2', 'card1'],
    });
    const issues = validate(makeState({ creature }));
    expect(codes(issues).filter((code) => code === 'duplicate-dragon-card')).toHaveLength(1);
    const issue = issues.find((candidate) => candidate.code === 'duplicate-dragon-card');
    expect(issue?.params).toEqual({ cardId: 'card1' });
    expect(issue?.severity).toBe('warning');
  });

  it('warns on two +3 herb tokens, and on a third +4', () => {
    const state = makeState({
      heroes: [
        makeHero('warrior', {
          items: {
            helm: false,
            runeStones: false,
            brewPortions: 0,
            shieldUses: 0,
            herbs: [
              { bonus: 3, locked: false },
              { bonus: 4, locked: false },
            ],
          },
        }),
        makeHero('dwarf', {
          items: {
            helm: false,
            runeStones: false,
            brewPortions: 0,
            shieldUses: 0,
            herbs: [
              { bonus: 3, locked: false },
              { bonus: 4, locked: false },
              { bonus: 4, locked: false },
            ],
          },
        }),
      ],
    });
    const issues = validate(state).filter((issue) => issue.code === 'too-many-herb-tokens');
    expect(issues).toHaveLength(2);
    expect(issues[0]?.params).toEqual({ bonus: 3, count: 2, allowed: 1 });
    expect(issues[1]?.params).toEqual({ bonus: 4, count: 3, allowed: 2 });
    expect(issues[0]?.target).toEqual({ kind: 'group', field: 'herbs' });
  });

  it('accepts the three tokens that actually exist', () => {
    const herbs = [
      { bonus: 3 as const, locked: false },
      { bonus: 4 as const, locked: false },
      { bonus: 4 as const, locked: false },
    ];
    const items = {
      helm: false,
      runeStones: false,
      brewPortions: 0 as const,
      shieldUses: 0 as const,
      herbs,
    };
    expect(codes(validate(makeState({ heroes: [makeHero('warrior', { items })] })))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Inert items are legal (spec §6)
// ---------------------------------------------------------------------------

describe('inert items', () => {
  const helmed = (kind: HeroKind) =>
    makeState({
      heroes: [
        makeHero(kind, {
          items: { helm: true, runeStones: false, brewPortions: 0, shieldUses: 0, herbs: [] },
        }),
      ],
    });

  it('warns "no effect for this hero" for an archer or a wizard carrying a helm', () => {
    for (const kind of ['archer', 'wizard'] as const) {
      const issues = validate(helmed(kind));
      const issue = issues.find((c) => c.code === 'item-has-no-effect-for-this-hero');
      expect(issue?.severity).toBe('warning');
      expect(issue?.params).toEqual({ item: 'helm' });
      expect(issue?.target).toEqual({ kind: 'hero', hero: kind, field: 'helm' });
      // Legal, never a refusal: items pass between heroes outside a fight.
      expect(hasBlockingError(issues)).toBe(false);
    }
  });

  it('says nothing about a helm on a hero whose board reads it', () => {
    for (const kind of ['warrior', 'dwarf'] as const) {
      expect(codes(validate(helmed(kind)))).toEqual([]);
    }
  });

  it('is a distinct code from an invalid value', () => {
    const inert = validate(helmed('archer'))[0]?.code;
    const invalid = validate(makeState({ heroes: [makeHero('warrior', { strength: 99 })] }))[0]
      ?.code;
    expect(inert).not.toBe(invalid);
  });
});

// ---------------------------------------------------------------------------
// The module boundary (spec §6)
// ---------------------------------------------------------------------------

describe('the layering', () => {
  it('is imported by no engine module and carries no user-facing message', () => {
    const sources = import.meta.glob(
      ['./battle.ts', './dice.ts', './expectations.ts', './domain.ts', './rng.ts'],
      { query: '?raw', import: 'default', eager: true },
    ) as Record<string, string>;
    for (const source of Object.values(sources)) {
      expect(source).not.toMatch(/from '\.\/validate'/);
    }
    const items = {
      helm: true,
      runeStones: false,
      brewPortions: 0 as const,
      shieldUses: 0 as const,
      herbs: [],
    };
    const everyIssue = validate(
      makeState({
        heroes: [makeHero('archer', { strength: 99, currentWillpower: 99, items })],
        creature: makeCreature({ strength: 7 }),
      }),
    );
    for (const issue of everyIssue) {
      expect(Object.keys(issue).sort()).toEqual(['code', 'params', 'severity', 'target']);
    }
  });
});
