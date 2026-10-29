/**
 * Pure logic behind the dragon-card row and the stack editor (spec §9.4, §9.9, §13.5). A card has
 * no name and no number the user may see: it is identified by *all of its effects combined*, in our
 * own mechanical wording, with an emoji per effect kind. Nothing from the printed cards appears
 * here — only what each effect does to the group.
 */

import {
  type CardAllocation,
  type CardAnswer,
  type CardId,
  type DecisionPoint,
  type Effect,
  type HeroKind,
  checkCardAnswer,
  sectionOf,
} from '../engine';
import { m } from '../i18n';

export type CardPoint = Extract<DecisionPoint, { id: 'DP-CARD' }>;
export type CardOutcome = CardPoint['outcome'];

/** The dragon's one glyph (spec §9.9: emoji only, no other artwork). */
export const DRAGON_EMOJI = '🐉';

export const CARD_OUTCOMES: readonly CardOutcome[] = ['win', 'draw', 'lose'];

/** One emoji per effect kind — the same glyph in both locales, so it lives in code (see `emoji.ts`). */
export const EFFECT_EMOJI: Record<Effect['kind'], string> = {
  loseStrength: '💪',
  loseWillpower: '💔',
  gainWillpower: '💚',
  raiseWillpower: '⬆️',
  refillBrew: '🧪',
  loseItem: '🎒',
  exchangeItemForStrength: '🔄',
  nothing: '➖',
};

export function outcomeLabel(outcome: CardOutcome): string {
  return { win: m.card_section_win, draw: m.card_section_draw, lose: m.card_section_lose }[
    outcome
  ]();
}

/** An effect in our own wording; card 1's gain is already filled in by `sectionOf`. */
export function effectText(effect: Effect): string {
  switch (effect.kind) {
    case 'loseStrength':
      return effect.scope === 'group'
        ? m.card_effect_lose_strength_group({ amount: effect.amount })
        : m.card_effect_lose_strength_hero({ amount: effect.amount });
    case 'loseWillpower':
      return effect.scope === 'group'
        ? m.card_effect_lose_willpower_group({ amount: effect.amount })
        : m.card_effect_lose_willpower_hero({ amount: effect.amount });
    case 'gainWillpower':
      return m.card_effect_gain_willpower({ amount: effect.amount });
    case 'raiseWillpower':
      return m.card_effect_raise_willpower({ to: effect.to });
    case 'refillBrew':
      return m.card_effect_refill_brew({ upTo: effect.upTo });
    case 'loseItem':
      return m.card_effect_lose_item();
    case 'exchangeItemForStrength':
      return m.card_effect_exchange({ amount: effect.amount });
    case 'nothing':
      return m.card_effect_nothing();
  }
}

function effectNumber(effect: Effect): string {
  switch (effect.kind) {
    case 'raiseWillpower':
      return String(effect.to);
    case 'refillBrew':
      return String(effect.upTo);
    case 'loseItem':
    case 'nothing':
      return '';
    default:
      return String(effect.amount);
  }
}

/** A section as the editor and the row print it: the emoji and wording of each branch. */
export function sectionLines(
  cardId: CardId,
  outcome: CardOutcome,
  cardWillpowerGain: number,
): { emoji: string; text: string }[] {
  return sectionOf(cardId, outcome, cardWillpowerGain).effects.map((effect) => ({
    emoji: EFFECT_EMOJI[effect.kind],
    text: effectText(effect),
  }));
}

/** A card's three sections as a short emoji-and-number line, e.g. `💪2 · 💚4 · 💚4` — the compact
 *  identity a picker option or a row label can carry (a card has no name to show). */
export function cardSignature(cardId: CardId, cardWillpowerGain: number): string {
  return CARD_OUTCOMES.map((outcome) =>
    sectionOf(cardId, outcome, cardWillpowerGain)
      .effects.map((effect) => `${EFFECT_EMOJI[effect.kind]}${effectNumber(effect)}`)
      .join('/'),
  ).join(' · ');
}

// ---------------------------------------------------------------------------
// The answer being built on the sheet
// ---------------------------------------------------------------------------

export interface CardDraft {
  option: 0 | 1;
  allocation: CardAllocation[];
  shield: HeroKind | null;
}

/** A fresh draft: the forced branch where there is one, nothing allocated, no shield raised. */
export function initialDraft(point: CardPoint): CardDraft {
  return { option: point.forcedOption ?? 0, allocation: [], shield: null };
}

export function draftAnswer(point: CardPoint, draft: CardDraft): CardAnswer {
  if (draft.shield !== null) return { kind: 'shield', hero: draft.shield };
  return {
    kind: 'effect',
    option: point.effects.length > 1 ? draft.option : undefined,
    allocation: draft.allocation,
  };
}

/** `null` when the draft is a legal answer — the engine's own check, so the sheet and the engine
 *  can never disagree about "2 of 2 allocated". */
export function draftIssue(point: CardPoint, draft: CardDraft): string | null {
  return checkCardAnswer(point, draftAnswer(point, draft));
}

export function selectOption(point: CardPoint, draft: CardDraft, option: 0 | 1): CardDraft {
  if (point.forcedOption !== null && option !== point.forcedOption) return draft;
  return { ...draft, option, allocation: option === draft.option ? draft.allocation : [] };
}

/** Moves one point of a freely splittable amount to or from `hero`. */
export function bumpAmount(draft: CardDraft, hero: HeroKind, delta: 1 | -1): CardDraft {
  const current = draft.allocation.find((entry) => entry.hero === hero)?.amount ?? 0;
  const amount = current + delta;
  const rest = draft.allocation.filter((entry) => entry.hero !== hero);
  if (amount < 0) return draft;
  return { ...draft, allocation: amount === 0 ? rest : [...rest, { hero, amount }] };
}

/** Picks `hero` as the one target, or adds/removes him from a multi-pick (`limit` > 1). */
export function toggleTarget(draft: CardDraft, hero: HeroKind, limit: number): CardDraft {
  const has = draft.allocation.some((entry) => entry.hero === hero);
  if (has) return { ...draft, allocation: draft.allocation.filter((entry) => entry.hero !== hero) };
  const kept = limit === 1 ? [] : draft.allocation.slice(0, limit - 1);
  return { ...draft, allocation: [...kept, { hero }] };
}

/** Chooses the (hero, item) pair an item branch gives up; `null` declines card 4's swap. */
export function pickItem(draft: CardDraft, pair: CardAllocation | null): CardDraft {
  return { ...draft, allocation: pair === null ? [] : [pair] };
}

export function raiseShield(draft: CardDraft, hero: HeroKind | null): CardDraft {
  return { ...draft, shield: hero };
}

// ---------------------------------------------------------------------------
// The stack editor's rows
// ---------------------------------------------------------------------------

export interface StackRow {
  id: CardId;
  present: boolean;
}

/** The editor's rows: the stack in order (top first), then every card it no longer holds. */
export function stackRows(stack: readonly CardId[], allCards: readonly CardId[]): StackRow[] {
  return [
    ...stack.map((id) => ({ id, present: true })),
    ...allCards.filter((id) => !stack.includes(id)).map((id) => ({ id, present: false })),
  ];
}

/** "Lives remaining: N" without the editor (spec §13.5): keep the top N, or top the stack up from
 *  the cards it lacks. Never pins — the order is still the app's guess, dealt fresh per fight. */
export function resizeStack(
  stack: readonly CardId[],
  allCards: readonly CardId[],
  lives: number,
): CardId[] {
  return [...stack, ...allCards.filter((id) => !stack.includes(id))].slice(0, lives);
}
