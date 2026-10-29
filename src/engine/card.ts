// Dragon-card resolution — see spec §9.3–§9.5. Pure and mutation-free until `applyCardAnswer`:
// which answers are legal, what a section costs, and what applying one does. `battle` asks the
// question and applies the answer; `policy` plans one; the round sheet counts allocations with the
// same `checkCardAnswer` the engine rejects them with (spec §9.4). Nothing here knows a card by
// number — an effect is data (spec §9.1).

import { type CardId, DRAGON_CARDS, type Effect, HERO_BOARDS, type HeroKind } from './domain';
import type { HeroState } from './battle';

export type ItemKind = 'helm' | 'runeStones' | 'brew' | 'shield' | 'herb';
export type CardOutcome = 'win' | 'draw' | 'lose';

/** One entry of an allocation (spec §9.4): an amount split, a target, a brew, or an item. */
export interface CardAllocation {
  hero: HeroKind;
  amount?: number;
  item?: ItemKind;
  /** Which of his herb tokens, when `item` is `'herb'` (the +3 and the +4 are worth different things). */
  tokenIndex?: number;
}

export type CardAnswer =
  | { kind: 'shield'; hero: HeroKind }
  | { kind: 'effect'; option?: 0 | 1; allocation?: CardAllocation[] };

/** The part of a `DP-CARD` the checks below need; the point itself adds the card and its progress. */
export interface CardSituation {
  /** One effect, or two branches; card 1's gain already carries `creature.cardWillpowerGain`. */
  effects: Effect[];
  blockable: boolean;
  /** The heroes who took part, as the card finds them — items and strength as of right now. */
  participants: HeroState[];
}

export const WILLPOWER_CAP = 20;
export const STRENGTH_CAP = 14;
export const STRENGTH_FLOOR = 1;
/** A knocked-out hero is restored to this (GAME_RULES.md §4). */
export const KNOCK_OUT_RESTORE = 3;

/** The section a round's outcome selects, with card 1's gain filled in (spec §9.1). */
export function sectionOf(
  cardId: CardId,
  outcome: CardOutcome,
  cardWillpowerGain: number,
): { effects: Effect[]; blockable: boolean } {
  const card = DRAGON_CARDS.find((candidate) => candidate.id === cardId);
  if (card === undefined) throw new Error(`battle: unknown dragon card "${cardId}"`);
  const section = card[outcome];
  return {
    blockable: section.blockable,
    effects: section.effects.map((effect) =>
      effect.kind === 'gainWillpower' ? { ...effect, amount: cardWillpowerGain } : effect,
    ),
  };
}

/** Takes `loss` off this hero the way a battle round does — the buffer absorbs first, then the pool. */
export function applyLoss(hero: HeroState, loss: number): void {
  const bufferAbsorbs = Math.min(Math.max(0, hero.wpModifier), loss);
  hero.wpModifier -= bufferAbsorbs;
  hero.currentWillpower = Math.max(0, hero.currentWillpower - (loss - bufferAbsorbs));
}

// ---------------------------------------------------------------------------
// Items a hero can give up (spec §9.7)
// ---------------------------------------------------------------------------

export interface HeldItem {
  hero: HeroKind;
  item: ItemKind;
  /** Only for a herb token. */
  tokenIndex?: number;
}

/** Every item a hero holds in a non-absent state; partially spent and inert ones count. */
export function heldItems(participants: readonly HeroState[]): HeldItem[] {
  const held: HeldItem[] = [];
  for (const hero of participants) {
    hero.items.herbs.forEach((_, tokenIndex) =>
      held.push({ hero: hero.kind, item: 'herb', tokenIndex }),
    );
    if (hero.items.brewPortions > 0) held.push({ hero: hero.kind, item: 'brew' });
    if (hero.items.helm) held.push({ hero: hero.kind, item: 'helm' });
    if (hero.items.runeStones) held.push({ hero: hero.kind, item: 'runeStones' });
    if (hero.items.shieldUses > 0) held.push({ hero: hero.kind, item: 'shield' });
  }
  return held;
}

