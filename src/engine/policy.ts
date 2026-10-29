// The auto-policy — see spec §7. A pure function `(decisionPoint, state) → answer + rationale`.
//
// **The engine does not import this module**, and nothing here is a rule of the game: every rule
// below is an assumption *of this application*, listed in `POLICY_ASSUMPTIONS` so §13.6's help copy
// can state them out loud. The policy draws no randomness at all (spec §7.8) — every tie breaks by
// hero order, and within one hero's hand by the lower die index.
//
// Everything the policy needs about the round in progress arrives on the decision point itself
// (`roundProgress`), because a mid-round `BattleState` carries only the round-start values plus the
// answers already given (spec §5.3). That is what lets this stay a two-argument pure function
// instead of a driver that accumulates observations on the side.

import {
  type Answer,
  type BattleState,
  type CreatureState,
  type DecisionPoint,
  type HeroState,
  type Rationale,
  type RoundProgress,
  type RoundProgressHero,
  type RunestoneValue,
  creatureDiceCount,
  wouldKnockOut,
} from './battle';
import {
  type CardAllocation,
  type CardAnswer,
  type HeldItem,
  WILLPOWER_CAP,
  applyCardAnswer,
  branchAvailable,
  capacityOf,
  heldItems,
  isInertItem,
} from './card';
import { HERO_BOARDS, type Die, type HeroKind, heroDiceTable } from './domain';
import { diceCountForWillpower, oppositeFace } from './dice';
import {
  BLACK_DIE_EXPECTED_VALUE,
  DIE_FACES,
  archerOptimalStopping,
  expectedValue,
  resolveValue,
} from './expectations';

/**
 * The fixed, non-tunable rules of §7.10, as stable codes rather than sentences — the UI turns each
 * into a translated line where the knob it qualifies is set (§13.4, §13.6). Recording them here is
 * how "an assumption, never a rule of the game" survives contact with the code.
 */
export const POLICY_ASSUMPTIONS = [
  'archer-optimal-stopping-table',
  'archer-does-not-know-about-the-wizard',
  'wizard-flip-threshold-spans-the-round',
  'runestone-always-the-black-die',
  'herb-smallest-sufficient-token',
  // Named out loud because the user owns hero order: heroes early in the hero order burn the
  // group's consumables first (spec §7.7). Accepted, not fixed.
  'greedy-allocation-in-hero-order',
  'overtime-always-taken-when-legal',
  'card-gains-go-to-the-lowest-willpower-non-wizard',
  'card-exchange-always-declined',
  'card-item-branch-prefers-strength',
  'hero-order-tie-breaks-throughout',
] as const;

export type PolicyAssumption = (typeof POLICY_ASSUMPTIONS)[number];

// ---------------------------------------------------------------------------
// Row shapes and the projection (spec §7.3, §7.6)
// ---------------------------------------------------------------------------

/** What a hero will actually roll: the die, how many, and whether identical dice may be added. */
export interface RollShape {
  die: Die;
  diceCount: number;
  helmActive: boolean;
  rollsOneAtATime: boolean;
}

const BLACK_DIE_SHAPE: RollShape = {
  die: 'black',
  diceCount: 1,
  helmActive: false,
  rollsOneAtATime: false,
};

export function shapeExpectedValue(shape: RollShape): number {
  return shape.rollsOneAtATime
    ? archerOptimalStopping(shape.diceCount).expectedValue
    : expectedValue(shape.die, shape.diceCount, shape.helmActive);
}

function ownRollShape(hero: RoundProgressHero): RollShape {
  const board = HERO_BOARDS[hero.hero];
  return {
    die: 'd6',
    diceCount: diceCountForWillpower(
      heroDiceTable(hero.hero),
      hero.currentWillpower + hero.wpModifier,
    ),
    helmActive: hero.helmActive,
    rollsOneAtATime: board.rollsOneAtATime,
  };
}

/**
 * The row this hero is projected to roll. For a rune-stone carrier that is the answer of §7.6's
 * comparison — computed, never assumed, so the day a hero board changes the assumption fails
 * loudly instead of silently.
 */
export function projectedRollShape(hero: RoundProgressHero): RollShape {
  const own = ownRollShape(hero);
  if (!hero.runeStones) return own;
  return BLACK_DIE_EXPECTED_VALUE > shapeExpectedValue(own) ? BLACK_DIE_SHAPE : own;
}

