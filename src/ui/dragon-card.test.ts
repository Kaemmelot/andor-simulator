import { describe, expect, it } from 'vitest';
import { DRAGON_CARDS, type CardId, type DecisionPoint, step } from '../engine';
import { SCHEMA_VERSION } from '../config';
import type { Answer, BattleState } from '../engine';
import {
  bumpAmount,
  cardSignature,
  draftAnswer,
  draftIssue,
  initialDraft,
  pickItem,
  raiseShield,
  resizeStack,
  selectOption,
  stackRows,
  toggleTarget,
  type CardPoint,
} from './dragon-card';
import { defaultAnswerFor, frozenRoundFrom, isBlocking, withDrawnCard } from './round-sheet';

const ALL: CardId[] = DRAGON_CARDS.map((card) => card.id);

function startFor(card: CardId, strengths: [number, number] = [5, 5]): BattleState {
  // A hero win against a dragon of strength 0: the card's win section.
  const heroes = (['warrior', 'archer'] as const).map((kind, i) => ({
    kind,
    participating: true,
    currentWillpower: 10,
    strength: 60 + (strengths[i] ?? 5),
    wpModifier: 0,
    strModifier: 0,
    hours: 7,
    overtime: 3,
    retreatThreshold: 0,
    items: {
      helm: false,
      runeStones: false,
      brewPortions: 0 as const,
      shieldUses: 2 as const,
      herbs: [],
    },
    locks: { brew: false, shield: false },
  }));
  return {
    schemaVersion: SCHEMA_VERSION,
    seed: 1,
    prngState: 1,
    round: 0,
    outcome: null,
    dieTrainWaits: false,
    heroes,
    allies: { thorald: false, dwarves: false },
    creature: {
      presetKind: 'dragon',
      name: null,
      note: '',
      strength: 0,
      health: { unit: 'lives' },
      dice: { die: 'black', counts: [3, 3, 3] },
      wpModifier: 0,
      strModifier: 0,
      dragonCards: [card],
      dragonCardsPinned: true,
      cardWillpowerGain: 4,
    },
    setup: { difficulty: 'normal', playerCountOverride: null },
    policy: { itemsPolicy: 'auto', shieldThreshold: 5, brewThreshold: 3, strengthThreshold: 1 },
    log: [],
    roundAnswers: [],
    roundDieOverrides: [],
  };
}

const human = { answerer: 'human' as const, rationale: { kind: 'human' as const } };

function pointFor(card: CardId, strengths: [number, number] = [5, 5]): CardPoint {
  let result = step(startFor(card, strengths));
  for (let guard = 0; guard < 50 && result.kind === 'awaiting'; guard += 1) {
    const at: DecisionPoint = result.at;
    if (at.id === 'DP-CARD') return at;
    const value = at.id === 'DP-RETREAT' ? 'stay' : at.id === 'DP-ARCHER-STOP' ? 'stop' : 'decline';
    result = step(result.state, { id: at.id, value, ...human } as never);
  }
  throw new Error('no card reached');
}

describe('the card row draft (spec §9.4)', () => {
  it('counts an amount split with the engine’s own check, and refuses a short allocation', () => {
    const point = pointFor('card1'); // win: the group loses 2 strength
    let draft = initialDraft(point);
    expect(draftIssue(point, draft)).toMatch(/0 of 2/);
    draft = bumpAmount(draft, 'warrior', 1);
    expect(draftIssue(point, draft)).toMatch(/1 of 2/);
    draft = bumpAmount(draft, 'archer', 1);
    expect(draftIssue(point, draft)).toBeNull();
    expect(draftAnswer(point, draft)).toEqual({
      kind: 'effect',
      option: undefined,
      allocation: [
        { hero: 'warrior', amount: 1 },
        { hero: 'archer', amount: 1 },
      ],
    });
    expect(bumpAmount(draft, 'wizard', -1)).toBe(draft); // nothing to take back
  });

  it('a raised shield answers on its own, and lifting it returns to the effect', () => {
    const point = pointFor('card1');
    const shielded = raiseShield(initialDraft(point), 'archer');
    expect(draftIssue(point, shielded)).toBeNull();
    expect(draftAnswer(point, shielded)).toEqual({ kind: 'shield', hero: 'archer' });
    expect(draftAnswer(point, raiseShield(shielded, null)).kind).toBe('effect');
  });

  it('picks one target for a single-hero effect and swaps it on a second tap', () => {
    const point = pointFor('card5'); // win: one hero loses 3 willpower, or the group loses 5
    let draft = toggleTarget(initialDraft(point), 'warrior', 1);
    expect(draftIssue(point, draft)).toBeNull();
    draft = toggleTarget(draft, 'archer', 1);
    expect(draft.allocation).toEqual([{ hero: 'archer' }]);
    expect(toggleTarget(draft, 'archer', 1).allocation).toEqual([]);
  });

  it('switching branch drops the allocation that belonged to the other', () => {
    const point = pointFor('card5');
    const draft = selectOption(point, toggleTarget(initialDraft(point), 'warrior', 1), 1);
    expect(draft.option).toBe(1);
    expect(draft.allocation).toEqual([]);
  });

  it('lets card 4’s swap be declined or made, and nothing else', () => {
    const point = pointFor('card4'); // win: nothing
    expect(draftIssue(point, initialDraft(point))).toBeNull();
    expect(
      draftIssue(point, pickItem(initialDraft(point), { hero: 'warrior', item: 'shield' })),
    ).not.toBeNull();
  });
});

