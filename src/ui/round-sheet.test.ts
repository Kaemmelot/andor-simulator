import { describe, expect, it } from 'vitest';
import {
  type Answer,
  type BattleState,
  type DecisionPoint,
  type HeroKind,
  type HeroState,
  type RoundProgress,
  type RoundProgressHero,
  type StepResult,
  roundDecisions,
  step,
  answersForRound,
} from '../engine';
import { createAppState, createDefaultBattleState } from '../state';
import {
  activeRowHero,
  buildRows,
  committedHeroesValue,
  completedRoundNumbers,
  defaultAnswerFor,
  dieTrainReveal,
  frozenRoundFrom,
  creatureRowValue,
  heroRowValue,
  isBlocking,
  lastIndexMatching,
  legalDieValues,
  peekCurrentDecision,
  pumpRound,
  rewindIndexForRow,
  rowIsResolved,
  sheetMemoryFromAnswers,
  withDieOverride,
} from './round-sheet';

/** An empty round-as-it-stands, for decision points these tests build by hand: no hero has rolled
 *  and the creature has not either (`RoundProgress.creature`, spec §10.2's last row). */
function emptyRoundProgress(heroes: RoundProgressHero[] = []): RoundProgress {
  return {
    heroes,
    allyBonus: 0,
    creature: {
      strength: 0,
      strModifier: 0,
      dieValue: null,
      diceFaces: [],
      diceFacesStartIndex: null,
    },
    drawIndex: 0,
  };
}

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
          roundProgress: emptyRoundProgress(),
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
          roundProgress: emptyRoundProgress(),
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
          roundProgress: emptyRoundProgress(),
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
          roundProgress: emptyRoundProgress(),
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
        roundProgress: emptyRoundProgress(),
        legalOptions: ['drink', 'decline'],
      }).value,
    ).toBe('decline');

    expect(
      defaultAnswerFor({
        id: 'DP-HERB',
        round: 1,
        hero: 'warrior',
        availableTokens: [{ tokenIndex: 0, bonus: 3 }],
        roundProgress: emptyRoundProgress(),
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
        roundProgress: emptyRoundProgress(),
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
        roundProgress: emptyRoundProgress(),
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
        roundProgress: emptyRoundProgress(),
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
        roundProgress: emptyRoundProgress(),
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
        roundProgress: emptyRoundProgress(),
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
        creature: {
          strength: 0,
          strModifier: 0,
          dieValue: null,
          diceFaces: [],
          diceFacesStartIndex: null,
        },
        drawIndex: 0,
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
            diceFaces: [7],
            diceFacesDie: 'd6',
            diceFacesStartIndex: 0,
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
            diceFaces: [],
            diceFacesDie: null,
            diceFacesStartIndex: null,
          },
        ],
      },
      {
        id: 'DP-HERB',
        round: 1,
        hero: 'wizard',
        availableTokens: [],
        roundProgress: emptyRoundProgress(),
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
        roundProgress: emptyRoundProgress(),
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

describe('roundDecisions and lastIndexMatching', () => {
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

    expect(
      lastIndexMatching(
        roundDecisions(state),
        (p) => p.id === 'DP-RUNESTONE' && p.hero === 'warrior',
      ),
    ).toBe(2);
    expect(lastIndexMatching(roundDecisions(state), (p) => p.id === 'DP-SHIELD')).toBeNull();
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
      lastIndexMatching(
        roundDecisions(result.state),
        (p) => p.id === 'DP-WIZARD-FLIP' && p.ownerHero === 'warrior',
      ),
    ).toBe(secondFlipIndex);
  });
});