function heroProjectedDieValue(hero: RoundProgressHero): number {
  return hero.dieValue ?? shapeExpectedValue(projectedRollShape(hero));
}

/** The creature's `strength + strModifier + E[die value]`, exact (spec §7.3). */
export function creatureExpectedBattleValue(creature: CreatureState): number {
  const diceCount = creatureDiceCount(creature);
  // A creature always adds identical dice when that gives a higher value (GAME_RULES.md §9).
  return (
    creature.strength + creature.strModifier + expectedValue(creature.dice.die, diceCount, true)
  );
}

export interface Projection {
  groupValue: number;
  creatureValue: number;
  /** Positive = the group is projected to fall short by this much. */
  shortfall: number;
}

/**
 * §7.3's projection, exact on both sides: resolved die values for the heroes who have rolled,
 * expectations for the ones who have not, herb bonuses already spent, and the ally bonus.
 *
 * Exported because `play`'s projected-battle-value advisory shows the policy's *own* arithmetic
 * rather than a second calculation of it (§10.9).
 */
export function project(
  heroes: readonly RoundProgressHero[],
  allyBonus: number,
  creature: CreatureState,
): Projection {
  const groupValue =
    allyBonus +
    heroes.reduce(
      (sum, hero) => sum + hero.strength + hero.strModifier + heroProjectedDieValue(hero),
      0,
    );
  const creatureValue = creatureExpectedBattleValue(creature);
  // The target is `≥`, not `>`: an equal battle value is a draw and nobody loses willpower.
  return { groupValue, creatureValue, shortfall: creatureValue - groupValue };
}

/**
 * §7.3's one carve-out: a shortfall this large is a loss every unshielded participating hero
 * takes in full, and the shield may not be there to catch it. Evaluated the way `R6` applies a
 * loss — the willpower buffer first, then the persistent pool.
 */
function knocksSomeoneOut(heroes: readonly RoundProgressHero[], shortfall: number): boolean {
  return shortfall > 0 && heroes.some((hero) => wouldKnockOut(hero, shortfall));
}

function withHero(
  progress: RoundProgress,
  hero: HeroKind,
  patch: Partial<RoundProgressHero>,
): RoundProgressHero[] {
  return progress.heroes.map((entry) => (entry.hero === hero ? { ...entry, ...patch } : entry));
}

// ---------------------------------------------------------------------------
// The wizard's exact enumerations (spec §7.2)
// ---------------------------------------------------------------------------

const finalValueCache = new Map<string, number>();
const futureGainCache = new Map<string, number>();

function shapeKey(
  die: Die,
  kept: readonly number[],
  remaining: number,
  helmActive: boolean,
): string {
  // Resolving a hand is symmetric in the faces, so a sorted hand is the same subproblem.
  return `${die}|${helmActive}|${remaining}|${[...kept].sort((a, b) => a - b).join(',')}`;
}

/**
 * `E[the hero's final die value]` given the faces already kept and how many of his dice are still
 * to roll — helm sums included. An exact enumeration over at most five dice, memoised at module
 * level by row shape (the same bounded-by-shapes argument `expectations` makes, spec §5.10).
 */
export function expectedFinalDieValue(
  die: Die,
  kept: readonly number[],
  remaining: number,
  helmActive: boolean,
): number {
  if (remaining <= 0) return resolveValue(kept, helmActive);
  const key = shapeKey(die, kept, remaining, helmActive);
  const cached = finalValueCache.get(key);
  if (cached !== undefined) return cached;

  const faces = DIE_FACES[die];
  let total = 0;
  for (const face of faces) {
    total += expectedFinalDieValue(die, [...kept, face], remaining - 1, helmActive);
  }
  const value = total / faces.length;
  finalValueCache.set(key, value);
  return value;
}

export interface FlipGain {
  /** The gain on the hero's **final die value**, not on the die (spec §7.2.1). */
  gain: number;
  /** −1 when there is nothing to flip. Ties break by the lower die index. */
  dieIndex: number;
}