describe('the card on the round sheet (spec §9.2, §10.12)', () => {
  it('blocks the sheet even when the section has nothing to choose', () => {
    const point = pointFor('card4');
    expect(isBlocking(point)).toBe(true);
    expect(() => defaultAnswerFor(point)).toThrow(/always blocks/);
  });

  it('reads the resolved card back from the log for the held sheet and the past rounds', () => {
    const start = startFor('card4');
    const at = pointFor('card4');
    const result = step(
      { ...start, roundAnswers: answersUpTo(start) },
      { id: 'DP-CARD', value: { kind: 'effect', allocation: [] }, ...human },
    );
    if (result.kind === 'awaiting') throw new Error('the card did not close the round');
    const frozen = frozenRoundFrom(start, 1, result.state.log);
    expect(frozen.card?.point.card).toBe(at.card);
    expect(frozen.card?.answer).toEqual({ kind: 'effect', allocation: [] });
  });
});

/** The uneventful answers that walk a round up to its card. */
function answersUpTo(start: BattleState) {
  const answers: Answer[] = [];
  let state = start;
  for (let guard = 0; guard < 50; guard += 1) {
    const result = step(state);
    if (result.kind !== 'awaiting' || result.at.id === 'DP-CARD') break;
    const at = result.at;
    const value = at.id === 'DP-RETREAT' ? 'stay' : at.id === 'DP-ARCHER-STOP' ? 'stop' : 'decline';
    const answer = { id: at.id, value, ...human } as never;
    answers.push(answer);
    state = { ...state, roundAnswers: [...state.roundAnswers, answer] };
  }
  return answers;
}

describe('identifying a card without its number (spec §9.9)', () => {
  it('gives every card its own emoji-and-number signature', () => {
    const signatures = ALL.map((id) => cardSignature(id, 4));
    expect(new Set(signatures).size).toBe(ALL.length);
    for (const signature of signatures) expect(signature).not.toMatch(/card/i);
  });
});

describe('the stack editor', () => {
  it('lists the stack top first, then the cards it no longer holds', () => {
    expect(stackRows(['card3', 'card1'], ALL)).toEqual([
      { id: 'card3', present: true },
      { id: 'card1', present: true },
      { id: 'card2', present: false },
      { id: 'card4', present: false },
      { id: 'card5', present: false },
    ]);
  });

  it('resizes by keeping the top N, or topping up from the missing cards', () => {
    expect(resizeStack(['card3', 'card1', 'card5'], ALL, 2)).toEqual(['card3', 'card1']);
    expect(resizeStack(['card3'], ALL, 3)).toEqual(['card3', 'card1', 'card2']);
  });

  it('trades a drawn card into the top place without losing any', () => {
    expect(withDrawnCard(['card1', 'card2', 'card3'], 'card3')).toEqual([
      'card3',
      'card2',
      'card1',
    ]);
    expect(withDrawnCard(['card1', 'card2'], 'card1')).toEqual(['card1', 'card2']);
    expect(withDrawnCard(['card1', 'card2'], 'card5')).toEqual(['card1', 'card2']);
  });
});
