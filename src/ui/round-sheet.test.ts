import { describe, expect, it } from 'vitest';
import {
  type Answer,
  type BattleState,
  type DecisionPoint,
  type HeroKind,
  type HeroState,
  step,
} from '../engine';
import { createDefaultBattleState } from '../state';
import {
  activeRowHero,
  buildRows,
  committedHeroesValue,
  defaultAnswerFor,
  findAnswerIndex,
  isBlocking,
  peekCurrentDecision,
  sheetMemoryFromAnswers,
} from './round-sheet';

function makeHero(kind: HeroKind, overrides: Partial<HeroState> = {}): HeroState {
  return {
    kind,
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

/** A two-hero, item-free battle state (spec §14.1's bootstrap default has four heroes carrying
 *  brew/shield uses, which fire extra decision points these tests don't want) — built through
 *  `state`'s own `createDefaultBattleState` rather than a hand-rolled `prngState`, since `ui`
 *  reaches the engine only through `engine/index.ts` and that barrel does not export
 *  `createPrngState` (spec §2.3). */
function makeState(heroes: HeroState[] = [makeHero('warrior'), makeHero('wizard')]): BattleState {
  const base = createDefaultBattleState(12345);
  return { ...base, heroes };
}

describe('defaultAnswerFor', () => {
  it('picks the uneventful option for every non-blocking decision point', () => {
    const cases: [DecisionPoint, Answer['value']][] = [
      [
        {
          id: 'DP-RETREAT',
          round: 1,
          hero: 'warrior',
          effectiveWillpower: 10,
          overtimeCost: 0,
          roundProgress: { heroes: [], allyBonus: 0 },
          legalOptions: ['stay', 'leave'],
        },
        'stay',
      ],
      [
        {
          id: 'DP-OVERTIME',
          round: 1,
          hero: 'warrior',
          hoursLeft: 0,
          overtimeLeft: 3,
          willpowerAfterCost: 8,
          roundProgress: { heroes: [], allyBonus: 0 },
          legalOptions: ['pay', 'withdraw'],
        },
        'pay',
      ],
      [
        {
          id: 'DP-RUNESTONE',
          round: 1,
          hero: 'warrior',
          diceCount: 2,
          helmActive: false,
          roundProgress: { heroes: [], allyBonus: 0 },
          legalOptions: ['own-dice', 'black-die'],
        },
        'own-dice',
      ],
      [
        {
          id: 'DP-SHIELD',
          round: 1,
          hero: 'warrior',
          lossIfUnshielded: 2,
          wouldKnockOut: false,
          roundProgress: { heroes: [], allyBonus: 0 },
          legalOptions: ['shield', 'no-shield'],
        },
        'no-shield',
      ],
    ];
    for (const [point, expected] of cases) {
      expect(defaultAnswerFor(point).value).toEqual(expected);
    }
  });

  it('declines the brew, the herb, and the wizard flip', () => {
    expect(
      defaultAnswerFor({
        id: 'DP-BREW',
        round: 1,
        hero: 'warrior',
        highestSingle: 5,
        resolvedValue: 5,
        doubledValue: 10,
        roundProgress: { heroes: [], allyBonus: 0 },
        legalOptions: ['drink', 'decline'],
      }).value,
    ).toBe('decline');

    expect(
      defaultAnswerFor({
        id: 'DP-HERB',
        round: 1,
        hero: 'warrior',
        availableTokens: [{ tokenIndex: 0, bonus: 3 }],
        roundProgress: { heroes: [], allyBonus: 0 },
        legalOptions: [{ decision: 'none' }, { decision: 'use', tokenIndex: 0 }],
      }).value,
    ).toEqual({ decision: 'none' });

    expect(
      defaultAnswerFor({
        id: 'DP-WIZARD-FLIP',
        round: 1,
        hero: 'wizard',
        ownerHero: 'warrior',
        keptDice: [4],
        die: 'd6',
        diceRemaining: 0,
        helmActive: false,
        roundProgress: { heroes: [], allyBonus: 0 },
        legalOptions: [{ decision: 'decline' }, { decision: 'flip', dieIndex: 0 }],
      }).value,
    ).toEqual({ decision: 'decline' });
  });

  it('throws for the archer stop, which always blocks', () => {
    expect(() =>
      defaultAnswerFor({
        id: 'DP-ARCHER-STOP',
        round: 1,
        hero: 'archer',
        die: 4,
        diceRolled: 1,
        diceRemaining: 1,
        roundProgress: { heroes: [], allyBonus: 0 },
        legalOptions: ['stop', 'continue'],
      }),
    ).toThrow();
  });
});

describe('isBlocking', () => {
  it('is true only for DP-ARCHER-STOP', () => {
    expect(
      isBlocking({
        id: 'DP-ARCHER-STOP',
        round: 1,
        hero: 'archer',
        die: 4,
        diceRolled: 1,
        diceRemaining: 0,
        roundProgress: { heroes: [], allyBonus: 0 },
        legalOptions: ['stop', 'continue'],
      }),
    ).toBe(true);
    expect(
      isBlocking({
        id: 'DP-RETREAT',
        round: 1,
        hero: 'warrior',
        effectiveWillpower: 10,
        overtimeCost: 0,
        roundProgress: { heroes: [], allyBonus: 0 },
        legalOptions: ['stay', 'leave'],
      }),
    ).toBe(false);
  });
});

describe('peekCurrentDecision', () => {
  it('returns the same decision point on repeated peeks without consuming it', () => {
    const state = makeState();
    const first = peekCurrentDecision(state);
    const second = peekCurrentDecision(state);
    expect(first).toEqual(second);
    expect(first?.id).toBe('DP-RETREAT');
  });

  it('returns null once the round has nothing left to decide', () => {
    const state = makeState([]);
    // No participating heroes at all: the round resolves to withdrawal with zero yields.
    expect(peekCurrentDecision(state)).toBeNull();
  });

  it('advances to the next decision only through the real step(), not the peek', () => {
    const state = makeState();
    const dp = peekCurrentDecision(state);
    expect(dp).not.toBeNull();
    const result = step(state, {
      id: 'DP-RETREAT',
      value: 'stay',
      answerer: 'human',
      rationale: { kind: 'human' },
    });
    expect(result.kind).toBe('awaiting');
    // The original state, unmodified, still peeks at the same first decision.
    expect(peekCurrentDecision(state)?.id).toBe('DP-RETREAT');
  });
});

describe('buildRows', () => {
  it('marks the current hero, and defaults everyone else to not-started', () => {
    const heroes = [makeHero('warrior'), makeHero('wizard')];
    const rows = buildRows(
      heroes,
      null,
      {
        id: 'DP-RETREAT',
        round: 1,
        hero: 'warrior',
        effectiveWillpower: 10,
        overtimeCost: 0,
        roundProgress: { heroes: [], allyBonus: 0 },
        legalOptions: ['stay', 'leave'],
      },
      new Set(),
      new Set(),
    );
    expect(rows).toEqual([
      { hero: 'warrior', state: 'current', dieValue: null, strength: 5, strModifier: 0 },
      { hero: 'wizard', state: 'not-started', dieValue: null, strength: 5, strModifier: 0 },
    ]);
  });

  it('excludes a hero who is not participating at round start', () => {
    const heroes = [makeHero('warrior'), makeHero('wizard', { participating: false })];
    const rows = buildRows(heroes, null, null, new Set(), new Set());
    expect(rows.map((r) => r.hero)).toEqual(['warrior']);
  });

  it('reads a landed die value from the latest roundProgress snapshot', () => {
    const heroes = [makeHero('warrior'), makeHero('wizard')];
    const rows = buildRows(
      heroes,
      {
        allyBonus: 0,
        heroes: [
          {
            hero: 'warrior',
            strength: 5,
            strModifier: 0,
            currentWillpower: 10,
            wpModifier: 0,
            helmActive: false,
            runeStones: false,
            dieValue: 7,
          },
          {
            hero: 'wizard',
            strength: 5,
            strModifier: 0,
            currentWillpower: 10,
            wpModifier: 0,
            helmActive: false,
            runeStones: false,
            dieValue: null,
          },
        ],
      },
      {
        id: 'DP-HERB',
        round: 1,
        hero: 'wizard',
        availableTokens: [],
        roundProgress: { heroes: [], allyBonus: 0 },
        legalOptions: [{ decision: 'none' }],
      },
      new Set(),
      new Set(),
    );
    expect(rows[0]).toEqual({
      hero: 'warrior',
      state: 'done',
      dieValue: 7,
      strength: 5,
      strModifier: 0,
    });
    expect(rows[1]?.state).toBe('current');
  });

  it('marks the flip owner current, not the wizard answering it, for DP-WIZARD-FLIP', () => {
    const heroes = [makeHero('warrior'), makeHero('wizard')];
    const rows = buildRows(
      heroes,
      null,
      {
        id: 'DP-WIZARD-FLIP',
        round: 1,
        hero: 'wizard',
        ownerHero: 'warrior',
        keptDice: [4],
        die: 'd6',
        diceRemaining: 0,
        helmActive: false,
        roundProgress: { heroes: [], allyBonus: 0 },
        legalOptions: [{ decision: 'decline' }],
      },
      new Set(),
      new Set(),
    );
    expect(rows[0]?.state).toBe('current'); // warrior, the owner
    expect(rows[1]?.state).toBe('not-started'); // wizard, merely answering
  });

  it('marks a hero left or withdrawn from the sheet-local sets, overriding progress', () => {
    const heroes = [makeHero('warrior'), makeHero('wizard')];
    const rows = buildRows(heroes, null, null, new Set(['warrior']), new Set(['wizard']));
    expect(rows[0]?.state).toBe('left');
    expect(rows[1]?.state).toBe('withdrawn');
  });
});

describe('findAnswerIndex', () => {
  const human = { answerer: 'human' as const, rationale: { kind: 'human' as const } };

  it('finds an already-answered decision by replaying the round from the start', () => {
    // A wizard alongside keeps the round awaiting past the runestone choice (his flip offers on
    // the warriors dice), which a lone rune-stone warrior would not — the round would otherwise
    // run straight to `ready`/`done` with no further yields, clearing `roundAnswers` entirely.
    const base = makeHero('warrior');
    const heroes = [{ ...base, items: { ...base.items, runeStones: true } }, makeHero('wizard')];
    let state = makeState(heroes);

    let result = step(state, { id: 'DP-RETREAT', value: 'stay', ...human });
    if (result.kind !== 'awaiting' || result.at.id !== 'DP-RETREAT') {
      throw new Error('expected the wizards DP-RETREAT next');
    }
    result = step(result.state, { id: 'DP-RETREAT', value: 'stay', ...human });
    if (result.kind !== 'awaiting' || result.at.id !== 'DP-RUNESTONE') {
      throw new Error('expected DP-RUNESTONE next');
    }
    result = step(result.state, { id: 'DP-RUNESTONE', value: 'own-dice', ...human });
    if (result.kind !== 'awaiting') throw new Error('expected the round still in progress');
    state = result.state;

    expect(findAnswerIndex(state, (p) => p.id === 'DP-RUNESTONE' && p.hero === 'warrior')).toBe(2);
    expect(findAnswerIndex(state, (p) => p.id === 'DP-SHIELD')).toBeNull();
  });

  it('returns the latest match, not the first, when a decision recurs', () => {
    // The warrior rolls several dice, none one-at-a-time: each kept die offers the wizard a flip
    // (declined here), landing more than one DP-WIZARD-FLIP entry for the same owner this round.
    const state = makeState([makeHero('warrior'), makeHero('wizard')]);
    let result = step(state, { id: 'DP-RETREAT', value: 'stay', ...human });
    if (result.kind !== 'awaiting' || result.at.id !== 'DP-RETREAT') {
      throw new Error('expected the wizards DP-RETREAT next');
    }
    result = step(result.state, { id: 'DP-RETREAT', value: 'stay', ...human });
    if (result.kind !== 'awaiting' || result.at.id !== 'DP-WIZARD-FLIP') {
      throw new Error('expected the first flip offer on the warriors first die');
    }
    result = step(result.state, { id: 'DP-WIZARD-FLIP', value: { decision: 'decline' }, ...human });
    if (result.kind !== 'awaiting' || result.at.id !== 'DP-WIZARD-FLIP') {
      throw new Error('expected a second flip offer on the warriors second die');
    }
    const secondFlipIndex = result.state.roundAnswers.length;
    result = step(result.state, { id: 'DP-WIZARD-FLIP', value: { decision: 'decline' }, ...human });
    if (result.kind !== 'awaiting') throw new Error('expected the round still in progress');

    expect(
      findAnswerIndex(result.state, (p) => p.id === 'DP-WIZARD-FLIP' && p.ownerHero === 'warrior'),
    ).toBe(secondFlipIndex);
  });
});

describe('sheetMemoryFromAnswers', () => {
  const human = { answerer: 'human' as const, rationale: { kind: 'human' as const } };

  it('reports a hero as left or withdrawn from the answer log alone', () => {
    const state = makeState([makeHero('warrior'), makeHero('wizard')]);
    let result = step(state, { id: 'DP-RETREAT', value: 'leave', ...human });
    if (result.kind !== 'awaiting') throw new Error('expected the wizards DP-RETREAT next');
    result = step(result.state, { id: 'DP-RETREAT', value: 'stay', ...human });

    const memory = sheetMemoryFromAnswers(result.state);
    expect(memory.leftHeroes.has('warrior')).toBe(true);
    expect(memory.withdrawnHeroes.has('warrior')).toBe(false);
  });

  it('drops a discarded leave once a within-round reanswer truncates past it (spec §10.3)', () => {
    const state = makeState([makeHero('warrior'), makeHero('wizard')]);
    const result = step(state, { id: 'DP-RETREAT', value: 'leave', ...human });
    if (result.kind !== 'awaiting') throw new Error('expected the wizards DP-RETREAT next');

    // Re-answer index 0 (the warrior) with `stay` instead — the warrior's own earlier `leave`
    // must stop being reported once the round has replayed past it.
    const truncated: BattleState = { ...result.state, roundAnswers: [] };
    const reanswered = step(truncated, { id: 'DP-RETREAT', value: 'stay', ...human });
    if (reanswered.kind !== 'awaiting') throw new Error('expected the round still in progress');

    expect(sheetMemoryFromAnswers(reanswered.state).leftHeroes.has('warrior')).toBe(false);
  });
});

describe('activeRowHero', () => {
  it('is the first not-started or current row, in row order', () => {
    expect(
      activeRowHero([
        { hero: 'warrior', state: 'done', dieValue: 6, strength: 5, strModifier: 0 },
        { hero: 'wizard', state: 'not-started', dieValue: null, strength: 5, strModifier: 0 },
      ]),
    ).toBe('wizard');
    expect(
      activeRowHero([
        { hero: 'warrior', state: 'current', dieValue: null, strength: 5, strModifier: 0 },
        { hero: 'wizard', state: 'not-started', dieValue: null, strength: 5, strModifier: 0 },
      ]),
    ).toBe('warrior');
  });

  it('is null once every row has resolved, left, or withdrawn', () => {
    expect(
      activeRowHero([
        { hero: 'warrior', state: 'done', dieValue: 6, strength: 5, strModifier: 0 },
        { hero: 'wizard', state: 'left', dieValue: null, strength: 5, strModifier: 0 },
      ]),
    ).toBeNull();
  });
});

describe('committedHeroesValue', () => {
  it('is null when nothing has landed yet', () => {
    expect(
      committedHeroesValue(
        [{ hero: 'warrior', state: 'current', dieValue: null, strength: 5, strModifier: 0 }],
        0,
      ),
    ).toBeNull();
  });

  it('sums only rows whose die has landed, plus the ally bonus', () => {
    expect(
      committedHeroesValue(
        [
          { hero: 'warrior', state: 'done', dieValue: 6, strength: 5, strModifier: 1 },
          { hero: 'wizard', state: 'current', dieValue: null, strength: 4, strModifier: 0 },
        ],
        4,
      ),
    ).toBe(6 + 5 + 1 + 4);
  });
});