/** The best flip available on this hand right now, measured on the owner's final die value. */
export function bestFlipGain(
  die: Die,
  kept: readonly number[],
  remaining: number,
  helmActive: boolean,
): FlipGain {
  const base = expectedFinalDieValue(die, kept, remaining, helmActive);
  let best: FlipGain = { gain: 0, dieIndex: -1 };
  let found = false;
  for (let index = 0; index < kept.length; index += 1) {
    const face = kept[index];
    if (face === undefined) continue;
    const flipped = [...kept];
    flipped[index] = oppositeFace(die, face);
    const gain = expectedFinalDieValue(die, flipped, remaining, helmActive) - base;
    if (!found || gain > best.gain) {
      best = { gain, dieIndex: index };
      found = true;
    }
  }
  return best;
}

/**
 * The best expected gain still available **on this hero**, over every flip opportunity his row has
 * left. A declined flip costs nothing, so an opportunity worth less than nothing is worth zero —
 * which is why each future opportunity is floored at 0 rather than counted as a loss.
 */
export function futureFlipGain(
  die: Die,
  kept: readonly number[],
  remaining: number,
  helmActive: boolean,
): number {
  if (remaining <= 0) return 0;
  const key = shapeKey(die, kept, remaining, helmActive);
  const cached = futureGainCache.get(key);
  if (cached !== undefined) return cached;

  const faces = DIE_FACES[die];
  let total = 0;
  for (const face of faces) {
    const next = [...kept, face];
    const now = Math.max(0, bestFlipGain(die, next, remaining - 1, helmActive).gain);
    total += Math.max(now, futureFlipGain(die, next, remaining - 1, helmActive));
  }
  const value = total / faces.length;
  futureGainCache.set(key, value);
  return value;
}

const archerKeptDistributionCache = new Map<number, number[]>();

/** The distribution of the face an archer ends up keeping, under §7.1's optimal stopping. */
function archerKeptDistribution(diceCount: number): number[] {
  const cached = archerKeptDistributionCache.get(diceCount);
  if (cached !== undefined) return cached;

  const faces = DIE_FACES.d6;
  const probabilities = new Array<number>(faces.length).fill(0);
  if (diceCount <= 1) {
    probabilities.fill(1 / faces.length);
  } else {
    const { keepAt } = archerOptimalStopping(diceCount);
    const onward = archerKeptDistribution(diceCount - 1);
    faces.forEach((face, index) => {
      if (face >= keepAt) probabilities[index] = (probabilities[index] ?? 0) + 1 / faces.length;
      else {
        onward.forEach((probability, onwardIndex) => {
          probabilities[onwardIndex] =
            (probabilities[onwardIndex] ?? 0) + probability / faces.length;
        });
      }
    });
  }
  archerKeptDistributionCache.set(diceCount, probabilities);
  return probabilities;
}

/**
 * The best expected gain a hero who has not rolled at all offers the flip — §7.2's "each later
 * hero's whole roll". The archer keeps exactly one die and his row ends there, so his only
 * opportunity sits on that single kept face.
 */
export function wholeRollFlipGain(shape: RollShape): number {
  if (!shape.rollsOneAtATime) {
    return futureFlipGain(shape.die, [], shape.diceCount, shape.helmActive);
  }
  const faces = DIE_FACES.d6;
  const distribution = archerKeptDistribution(shape.diceCount);
  return faces.reduce(
    (sum, face, index) =>
      sum + (distribution[index] ?? 0) * Math.max(0, oppositeFace('d6', face) - face),
    0,
  );
}

// ---------------------------------------------------------------------------
// Item gating: locks beat `itemsPolicy`, including `always` (spec §4.4, §7.9)
// ---------------------------------------------------------------------------

function heroOf(state: BattleState, kind: HeroKind): HeroState {
  const hero = state.heroes.find((candidate) => candidate.kind === kind);
  if (hero === undefined) throw new Error(`policy: no hero of kind ${kind} in this battle`);
  return hero;
}

/** `itemsPolicy: 'never'` is *defined* as every lock set, so it reads as one more lock here. */
function locked(state: BattleState, itemLock: boolean): boolean {
  return itemLock || state.policy.itemsPolicy === 'never';
}

function answer<Id extends Answer['id']>(
  id: Id,
  value: Extract<Answer, { id: Id }>['value'],
  rationale: Rationale,
): Answer {
  return { id, value, answerer: 'auto', rationale } as unknown as Answer;
}

// ---------------------------------------------------------------------------
// The policy itself
// ---------------------------------------------------------------------------

/**
 * The default answer to one decision point, with the reasoning that produced it. Pure: the same
 * `(point, state)` always yields the same answer, and no PRNG is touched (spec §7.8).
 */