describe('pumpRound', () => {
  /** A `step` that drives the real engine and records which decisions it was asked to answer. */
  function recordingStep(start: BattleState) {
    let state = start;
    const answered: Answer['id'][] = [];
    const results: StepResult[] = [];
    const stepFn = (answer: Answer): StepResult => {
      answered.push(answer.id);
      const result = step(state, answer);
      state = result.state;
      results.push(result);
      return result;
    };
    return { stepFn, answered, results };
  }

  it("walks every hero's R1 on defaults and stops once the first hero's dice have landed", () => {
    const start = makeState([makeHero('warrior'), makeHero('wizard')]);
    const { stepFn, answered, results } = recordingStep(start);

    const stoppedAt = pumpRound(start, stepFn, (rows) =>
      rowIsResolved(rows.find((row) => row.hero === 'warrior')),
    );

    expect(answered.slice(0, 2)).toEqual(['DP-RETREAT', 'DP-RETREAT']);
    expect(stoppedAt?.heroes.find((h) => h.hero === 'warrior')?.dieValue).not.toBeNull();
    expect(stoppedAt?.heroes.find((h) => h.hero === 'wizard')?.dieValue).toBeNull();
    expect(results.at(-1)?.kind).toBe('awaiting');
  });

  it('returns null once the round commits', () => {
    const start = makeState([makeHero('warrior'), makeHero('wizard')]);
    const { stepFn, results } = recordingStep(start);

    expect(pumpRound(start, stepFn, () => false)).toBeNull();
    expect(results.at(-1)?.kind).not.toBe('awaiting');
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

describe('heroRowValue and creatureRowValue', () => {
  it('are null until the die has landed, and the sum once it has', () => {
    const pending = {
      hero: 'warrior' as const,
      state: 'current' as const,
      dieValue: null,
      strength: 5,
      strModifier: 0,
    };
    expect(heroRowValue(pending)).toBeNull();
    expect(heroRowValue({ ...pending, state: 'done', dieValue: 6, strModifier: 3 })).toBe(14);

    expect(creatureRowValue(null)).toBeNull();
    expect(creatureRowValue(emptyRoundProgress())).toBeNull();
    expect(
      creatureRowValue({
        heroes: [],
        allyBonus: 0,
        creature: {
          strength: 2,
          strModifier: 1,
          dieValue: 9,
          diceFaces: [],
          diceFacesStartIndex: null,
        },
        drawIndex: 0,
      }),
    ).toBe(12);
  });
});

describe('sheetMemoryFromAnswers, on the hours the round has charged (spec §10.6)', () => {
  const human = { answerer: 'human' as const, rationale: { kind: 'human' as const } };

  it('counts an ordinary hour for a hero who stayed with hours still on his clock', () => {
    const state = makeState([makeHero('warrior'), makeHero('wizard')]);
    const result = step(state, { id: 'DP-RETREAT', value: 'stay', ...human });
    if (result.kind !== 'awaiting') throw new Error('expected the wizards DP-RETREAT next');
    const memory = sheetMemoryFromAnswers(result.state);
    expect(memory.hoursPaid.has('warrior')).toBe(true);
    expect(memory.overtimePaid.has('warrior')).toBe(false);
    // The wizard has not been asked yet, so nothing has been charged to him.
    expect(memory.hoursPaid.has('wizard')).toBe(false);
  });

  it('counts an overtime hour instead once the clock has run out', () => {
    const heroes = [makeHero('warrior', { hours: 0 }), makeHero('wizard')];
    let result = step(makeState(heroes), { id: 'DP-RETREAT', value: 'stay', ...human });
    if (result.kind !== 'awaiting' || result.at.id !== 'DP-OVERTIME') {
      throw new Error('expected DP-OVERTIME for a warrior with no hours left');
    }
    result = step(result.state, { id: 'DP-OVERTIME', value: 'pay', ...human });
    if (result.kind !== 'awaiting') throw new Error('expected the round still in progress');
    const memory = sheetMemoryFromAnswers(result.state);
    expect(memory.overtimePaid.has('warrior')).toBe(true);
    expect(memory.hoursPaid.has('warrior')).toBe(false);
  });

  it('takes the hour back with a leave answered retroactively (spec §10.3)', () => {
    const state = makeState([makeHero('warrior'), makeHero('wizard')]);
    const stayed = step(state, { id: 'DP-RETREAT', value: 'stay', ...human });
    if (stayed.kind !== 'awaiting') throw new Error('expected the wizards DP-RETREAT next');
    expect(sheetMemoryFromAnswers(stayed.state).hoursPaid.has('warrior')).toBe(true);

    const left = step(state, { id: 'DP-RETREAT', value: 'leave', ...human });
    if (left.kind !== 'awaiting') throw new Error('expected the wizards DP-RETREAT next');
    const memory = sheetMemoryFromAnswers(left.state);
    expect(memory.hoursPaid.has('warrior')).toBe(false);
    expect(memory.leftHeroes.has('warrior')).toBe(true);
  });
});

describe('rewindIndexForRow (spec §10.6: tapping a resolved row)', () => {
  const human = { answerer: 'human' as const, rationale: { kind: 'human' as const } };

  it('is null while no die has landed at all', () => {
    const state = makeState([makeHero('warrior'), makeHero('wizard')]);
    const result = step(state, { id: 'DP-RETREAT', value: 'stay', ...human });
    if (result.kind !== 'awaiting') throw new Error('expected the wizards DP-RETREAT next');
    expect(rewindIndexForRow(result.state, 'warrior')).toBeNull();
  });

  it('points at the answer that reopens the row: re-giving it unlands that hero`s die', () => {
    const state = makeState([makeHero('warrior'), makeHero('wizard')]);
    let result = step(state, { id: 'DP-RETREAT', value: 'stay', ...human });
    if (result.kind !== 'awaiting') throw new Error('expected the wizards DP-RETREAT next');
    result = step(result.state, { id: 'DP-RETREAT', value: 'stay', ...human });
    // The warrior rolls, offering the wizard a flip on each kept die; decline until his row is in.
    while (result.kind === 'awaiting' && result.at.id === 'DP-WIZARD-FLIP') {
      const landed = result.at.roundProgress.heroes.find((h) => h.hero === 'warrior');
      if (landed?.dieValue != null) break;
      result = step(result.state, {
        id: 'DP-WIZARD-FLIP',
        value: { decision: 'decline' },
        ...human,
      });
    }
    if (result.kind !== 'awaiting') throw new Error('expected the round still in progress');
    const landedState = result.state;
    const dieLanded = (s: typeof landedState) =>
      peekCurrentDecision(s)?.roundProgress.heroes.find((h) => h.hero === 'warrior')?.dieValue ??
      null;
    if (dieLanded(landedState) === null) {
      throw new Error('expected the warriors die to have landed');
    }

    const at = rewindIndexForRow(landedState, 'warrior');
    expect(at).not.toBeNull();
    const answer = landedState.roundAnswers[at ?? 0];
    if (answer === undefined) throw new Error('expected an answer at that index');
    const reopened = step(
      { ...landedState, roundAnswers: landedState.roundAnswers.slice(0, at ?? 0) },
      answer,
    );
    if (reopened.kind !== 'awaiting') throw new Error('expected the round still in progress');
    expect(dieLanded(reopened.state)).toBeNull();
  });
});

describe('legalDieValues (spec §10.7)', () => {
  it('offers six chips for a d6, one per face', () => {
    expect(legalDieValues('d6')).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('offers four chips for the black die, one per value, not one per face', () => {
    // Physical faces are 6, 6, 8, 10, 10, 12 — the two repeats collapse to one chip each.
    expect(legalDieValues('black')).toEqual([6, 8, 10, 12]);
  });
});

describe('dieTrainReveal (spec §10.7, ticket 16)', () => {
  const human = { answerer: 'human' as const, rationale: { kind: 'human' as const } };

  it('is null before this hero has rolled at all', () => {
    const state = makeState([makeHero('warrior')]);
    const result = step(state);
    if (result.kind !== 'awaiting' || result.at.id !== 'DP-RETREAT') {
      throw new Error('expected DP-RETREAT first');
    }
    expect(dieTrainReveal(result.at.roundProgress, 'warrior', [])).toBeNull();
  });

  it('reveals a resolved row`s individual dice, in draw order', () => {
    // A hero carrying brew is offered `DP-BREW` right after his dice land — the first moment his
    // `RoundProgressHero.diceFaces` are populated.
    const hero = makeHero('warrior', {
      items: { helm: false, runeStones: false, brewPortions: 1, shieldUses: 0, herbs: [] },
    });
    const state = makeState([hero]);
    const result = step(state, { id: 'DP-RETREAT', value: 'stay', ...human });
    if (result.kind !== 'awaiting' || result.at.id !== 'DP-BREW') {
      throw new Error('expected DP-BREW next');
    }
    const progressHero = result.at.roundProgress.heroes.find((h) => h.hero === 'warrior');
    if (progressHero === undefined) throw new Error('expected the warrior in roundProgress');
    expect(progressHero.diceFaces.length).toBeGreaterThan(0);

    const reveal = dieTrainReveal(result.at.roundProgress, 'warrior', []);
    expect(reveal).toHaveLength(progressHero.diceFaces.length);
    expect(reveal?.map((d) => d.drawIndex)).toEqual(
      progressHero.diceFaces.map((_, i) => (progressHero.diceFacesStartIndex ?? 0) + i),
    );
    for (const [i, die] of (reveal ?? []).entries()) {
      expect(die.die).toBe('d6');
      expect(die.override).toBeNull();
      expect(die.natural).toBe(progressHero.diceFaces[i]);
    }
  });

  it('reports an override`s replaced value as `natural`, not the overridden face', () => {
    const hero = makeHero('warrior', {
      items: { helm: false, runeStones: false, brewPortions: 1, shieldUses: 0, herbs: [] },
    });
    const overridden: BattleState = {
      ...makeState([hero]),
      roundDieOverrides: [{ value: 6, replacedValue: 2 }],
    };
    const result = step(overridden, { id: 'DP-RETREAT', value: 'stay', ...human });
    if (result.kind !== 'awaiting' || result.at.id !== 'DP-BREW') {
      throw new Error('expected DP-BREW next');
    }
    const reveal = dieTrainReveal(result.at.roundProgress, 'warrior', [
      { value: 6, replacedValue: 2 },
    ]);
    expect(reveal?.[0]).toEqual({ drawIndex: 0, die: 'd6', natural: 2, override: 6 });
  });

  it('is null for a hero the round progress does not carry at all', () => {
    expect(dieTrainReveal(emptyRoundProgress(), 'warrior', [])).toBeNull();
  });
});

describe('withDieOverride (spec §10.4)', () => {
  it('sets an override at an arbitrary index, padding with `null` holes', () => {
    const state = makeState();
    const overrides = withDieOverride(state, 2, 6, 3);
    expect(overrides).toEqual([null, null, { value: 6, replacedValue: 3 }]);
  });

  it('clears an override back to a `null` hole without disturbing its neighbours', () => {
    const state = { ...makeState(), roundDieOverrides: withDieOverride(makeState(), 1, 5, 2) };
    const cleared = withDieOverride(state, 1, null, 2);
    expect(cleared).toEqual([null, null]);
  });

  it('leaves earlier overrides in place when a later one is set', () => {
    const first = withDieOverride(makeState(), 0, 4, 1);
    const state = { ...makeState(), roundDieOverrides: first };
    const both = withDieOverride(state, 1, 6, 3);
    expect(both).toEqual([
      { value: 4, replacedValue: 1 },
      { value: 6, replacedValue: 3 },
    ]);
  });
});

/** Plays one round to its end with `play`'s own fixed defaults (mirrors `RoundSheet.svelte`'s
 *  `pump()`), so a test can produce a real committed round without reaching past `round-sheet.ts`
 *  for `policy` (`ui` may not import it, spec §2.3). `makeState`'s default two-hero party has no
 *  archer and no items, so nothing here ever hits `DP-ARCHER-STOP`, the one id `defaultAnswerFor`
 *  refuses to answer. */
function playRoundToEnd(state: BattleState) {
  let result = step(state);
  while (result.kind === 'awaiting') {
    result = step(result.state, defaultAnswerFor(result.at));
  }
  return result;
}

describe('policyHeroes (spec §10.11, ticket 18)', () => {
  it('names the rows the auto-policy answered, and none when the operator did', () => {
    const round0 = makeState();
    let byPolicy = step(round0);
    while (byPolicy.kind === 'awaiting') {
      byPolicy = step(byPolicy.state, { ...defaultAnswerFor(byPolicy.at), answerer: 'auto' });
    }
    const byHand = playRoundToEnd(round0);
    expect(frozenRoundFrom(round0, 1, byPolicy.state.log).policyHeroes.size).toBeGreaterThan(0);
    expect(frozenRoundFrom(round0, 1, byHand.state.log).policyHeroes.size).toBe(0);
  });
});

describe('answersForRound and frozenRoundFrom (spec §10.12, ticket 17)', () => {
  it('rebuilds an earlier round from the permanent log alone, matching what it produced live', () => {
    // The default gor is weak enough to die in round 1 under `defaultAnswerFor`'s own answers;
    // this test needs at least two rounds played, so give it enough health to survive the first.
    const base = makeState();
    const round0: BattleState = {
      ...base,
      creature: { ...base.creature, health: { unit: 'willpower', current: 999 } },
    };
    // `playRoundToEnd`'s own `while` loop already proves its return excludes `'awaiting'` — TS
    // narrows this for us, so `.state`/`.roundProgress` are reachable with no further check.
    const round1 = playRoundToEnd(round0);
    const round2 = playRoundToEnd(round1.state);

    const rebuilt = frozenRoundFrom(round0, 1, round2.state.log);

    expect(rebuilt.round).toBe(1);
    expect(rebuilt.progress).toEqual(round1.roundProgress);
    expect(rebuilt.heroes).toBe(round0.heroes);
    expect(answersForRound(round2.state.log, 1).length).toBeGreaterThan(0);
    expect(answersForRound(round2.state.log, 2).length).toBeGreaterThan(0);
  });

  it('rebuilds a round the table corrected a die in with that correction, off AppState`s own snapshots', async () => {
    const base = makeState();
    const round0: BattleState = {
      ...base,
      creature: { ...base.creature, health: { unit: 'willpower', current: 999 } },
    };
    const uncorrected = playRoundToEnd(round0).roundProgress;
    const natural = uncorrected.heroes.find((h) => h.hero === 'warrior')!.diceFaces[0]!;
    const corrected = natural === 6 ? 1 : 6;

    const appState = await createAppState({
      inMemoryStorage: true,
      workerClient: { run: () => 1, cancel() {}, subscribe: () => () => {} },
      createDefaultState: () => round0,
    });
    try {
      appState.setMode('play');
      let result = appState.step();
      // The first die of the round is the warrior's (draw index 0); correct it mid-round, the way
      // the round sheet's die train does.
      appState.editBattleState((s) => ({
        ...s,
        roundDieOverrides: [{ value: corrected, replacedValue: natural }],
      }));
      while (result.kind === 'awaiting') {
        result = appState.step(defaultAnswerFor(result.at));
      }
      expect(appState.battleState.round).toBe(1);

      const rebuilt = frozenRoundFrom(appState.snapshots[0]!, 1, appState.battleState.log);
      expect(rebuilt.progress).toEqual(result.roundProgress);
      expect(rebuilt.progress.heroes.find((h) => h.hero === 'warrior')!.diceFaces[0]).toBe(
        corrected,
      );
      // The correction is a record of round 1 only: `snapshots[0]` doubles as the round-0
      // document, and neither an odds run nor a rewind may start from the table's dice.
      expect(appState.configState.roundDieOverrides).toEqual([]);
      appState.stepBack();
      expect(appState.battleState.roundDieOverrides).toEqual([]);
    } finally {
      appState.destroy();
    }
  });

  it('throws when the log does not carry enough answers to finish the round', () => {
    expect(() => frozenRoundFrom(makeState(), 1, [])).toThrow();
  });
});

describe('completedRoundNumbers (spec §10.12, ticket 17)', () => {
  it('is empty before any round has committed', () => {
    expect(completedRoundNumbers(makeState(), false)).toEqual([]);
  });

  it('excludes a round still awaiting Apply, descending otherwise', () => {
    const state = { ...makeState(), round: 3 };
    expect(completedRoundNumbers(state, true)).toEqual([2, 1]);
    expect(completedRoundNumbers(state, false)).toEqual([3, 2, 1]);
  });

  it('includes the final round once the battle has an outcome, even while "awaiting apply"', () => {
    const state = { ...makeState(), round: 3, outcome: 'creature-defeated' as const };
    expect(completedRoundNumbers(state, true)).toEqual([3, 2, 1]);
  });
});