function holds(hero: HeroState, allocation: CardAllocation): boolean {
  switch (allocation.item) {
    case 'herb':
      return hero.items.herbs[allocation.tokenIndex ?? 0] !== undefined;
    case 'brew':
      return hero.items.brewPortions > 0;
    case 'helm':
      return hero.items.helm;
    case 'runeStones':
      return hero.items.runeStones;
    case 'shield':
      return hero.items.shieldUses > 0;
    default:
      return false;
  }
}

function removeItem(hero: HeroState, allocation: CardAllocation): void {
  switch (allocation.item) {
    case 'herb':
      hero.items.herbs.splice(allocation.tokenIndex ?? 0, 1);
      break;
    case 'brew':
      hero.items.brewPortions = 0;
      break;
    case 'helm':
      hero.items.helm = false;
      break;
    case 'runeStones':
      hero.items.runeStones = false;
      break;
    case 'shield':
      hero.items.shieldUses = 0;
      break;
  }
}

// ---------------------------------------------------------------------------
// What an effect can absorb (spec §9.5)
// ---------------------------------------------------------------------------

type Pool = 'strength' | 'willpowerLoss' | 'willpowerGain';

function poolOf(effect: Effect): Pool | null {
  switch (effect.kind) {
    case 'loseStrength':
      return 'strength';
    case 'loseWillpower':
      return 'willpowerLoss';
    case 'gainWillpower':
      return 'willpowerGain';
    default:
      return null;
  }
}

/** How much of `effect` this hero can take: strength floors at 1, willpower at 0, a gain at 20. */
export function capacityOf(effect: Effect, hero: HeroState): number {
  switch (poolOf(effect)) {
    case 'strength':
      return Math.max(0, hero.strength - STRENGTH_FLOOR);
    case 'willpowerLoss':
      return hero.currentWillpower + Math.max(0, hero.wpModifier);
    case 'willpowerGain':
      return Math.max(0, WILLPOWER_CAP - hero.currentWillpower);
    default:
      return 0;
  }
}

function isAmountSplit(effect: Effect): boolean {
  return 'scope' in effect && effect.scope === 'group';
}

/** The sum an amount-split allocation must reach: the whole effect, or all the group can absorb. */
export function requiredTotal(effect: Effect, participants: readonly HeroState[]): number {
  if (!('amount' in effect)) return 0;
  const absorbable = participants.reduce((sum, hero) => sum + capacityOf(effect, hero), 0);
  return Math.min(effect.amount, absorbable);
}

/** Heroes a `raiseWillpower` actually lifts: those below the value. */
function raisable(effect: Effect, participants: readonly HeroState[]): HeroState[] {
  return effect.kind === 'raiseWillpower'
    ? participants.filter((hero) => hero.currentWillpower < effect.to)
    : [];
}

function refillable(participants: readonly HeroState[]): HeroState[] {
  return participants.filter((hero) => hero.items.brewPortions === 1);
}

/**
 * Whether a branch can be carried out **in full** (spec §9.5). Willpower is always available: a
 * loss that reaches 0 is a knock-out rather than a shortfall, so only strength (floor 1) and
 * items (none held) can run out — which is why the rule bites on exactly card 2's draw/lose.
 */
export function branchAvailable(effect: Effect, participants: readonly HeroState[]): boolean {
  switch (effect.kind) {
    case 'loseStrength':
      return effect.scope === 'group'
        ? requiredTotal(effect, participants) >= effect.amount
        : participants.some((hero) => capacityOf(effect, hero) >= effect.amount);
    case 'loseItem':
      return heldItems(participants).length > 0;
    default:
      return participants.length > 0;
  }
}