export function policy(point: DecisionPoint, state: BattleState): Answer {
  switch (point.id) {
    case 'DP-RETREAT':
      return retreat(point, state);
    case 'DP-OVERTIME':
      return overtime(point);
    case 'DP-RUNESTONE':
      return runestone(point);
    case 'DP-ARCHER-STOP':
      return archerStop(point);
    case 'DP-WIZARD-FLIP':
      return wizardFlip(point);
    case 'DP-BREW':
      return brew(point, state);
    case 'DP-HERB':
      return herb(point, state);
    case 'DP-SHIELD':
      return shield(point, state);
    case 'DP-CARD':
      return card(point, state);
  }
}

type Point<Id extends DecisionPoint['id']> = Extract<DecisionPoint, { id: Id }>;

/**
 * §7.5: the threshold **looks through the overtime cost it is about to pay**, so a hero at 3 with
 * `retreatThreshold: 2` leaves rather than paying 2 and entering the round at 1.
 */
function retreat(point: Point<'DP-RETREAT'>, state: BattleState): Answer {
  const threshold = heroOf(state, point.hero).retreatThreshold;
  const forced = !point.legalOptions.includes('stay');
  const afterCost = point.effectiveWillpower - point.overtimeCost;
  const rationale: Rationale = {
    kind: 'DP-RETREAT',
    effectiveWillpower: point.effectiveWillpower,
    overtimeCostLookedThrough: point.overtimeCost,
    threshold,
  };
  return answer('DP-RETREAT', forced || afterCost <= threshold ? 'leave' : 'stay', rationale);
}

/** §7.5: always taken when legal — `retreatThreshold` is the knob for declining, not this one. */
function overtime(point: Point<'DP-OVERTIME'>): Answer {
  return answer('DP-OVERTIME', point.legalOptions.includes('pay') ? 'pay' : 'withdraw', {
    kind: 'DP-OVERTIME',
    hoursLeft: point.hoursLeft,
    overtimeLeft: point.overtimeLeft,
    willpowerAfterCost: point.willpowerAfterCost,
  });
}

/**
 * §7.6: the comparison, not a constant. No row a hero can actually field reaches the black die's
 * 8.667, so this always comes out black — and a test asserts exactly that, which is what makes the
 * assumption visible the moment a hero board changes.
 */
function runestone(point: Point<'DP-RUNESTONE'>): Answer {
  const board = HERO_BOARDS[point.hero];
  const rowExpectedValue = shapeExpectedValue({
    die: 'd6',
    diceCount: point.diceCount,
    helmActive: point.helmActive,
    rollsOneAtATime: board.rollsOneAtATime,
  });
  const value: RunestoneValue =
    BLACK_DIE_EXPECTED_VALUE > rowExpectedValue ? 'black-die' : 'own-dice';
  return answer('DP-RUNESTONE', value, {
    kind: 'DP-RUNESTONE',
    blackDieExpectedValue: BLACK_DIE_EXPECTED_VALUE,
    rowExpectedValue,
  });
}

/**
 * §7.1: exact optimal stopping, not the naive "stop at the die's expected value" rule — the two
 * differ on a 4 with three or four dice still to come, which is where the archer's value lives.
 * The archer does not know about the wizard: a 1 is worth 6 to an unused flip, but the stop
 * decision precedes the flip and betting on a flip he is not promised is a gain that is not there.
 */
function archerStop(point: Point<'DP-ARCHER-STOP'>): Answer {
  // The table is indexed by dice still to roll, *the current one included*.
  const { keepAt } = archerOptimalStopping(point.diceRemaining + 1);
  return answer('DP-ARCHER-STOP', point.die >= keepAt ? 'stop' : 'continue', {
    kind: 'DP-ARCHER-STOP',
    die: point.die,
    diceRemaining: point.diceRemaining,
    stoppingValue: keepAt,
  });
}

/**
 * §7.2: the gain is measured on the owner's **final die value**, and the threshold spans every
 * remaining flip opportunity this round — the rest of this hero's dice first, then each later
 * hero's whole roll. Both halves are exact enumerations.
 *
 * `wizardFlipThreshold` is exported because the wizard-flip advisory shows the policy's own
 * threshold (spec §10.9).
 */
export function wizardFlipThreshold(point: Point<'DP-WIZARD-FLIP'>): {
  threshold: number;
  location: string;
} {
  let threshold = futureFlipGain(point.die, point.keptDice, point.diceRemaining, point.helmActive);
  let location: string = threshold > 0 ? point.ownerHero : 'none';

  const ownerIndex = point.roundProgress.heroes.findIndex((h) => h.hero === point.ownerHero);
  for (const later of point.roundProgress.heroes.slice(ownerIndex + 1)) {
    if (later.dieValue !== null) continue;
    const gain = wholeRollFlipGain(projectedRollShape(later));
    if (gain > threshold) {
      threshold = gain;
      location = later.hero;
    }
  }
  return { threshold, location };
}

function wizardFlip(point: Point<'DP-WIZARD-FLIP'>): Answer {
  const best = bestFlipGain(point.die, point.keptDice, point.diceRemaining, point.helmActive);
  const { threshold, location } = wizardFlipThreshold(point);

  const rationale: Rationale = {
    kind: 'DP-WIZARD-FLIP',
    gain: best.gain,
    bestGainStillExpected: threshold,
    bestGainLocation: location,
  };
  // A flip worth nothing is declined rather than spent: it would move no value and would put an
  // unexplainable line in the decision log.
  const flip = best.dieIndex >= 0 && best.gain > 0 && best.gain >= threshold;
  return answer(
    'DP-WIZARD-FLIP',
    flip ? { decision: 'flip', dieIndex: best.dieIndex } : { decision: 'decline' },
    rationale,
  );
}

/**
 * §7.4 and §7.3. `brewThreshold` prices the doubling against the alternative — the helm sum for an
 * effective helm carrier, the plain highest single die otherwise, which is exactly the value the
 * engine already resolved. The gap test then decides whether the round needs it at all.
 */
function brew(point: Point<'DP-BREW'>, state: BattleState): Answer {
  const hero = heroOf(state, point.hero);
  const gain = point.doubledValue - point.resolvedValue;
  const rationale: Rationale = {
    kind: 'DP-BREW',
    doubledValue: point.doubledValue,
    helmSumAlternative: point.resolvedValue,
    gain,
    brewThreshold: state.policy.brewThreshold,
  };
  const decline = (): Answer => answer('DP-BREW', 'decline', rationale);

  if (locked(state, hero.locks.brew)) return decline();
  // `always` is a "what if we burn everything" instrument, not a licence to spend for zero gain.
  if (state.policy.itemsPolicy === 'always') {
    return gain >= 1 ? answer('DP-BREW', 'drink', rationale) : decline();
  }
  if (gain < state.policy.brewThreshold) return decline();

  const declined = withHero(point.roundProgress, point.hero, { dieValue: point.resolvedValue });
  const { shortfall } = project(declined, point.roundProgress.allyBonus, state.creature);
  if (shortfall <= 0) return decline();

  if (gain >= shortfall) return answer('DP-BREW', 'drink', rationale);
  // The carve-out only reaches as far as drinking actually helps: not drinking must cause a
  // knock-out, and drinking must avert it. §7.3 rejects spending into a gap that stays unclosable
  // purely for the loss-reduction it buys, so a knock-out drinking can't prevent spends nothing.
  if (!knocksSomeoneOut(declined, shortfall)) return decline();
  if (knocksSomeoneOut(declined, shortfall - gain)) return decline();
  return answer('DP-BREW', 'drink', rationale);
}

/**
 * §7.4: no herb threshold — the bonus is fixed and lands on strength, so the only question is
 * *which* token, and the answer is the smallest one that closes the gap. Spend none if the gap
 * needs more than this hero can supply, except under §7.3's knock-out carve-out.
 */