/** The branch a two-branch section forces, or `null` when it is free (spec §9.5). */
export function forcedOption(
  effects: readonly Effect[],
  participants: readonly HeroState[],
): 0 | 1 | null {
  const [first, second] = effects;
  if (first === undefined || second === undefined) return null;
  const a = branchAvailable(first, participants);
  const b = branchAvailable(second, participants);
  if (a === b) return null;
  return a ? 0 : 1;
}

// ---------------------------------------------------------------------------
// Checking an answer — the engine's gate and the sheet's "2 of 2 allocated"
// ---------------------------------------------------------------------------

/** What the sheet prints as "n of m allocated": the engine's own arithmetic for one effect. */
export interface AllocationProgress {
  /** Allocated so far (an amount sum, or an entry count for targets and brews). */
  have: number;
  /** What a complete allocation reaches; `null` where any number of entries up to `max` is fine. */
  need: number | null;
  max: number;
}

export function allocationProgress(
  effect: Effect,
  participants: readonly HeroState[],
  allocation: readonly CardAllocation[],
): AllocationProgress {
  if (isAmountSplit(effect)) {
    const total = requiredTotal(effect, participants);
    return {
      have: allocation.reduce((sum, entry) => sum + (entry.amount ?? 0), 0),
      need: total,
      max: total,
    };
  }
  const count = allocation.length;
  switch (effect.kind) {
    case 'raiseWillpower': {
      const need = raisable(effect, participants).length > 0 ? 1 : 0;
      return { have: count, need, max: need };
    }
    case 'refillBrew': {
      const need = Math.min(effect.upTo, refillable(participants).length);
      return { have: count, need, max: need };
    }
    case 'loseItem': {
      const need = heldItems(participants).length > 0 ? 1 : 0;
      return { have: count, need, max: need };
    }
    case 'exchangeItemForStrength':
      return { have: count, need: null, max: heldItems(participants).length > 0 ? 1 : 0 };
    case 'nothing':
      return { have: count, need: 0, max: 0 };
    default:
      return { have: count, need: 1, max: 1 }; // a single hero takes the loss
  }
}

function heroIn(participants: readonly HeroState[], kind: HeroKind): HeroState | undefined {
  return participants.find((hero) => hero.kind === kind);
}

function checkAllocation(
  effect: Effect,
  participants: readonly HeroState[],
  allocation: readonly CardAllocation[],
): string | null {
  const seen = new Set<HeroKind>();
  const itemEffect = effect.kind === 'loseItem' || effect.kind === 'exchangeItemForStrength';
  for (const entry of allocation) {
    const hero = heroIn(participants, entry.hero);
    if (hero === undefined) return `${entry.hero} took no part in the round`;
    if (!itemEffect) {
      if (seen.has(entry.hero)) return `${entry.hero} appears twice`;
      seen.add(entry.hero);
    }
    if (isAmountSplit(effect)) {
      const amount = entry.amount;
      if (amount === undefined || !Number.isInteger(amount) || amount < 1) {
        return `${entry.hero} needs a whole amount`;
      }
      if (amount > capacityOf(effect, hero)) return `${entry.hero} cannot absorb ${amount}`;
    } else if (effect.kind === 'raiseWillpower') {
      if (!raisable(effect, participants).includes(hero))
        return `${entry.hero} is not below ${effect.to}`;
    } else if (effect.kind === 'refillBrew') {
      if (hero.items.brewPortions !== 1) return `${entry.hero} has no half-filled brew`;
    } else if (itemEffect && !holds(hero, entry)) {
      return `${entry.hero} holds no such item`;
    }
  }
  const { have, need, max } = allocationProgress(effect, participants, allocation);
  if (isAmountSplit(effect)) return have === need ? null : `allocated ${have} of ${need}`;
  if (need === null) return allocation.length <= max ? null : 'too many entries';
  return allocation.length === need && have <= max ? null : `allocated ${have} of ${need}`;
}