function herb(point: Point<'DP-HERB'>, state: BattleState): Answer {
  const hero = heroOf(state, point.hero);
  const remainingTokens = point.availableTokens.length;
  const none = (): Answer =>
    answer(
      'DP-HERB',
      { decision: 'none' },
      {
        kind: 'DP-HERB',
        tokenBonus: null,
        shortfallClosed: 0,
        tokensRetained: remainingTokens,
      },
    );

  // A per-token lock, not a per-hero one: the tokens are worth different amounts and you save the
  // +4 while spending the +3 (spec §4.4).
  const candidates = point.availableTokens
    .filter((token) => !locked(state, hero.items.herbs[token.tokenIndex]?.locked ?? false))
    // Smallest first; equal bonuses break by token index, the hero-order tie-break's local form.
    .sort((a, b) => a.bonus - b.bonus || a.tokenIndex - b.tokenIndex);
  if (candidates.length === 0) return none();

  const spend = (token: { tokenIndex: number; bonus: 3 | 4 }, shortfall: number): Answer =>
    answer(
      'DP-HERB',
      { decision: 'use', tokenIndex: token.tokenIndex },
      {
        kind: 'DP-HERB',
        tokenBonus: token.bonus,
        shortfallClosed: Math.max(0, Math.min(token.bonus, shortfall)),
        tokensRetained: remainingTokens - 1,
      },
    );

  const first = candidates[0];
  if (first === undefined) return none();
  if (state.policy.itemsPolicy === 'always') return spend(first, 0);

  const { shortfall } = project(
    point.roundProgress.heroes,
    point.roundProgress.allyBonus,
    state.creature,
  );
  if (shortfall <= 0) return none();

  const closes = candidates.find((token) => token.bonus >= shortfall);
  if (closes !== undefined) return spend(closes, shortfall);

  // The carve-out: no token closes the gap, but the shortfall would knock a hero out and the
  // shield may not be there to catch it. Spend the smallest token that averts the knock-out.
  // §7.3 explicitly rejects spending into a gap that stays unclosable purely for the
  // loss-reduction it buys, so a shortfall no token can avert spends nothing.
  if (!knocksSomeoneOut(point.roundProgress.heroes, shortfall)) return none();
  const averts = candidates.find(
    (token) => !knocksSomeoneOut(point.roundProgress.heroes, shortfall - token.bonus),
  );
  return averts === undefined ? none() : spend(averts, shortfall);
}

/**
 * §7.4: raise on a knock-out, or on a loss of at least `shieldThreshold`. Reactive, so both tests
 * price the actual loss rather than an expected one; `wouldKnockOut` is already evaluated against
 * effective willpower, so the buffer counts before the knock-out test. Deliberately *not* added:
 * hoarding the second use, or lookahead about the creature being nearly dead.
 */
function shield(point: Point<'DP-SHIELD'>, state: BattleState): Answer {
  const hero = heroOf(state, point.hero);
  const rationale: Rationale = {
    kind: 'DP-SHIELD',
    lossPrevented: point.lossIfUnshielded,
    wasKnockOut: point.wouldKnockOut,
    shieldThreshold: state.policy.shieldThreshold,
  };
  if (locked(state, hero.locks.shield)) return answer('DP-SHIELD', 'no-shield', rationale);

  const raise =
    state.policy.itemsPolicy === 'always'
      ? point.lossIfUnshielded > 0
      : point.wouldKnockOut || point.lossIfUnshielded >= state.policy.shieldThreshold;
  return answer('DP-SHIELD', raise ? 'shield' : 'no-shield', rationale);
}

// ---------------------------------------------------------------------------
// The dragon's cards (spec §9.6)
// ---------------------------------------------------------------------------

type CardPoint = Point<'DP-CARD'>;
type CardEffect = CardPoint['effects'][number];

const ITEM_ORDER: Record<HeldItem['item'], number> = {
  herb: 0,
  brew: 1,
  helm: 2,
  runeStones: 3,
  shield: 4,
};

/** Hero order is array order; a hero's rank breaks every tie below (spec §7.8). */
function rankIn(participants: readonly HeroState[], kind: HeroKind): number {
  return participants.findIndex((hero) => hero.kind === kind);
}

/** Lowest willpower first, ties to hero order; wizards only when nobody else is eligible. */
function lowestWillpower(candidates: HeroState[], participants: HeroState[]): HeroState[] {
  const nonWizards = candidates.filter((hero) => !HERO_BOARDS[hero.kind].mayFlipOneDie);
  const pool = nonWizards.length > 0 ? nonWizards : candidates;
  return [...pool].sort(
    (a, b) =>
      a.currentWillpower - b.currentWillpower ||
      rankIn(participants, a.kind) - rankIn(participants, b.kind),
  );
}

/** The strongest hero on the strength track alone (allies count for nothing), ties to hero order. */
function strongest(
  heroes: readonly HeroState[],
  strength: Map<HeroKind, number>,
): HeroState | undefined {
  return heroes
    .filter((hero) => (strength.get(hero.kind) ?? 1) > 1)
    .sort((a, b) => (strength.get(b.kind) ?? 0) - (strength.get(a.kind) ?? 0))[0];
}