/** `null` when `answer` is a legal answer to this card situation, otherwise why not. */
export function checkCardAnswer(situation: CardSituation, answer: CardAnswer): string | null {
  const { effects, blockable, participants } = situation;
  if (answer.kind === 'shield') {
    if (!blockable) return 'this section cannot be blocked';
    const hero = heroIn(participants, answer.hero);
    if (hero === undefined) return `${answer.hero} took no part in the round`;
    return hero.items.shieldUses > 0 ? null : `${answer.hero} has no shield charge`;
  }
  const option = answer.option ?? 0;
  const effect = effects[option];
  if (effect === undefined) return `no branch ${option}`;
  if (answer.option !== undefined && effects.length === 1 && answer.option !== 0) {
    return 'this section has one branch';
  }
  const forced = forcedOption(effects, participants);
  if (forced !== null && option !== forced) return `branch ${forced} is forced`;
  return checkAllocation(effect, participants, answer.allocation ?? []);
}

// ---------------------------------------------------------------------------
// Applying an answer (spec §9.5)
// ---------------------------------------------------------------------------

/** What applying a card answer did, for the policy's reasoning and the item-loss statistic. */
export interface CardEffectResult {
  strengthLost: number;
  willpowerLost: number;
  /** Heroes whose willpower the effect took to 0, in hero order — the caller knocks them out. */
  zeroed: HeroKind[];
  /** An item left the battle permanently (card 2's item branch, card 4's exchange). */
  itemLost: boolean;
}

/** The single-hero effects take their amount from the effect itself, capped by what is there. */
function entryAmount(effect: Effect, hero: HeroState, entry: CardAllocation): number {
  if (isAmountSplit(effect)) return entry.amount ?? 0;
  return 'amount' in effect ? Math.min(effect.amount, capacityOf(effect, hero)) : 0;
}

/**
 * Applies the chosen branch to `heroes` (mutating them). A shield answer applies nothing — the
 * caller spends the charge. Assumes `checkCardAnswer` has passed.
 */
export function applyCardAnswer(
  effects: readonly Effect[],
  heroes: HeroState[],
  answer: CardAnswer,
): CardEffectResult {
  const result: CardEffectResult = {
    strengthLost: 0,
    willpowerLost: 0,
    zeroed: [],
    itemLost: false,
  };
  if (answer.kind === 'shield') return result;
  const effect = effects[answer.option ?? 0];
  if (effect === undefined) return result;

  for (const entry of answer.allocation ?? []) {
    const hero = heroes.find((candidate) => candidate.kind === entry.hero);
    if (hero === undefined) continue;
    const amount = entryAmount(effect, hero, entry);
    switch (effect.kind) {
      case 'loseStrength':
        hero.strength -= amount;
        result.strengthLost += amount;
        break;
      case 'loseWillpower': {
        const before = hero.currentWillpower;
        applyLoss(hero, amount);
        result.willpowerLost += amount;
        if (before > 0 && hero.currentWillpower === 0) result.zeroed.push(hero.kind);
        break;
      }
      case 'gainWillpower':
        hero.currentWillpower += amount;
        break;
      case 'raiseWillpower':
        hero.currentWillpower = effect.to;
        break;
      case 'refillBrew':
        hero.items.brewPortions = 2;
        break;
      case 'exchangeItemForStrength':
        removeItem(hero, entry);
        hero.strength = Math.min(STRENGTH_CAP, hero.strength + effect.amount);
        result.itemLost = true;
        break;
      case 'loseItem':
        removeItem(hero, entry);
        result.itemLost = true;
        break;
    }
  }
  return result;
}

/** The inert-helm test the item-loss ordering uses (spec §9.6): a helm this board cannot use. */
export function isInertItem(hero: HeroState, item: ItemKind): boolean {
  return item === 'helm' && !HERO_BOARDS[hero.kind].helmEffective;
}