/** One point at a time from whoever is strongest: a lone strongest hero pays all, equals split. */
function strengthLosses(participants: HeroState[], amount: number): CardAllocation[] {
  const strength = new Map(participants.map((hero) => [hero.kind, hero.strength]));
  const paid = new Map<HeroKind, number>();
  for (let i = 0; i < amount; i += 1) {
    const hero = strongest(participants, strength);
    if (hero === undefined) break;
    strength.set(hero.kind, (strength.get(hero.kind) ?? 1) - 1);
    paid.set(hero.kind, (paid.get(hero.kind) ?? 0) + 1);
  }
  return [...paid].map(([hero, amount]) => ({ hero, amount }));
}

/** Avoid the knock-out first, then touch fewer heroes (spec §9.6). */
function willpowerLosses(
  participants: HeroState[],
  effects: CardPoint['effects'],
): { option: 0 | 1; allocation: CardAllocation[] } {
  const single = effects.findIndex((e) => e.kind === 'loseWillpower' && e.scope === 'hero');
  const group = effects.findIndex((e) => e.kind === 'loseWillpower' && e.scope === 'group');
  const singleEffect = effects[single];
  const groupEffect = effects[group];
  const lowest = [...participants].sort(
    (a, b) =>
      a.currentWillpower + a.wpModifier - (b.currentWillpower + b.wpModifier) ||
      rankIn(participants, a.kind) - rankIn(participants, b.kind),
  );
  const asSingle = (
    hero: HeroState | undefined,
  ): { option: 0 | 1; allocation: CardAllocation[] } => ({
    option: single as 0 | 1,
    allocation: hero === undefined ? [] : [{ hero: hero.kind }],
  });

  if (singleEffect === undefined || singleEffect.kind !== 'loseWillpower') {
    // Only a group branch: spread it from the highest downwards below.
  } else {
    const affordable = lowest.find((hero) => !wouldKnockOut(hero, singleEffect.amount));
    if (affordable !== undefined || groupEffect === undefined)
      return asSingle(affordable ?? lowest[0]);
  }
  if (groupEffect === undefined || groupEffect.kind !== 'loseWillpower') return asSingle(lowest[0]);

  const remaining = new Map(participants.map((hero) => [hero.kind, capacityOf(groupEffect, hero)]));
  const paid = new Map<HeroKind, number>();
  const start = new Map(remaining);
  for (let i = 0; i < groupEffect.amount; i += 1) {
    const highest = participants
      .filter((hero) => (remaining.get(hero.kind) ?? 0) > 0)
      .sort((a, b) => (remaining.get(b.kind) ?? 0) - (remaining.get(a.kind) ?? 0))[0];
    if (highest === undefined) break;
    remaining.set(highest.kind, (remaining.get(highest.kind) ?? 0) - 1);
    paid.set(highest.kind, (paid.get(highest.kind) ?? 0) + 1);
  }
  const knockedOut = participants.filter(
    (hero) => (paid.get(hero.kind) ?? 0) >= (start.get(hero.kind) ?? 1),
  ).length;
  if (knockedOut > 0) return asSingle(lowest[0]); // ties, and any unavoidable knock-out, go single
  return {
    option: group as 0 | 1,
    allocation: [...paid].map(([hero, amount]) => ({ hero, amount })),
  };
}

/** Which item card 2 takes when its item branch is forced: unlocked first, then inert, kind, uses. */
function itemToGive(participants: HeroState[], state: BattleState): HeldItem | undefined {
  const rank = (held: HeldItem): number[] => {
    const hero = participants.find((candidate) => candidate.kind === held.hero);
    if (hero === undefined) return [9];
    const flag =
      held.item === 'brew'
        ? hero.locks.brew
        : held.item === 'shield'
          ? hero.locks.shield
          : held.item === 'herb'
            ? (hero.items.herbs[held.tokenIndex ?? 0]?.locked ?? false)
            : false;
    const uses =
      held.item === 'brew'
        ? hero.items.brewPortions
        : held.item === 'shield'
          ? hero.items.shieldUses
          : 1;
    return [
      locked(state, flag) ? 1 : 0,
      isInertItem(hero, held.item) ? 0 : 1,
      ITEM_ORDER[held.item],
      uses,
      rankIn(participants, held.hero),
      held.tokenIndex ?? 0,
    ];
  };
  return heldItems(participants).sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let i = 0; i < ra.length; i += 1) {
      const d = (ra[i] ?? 0) - (rb[i] ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  })[0];
}

/** The effect branch `auto` takes, as an answer (spec §9.6). */
function planEffect(point: CardPoint, state: BattleState): CardAnswer {
  const { effects, participants } = point;
  if (effects.length === 2 && effects.every((effect) => effect.kind === 'loseWillpower')) {
    return { kind: 'effect', ...willpowerLosses(participants, effects) };
  }
  // Strength over an item (card 2's draw/lose) unless the group cannot pay it in full.
  const option: 0 | 1 =
    effects.length < 2 ? 0 : (point.forcedOption ?? (effects[0]?.kind === 'loseItem' ? 1 : 0));
  const effect = effects[option];
  const answer: CardAnswer = { kind: 'effect', option: effects.length < 2 ? undefined : option };
  if (effect === undefined) return answer;

  switch (effect.kind) {
    case 'loseStrength': {
      if (effect.scope === 'group')
        return { ...answer, allocation: strengthLosses(participants, effect.amount) };
      const strength = new Map(participants.map((hero) => [hero.kind, hero.strength]));
      const target = strongest(participants, strength) ?? participants[0];
      return { ...answer, allocation: target === undefined ? [] : [{ hero: target.kind }] };
    }
    case 'gainWillpower': {
      const allocation: CardAllocation[] = [];
      let remaining = effect.amount;
      const eligible = participants.filter((hero) => hero.currentWillpower < WILLPOWER_CAP);
      for (const hero of lowestWillpower(eligible, participants)) {
        if (remaining <= 0) break;
        const amount = Math.min(remaining, WILLPOWER_CAP - hero.currentWillpower);
        allocation.push({ hero: hero.kind, amount });
        remaining -= amount;
      }
      return { ...answer, allocation };
    }
    case 'raiseWillpower': {
      const below = participants.filter((hero) => hero.currentWillpower < effect.to);
      const target = lowestWillpower(below, participants)[0];
      return { ...answer, allocation: target === undefined ? [] : [{ hero: target.kind }] };
    }
    case 'refillBrew':
      return {
        ...answer,
        allocation: participants
          .filter((hero) => hero.items.brewPortions === 1)
          .slice(0, effect.upTo)
          .map((hero) => ({ hero: hero.kind })),
      };
    case 'loseItem': {
      const given = itemToGive(participants, state);
      return { ...answer, allocation: given === undefined ? [] : [given] };
    }
    default:
      // The trade (card 4) is always declined; the rest carry nothing to allocate.
      return { ...answer, allocation: [] };
  }
}

/**
 * §9.6: block when the planned effect would knock a hero out, costs the group `shieldThreshold`
 * willpower in total, or costs `strengthThreshold` strength — then the first hero in hero order
 * holding an unlocked charge pays it. Otherwise take the effect as planned.
 */
function card(point: CardPoint, state: BattleState): Answer {
  const plan = planEffect(point, state);
  const result = applyCardAnswer(point.effects, point.participants.map(cloneHeroForPlan), plan);
  const rationale: Rationale = {
    kind: 'DP-CARD',
    strengthCost: result.strengthLost,
    willpowerCost: result.willpowerLost,
    wouldKnockOut: result.zeroed.length > 0,
  };

  if (point.blockable) {
    const always = state.policy.itemsPolicy === 'always';
    const worthIt = always
      ? result.strengthLost + result.willpowerLost > 0 || result.itemLost
      : result.zeroed.length > 0 ||
        result.willpowerLost >= state.policy.shieldThreshold ||
        result.strengthLost >= state.policy.strengthThreshold;
    if (worthIt) {
      const raiser = point.participants.find(
        (hero) => point.shielders.includes(hero.kind) && !locked(state, hero.locks.shield),
      );
      if (raiser !== undefined)
        return answer('DP-CARD', { kind: 'shield', hero: raiser.kind }, rationale);
    }
  }
  return answer('DP-CARD', plan, rationale);
}

function cloneHeroForPlan(hero: HeroState): HeroState {
  return {
    ...hero,
    items: { ...hero.items, herbs: hero.items.herbs.map((token) => ({ ...token })) },
  };
}
