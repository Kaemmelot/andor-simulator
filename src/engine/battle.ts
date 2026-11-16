// The round loop and resumption mechanism — see spec §5. `battle` never imports `policy`: it
// only ever asks a decision point by yielding and applies whatever it is handed back.
//
// A creature with `health.unit === 'lives'` (the dragon) takes the `R9`/`R10` branch of the round
// loop instead of `R5b`–`R8` (spec §9): its card is the round's only consequence.

import {
  DEFAULT_BREW_THRESHOLD,
  DEFAULT_ITEMS_POLICY,
  DEFAULT_SHIELD_THRESHOLD,
  DEFAULT_STRENGTH_THRESHOLD,
  SAFETY_ROUND_LIMIT,
  SCHEMA_VERSION,
} from '../config';
import {
  type CardId,
  type CreaturePreset,
  DRAGON_CARDS,
  type Die,
  type DiceTable,
  type Effect,
  HERO_BOARDS,
  type HeroKind,
  heroDiceTable,
} from './domain';
import {
  type CardAnswer,
  type CardOutcome,
  type CardSituation,
  applyCardAnswer,
  applyLoss,
  checkCardAnswer,
  forcedOption,
  KNOCK_OUT_RESTORE,
  STRENGTH_FLOOR,
  sectionOf,
} from './card';
import { brewDoubledValue, diceCountForWillpower, oppositeFace, rollDie } from './dice';
import { resolveValue } from './expectations';
import { type PrngState, createPrngState, next } from './rng';

// ---------------------------------------------------------------------------
// The serialised battle state (spec §4.3)
// ---------------------------------------------------------------------------

export interface HerbToken {
  bonus: 3 | 4;
  locked: boolean;
}

export interface HeroItems {
  helm: boolean;
  runeStones: boolean;
  brewPortions: 0 | 1 | 2;
  shieldUses: 0 | 1 | 2;
  herbs: HerbToken[];
}

export interface HeroState {
  kind: HeroKind;
  participating: boolean;
  /** The persistent pool; effective willpower is `currentWillpower + wpModifier` (spec §5.6). */
  currentWillpower: number;
  strength: number;
  wpModifier: number;
  strModifier: number;
  hours: number;
  overtime: number;
  /** 0 = fight until knocked out. */
  retreatThreshold: number;
  items: HeroItems;
  locks: { brew: boolean; shield: boolean };
}

export type HealthState = { unit: 'willpower'; current: number } | { unit: 'lives' };

export interface CreatureState {
  presetKind: CreaturePreset | null;
  name: string | null;
  note: string;
  strength: number;
  health: HealthState;
  dice: DiceTable;
  wpModifier: number;
  strModifier: number;
  /** `[]` for a willpower creature; top of stack first. */
  dragonCards: CardId[];
  dragonCardsPinned: boolean;
  cardWillpowerGain: number;
}

export interface SetupInputs {
  difficulty: 'easy' | 'normal';
  playerCountOverride: number | null;
}

export interface PolicySettings {
  itemsPolicy: 'auto' | 'always' | 'never';
  shieldThreshold: number;
  brewThreshold: number;
  strengthThreshold: number;
}

export type BattleOutcome = 'creature-defeated' | 'heroes-defeated' | 'withdrawal' | 'aborted';

export interface BattleState {
  schemaVersion: string;
  /** uint32, displayed base 36. */
  seed: number;
  prngState: PrngState;
  /** 0 = configured, never stepped. `step()` on a round-0 state runs round 1. */
  round: number;
  outcome: BattleOutcome | null;
  /** `play` only; see spec §17.4. */
  dieTrainWaits: boolean;
  /** Array order = rolling order; `kind` is identity. */
  heroes: HeroState[];
  allies: { thorald: boolean; dwarves: boolean };
  creature: CreatureState;
  /** Persisted; the engine never reads it. */
  setup: SetupInputs;
  policy: PolicySettings;
  /**
   * The decision log (spec §5.8). Kept on the state itself, not on `StepResult`, so a saved
   * battle is self-sufficient and `reseed` can hand back a genuinely fresh fight (log included).
   */
  log: LogEntry[];
  /**
   * The answers already given in the round currently in progress (`round + 1`), in order; `[]`
   * between rounds. This is how `step(state, answer)` stays a pure two-argument function with
   * "no invariants outside the state object" (spec §5.3): a round is always replayed from this
   * state's own round-start values plus this list, never from a live generator held in memory
   * (spec §5.2's within-round replay, made concrete).
   */
  roundAnswers: Answer[];
  /**
   * Overrides to individual die draws this round, indexed by **draw order** — the 0th entry is
   * this round's first die rolled, whether it belongs to a hero's row or the creature's — not by
   * decision index, because most draws (an ordinary hero's dice) never pause the engine at all
   * (spec §10.7: only the archer's does, via `DP-ARCHER-STOP`). `[]` between rounds, exactly like
   * `roundAnswers`, and edited the same direct way `dieTrainWaits`/the round number are (spec
   * §10.4/§10.6): the table changing its mind about a die is not a decision point, so it never
   * goes through `step`'s `answer` argument — it is set on the state and `step` is simply called
   * again, which replays the round and lets `drawDie` (below) pick it up in position. A `null`
   * hole is "not overridden": that draw still comes from the PRNG stream, which is deterministic
   * on the same prior state and so needs no stored value at all (spec §10.4's "the app draws
   * regardless" — every draw happens whether or not it is later replaced).
   */
  roundDieOverrides: (DieOverride | null)[];
}

/**
 * One overridden die (spec §10.4): `value` is what the table actually used, `replacedValue` the
 * app's own draw it stood in for — stored explicitly so a later replay of this round never has to
 * re-derive which the table meant, the way it would if only `value` survived and a shifted
 * decision sequence caused the same array index to line up with a different die.
 */
export interface DieOverride {
  value: number;
  replacedValue: number;
}

// ---------------------------------------------------------------------------
// Decision points (spec §4.7, §5.4, §5.8)
// ---------------------------------------------------------------------------

/** The nine-id union of spec §4.7. `DP-SHIELD` never fires in a dragon fight; `DP-CARD` only does. */
export type DecisionPointId =
  | 'DP-RETREAT'
  | 'DP-OVERTIME'
  | 'DP-RUNESTONE'
  | 'DP-ARCHER-STOP'
  | 'DP-WIZARD-FLIP'
  | 'DP-BREW'
  | 'DP-HERB'
  | 'DP-SHIELD'
  | 'DP-CARD';

export type RetreatValue = 'stay' | 'leave';
export type OvertimeValue = 'pay' | 'withdraw';
export type RunestoneValue = 'own-dice' | 'black-die';
export type ArcherStopValue = 'stop' | 'continue';
export type WizardFlipValue = { decision: 'decline' } | { decision: 'flip'; dieIndex: number };
export type BrewValue = 'drink' | 'decline';
export type HerbValue = { decision: 'none' } | { decision: 'use'; tokenIndex: number };
export type ShieldValue = 'shield' | 'no-shield';

/**
 * One participating hero as the round currently has him (spec §7.3, §10.5). Everything here is
 * *round* state rather than *battle* state: the overtime cost of `R1b` has already come out of the
 * willpower, `strModifier` already carries a herb spent this round, and `dieValue` is `null` until
 * that hero's roll is settled. A decision point carries it because it cannot be recovered from the
 * round-start `BattleState` — which is what keeps `policy` a pure function of `(point, state)`
 * without the engine ever having to know that a policy exists.
 */
export interface RoundProgressHero {
  hero: HeroKind;
  strength: number;
  /** Includes a herb bonus already spent this round. */
  strModifier: number;
  currentWillpower: number;
  wpModifier: number;
  /** `items.helm` *and* the board — an inert helm is legal and reads false here (spec §6). */
  helmActive: boolean;
  runeStones: boolean;
  /** `null` = has not rolled yet, so only an expectation is available for him. */
  dieValue: number | null;
  /**
   * His individual *kept* dice, in draw order (spec §10.7's die train) — `[]` until his row has
   * rolled. The archer keeps exactly one however many he drew and discarded via `DP-ARCHER-STOP`,
   * which already pauses the engine on each of those in turn; this is for everyone else, whose row
   * rolls in one uninterrupted engine step, so the sheet has to read the dice back afterward rather
   * than watch them land.
   */
  diceFaces: number[];
  /** Which die `diceFaces` are — a hero never mixes d6 and the black die within one row (spec
   *  §10.5's `DP-RUNESTONE` picks one for the whole roll). `null` alongside `diceFaces` until he
   *  has rolled. */
  diceFacesDie: Die | null;
  /**
   * The round-wide draw index (`BattleState.roundDieOverrides`' own indexing) of `diceFaces[0]` —
   * `null` until he has rolled. Lets the sheet address an individual already-landed die by absolute
   * position without having summed up every other hero's dice count itself.
   */
  diceFacesStartIndex: number | null;
}

/**
 * The creature as the round currently has it — the sheet's last row (spec §10.2) and the second
 * half of the foot's committed line (spec §10.8). `dieValue` is `null` until `R4` rolls, which is
 * *after* every hero has finished, so `creature —` stands for almost the whole round exactly as
 * §10.8's own example prints it. `strength`/`strModifier` are carried alongside so the row can
 * print the same `strength + modifier + die` sum a hero row does, without the sheet reaching into
 * `BattleState.creature` — which by then may already have taken this round's damage.
 */
export interface RoundProgressCreature {
  strength: number;
  strModifier: number;
  /** `null` until `R4` has rolled. */
  dieValue: number | null;
  /** Every die the creature rolled this round, as landed (overrides applied); `[]` until `R4`. */
  diceFaces: number[];
  /** The round-wide draw index of `diceFaces[0]`; `null` until `R4`. */
  diceFacesStartIndex: number | null;
}

export interface RoundProgress {
  /** Every hero still participating after `R1`, in hero order. */
  heroes: RoundProgressHero[];
  /** +4 per ally, unconditional and attached to no hero (spec §4.5). */
  allyBonus: number;
  creature: RoundProgressCreature;
  /**
   * How many individual dice this round has drawn so far — the die train's own read on "where in
   * the row am I" (spec §10.7). `ui/round-sheet.ts` uses it to fast-forward a *local* copy of the
   * round-start `prngState` to the current moment (one `rng.next` per draw, die-type-agnostic,
   * since `dice.ts`'s `rollDie` consumes exactly one `next()` regardless of which die), so it can
   * preview a row's upcoming faces without duplicating `battle.ts`'s own die-count/rune-stone
   * rules to guess at them.
   */
  drawIndex: number;
}

// Every variant carries `roundProgress` (`ask` adds it), so the round sheet never loses a landed
// die when the pending decision moves to another hero (spec §10.2).
export type DecisionPoint =
  | {
      id: 'DP-RETREAT';
      round: number;
      hero: HeroKind;
      effectiveWillpower: number;
      overtimeCost: number;
      roundProgress: RoundProgress;
      legalOptions: RetreatValue[];
    }
  | {
      id: 'DP-OVERTIME';
      round: number;
      hero: HeroKind;
      hoursLeft: number;
      overtimeLeft: number;
      willpowerAfterCost: number;
      roundProgress: RoundProgress;
      legalOptions: OvertimeValue[];
    }
  | {
      id: 'DP-RUNESTONE';
      round: number;
      hero: HeroKind;
      /** His own-dice row, read from effective willpower *after* any overtime cost (spec §5.7). */
      diceCount: number;
      helmActive: boolean;
      roundProgress: RoundProgress;
      legalOptions: RunestoneValue[];
    }
  | {
      id: 'DP-ARCHER-STOP';
      round: number;
      hero: HeroKind;
      die: number;
      diceRolled: number;
      diceRemaining: number;
      roundProgress: RoundProgress;
      legalOptions: ArcherStopValue[];
    }
  | {
      id: 'DP-WIZARD-FLIP';
      round: number;
      hero: HeroKind;
      ownerHero: HeroKind;
      keptDice: number[];
      /** Which die the owner is rolling — a rune-stone carrier rolls the large black one. */
      die: Die;
      /** The owner's dice still to roll after `keptDice`; always 0 once the archer has kept. */
      diceRemaining: number;
      /** The owner's, not the wizard's: the flip lands on the owner's row. */
      helmActive: boolean;
      roundProgress: RoundProgress;
      legalOptions: WizardFlipValue[];
    }
  | {
      id: 'DP-BREW';
      round: number;
      hero: HeroKind;
      highestSingle: number;
      resolvedValue: number;
      doubledValue: number;
      /** This hero's own `dieValue` is still `null` here — the brew is what settles it. */
      roundProgress: RoundProgress;
      legalOptions: BrewValue[];
    }
  | {
      id: 'DP-HERB';
      round: number;
      hero: HeroKind;
      availableTokens: { tokenIndex: number; bonus: 3 | 4 }[];
      /** This hero's own `dieValue` is settled by now; the herb lands on his strength. */
      roundProgress: RoundProgress;
      legalOptions: HerbValue[];
    }
  | {
      id: 'DP-SHIELD';
      round: number;
      hero: HeroKind;
      lossIfUnshielded: number;
      wouldKnockOut: boolean;
      roundProgress: RoundProgress;
      legalOptions: ShieldValue[];
    }
  | {
      id: 'DP-CARD';
      round: number;
      card: CardId;
      outcome: CardOutcome;
      /** One effect, or two branches; card 1's gain already filled in. */
      effects: Effect[];
      blockable: boolean;
      /** The heroes who took part, as the card finds them: items, strength and willpower right now. */
      participants: HeroState[];
      /** Who may raise a shield: a participant with a charge left, in hero order. */
      shielders: HeroKind[];
      /** The branch the section forces, or `null` (spec §9.5). */
      forcedOption: 0 | 1 | null;
      roundProgress: RoundProgress;
      /** An allocation is free-form, so legality is `checkCardAnswer`, not a list — always empty. */
      legalOptions: never[];
    };

export type Answerer = 'auto' | 'human';

/**
 * Structured, never a formatted sentence (spec §5.8): for a human it is simply `human`; for the
 * auto-policy it is that policy's reasoning. `battle` never constructs one — it only stores
 * whatever the caller hands it alongside an answer.
 */
export type Rationale =
  | { kind: 'human' }
  | {
      kind: 'DP-RETREAT';
      effectiveWillpower: number;
      overtimeCostLookedThrough: number;
      threshold: number;
    }
  | { kind: 'DP-OVERTIME'; hoursLeft: number; overtimeLeft: number; willpowerAfterCost: number }
  | { kind: 'DP-RUNESTONE'; blackDieExpectedValue: number; rowExpectedValue: number }
  | { kind: 'DP-ARCHER-STOP'; die: number; diceRemaining: number; stoppingValue: number }
  | {
      kind: 'DP-WIZARD-FLIP';
      gain: number;
      bestGainStillExpected: number;
      bestGainLocation: string;
    }
  | {
      kind: 'DP-BREW';
      doubledValue: number;
      helmSumAlternative: number;
      gain: number;
      brewThreshold: number;
    }
  | { kind: 'DP-HERB'; tokenBonus: 3 | 4 | null; shortfallClosed: number; tokensRetained: number }
  | { kind: 'DP-SHIELD'; lossPrevented: number; wasKnockOut: boolean; shieldThreshold: number }
  | {
      kind: 'DP-CARD';
      /** What taking the effect as planned would cost the group, whether or not it was blocked. */
      strengthCost: number;
      willpowerCost: number;
      wouldKnockOut: boolean;
    };

export type Answer =
  | { id: 'DP-RETREAT'; value: RetreatValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-OVERTIME'; value: OvertimeValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-RUNESTONE'; value: RunestoneValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-ARCHER-STOP'; value: ArcherStopValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-WIZARD-FLIP'; value: WizardFlipValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-BREW'; value: BrewValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-HERB'; value: HerbValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-SHIELD'; value: ShieldValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-CARD'; value: CardAnswer; answerer: Answerer; rationale: Rationale };

export interface LogEntry {
  round: number;
  id: DecisionPointId;
  answerer: Answerer;
  answer: Answer['value'];
  /** What was legal at that moment. */
  options: Answer['value'][];
  rationale: Rationale;
}

/**
 * `roundProgress` on the two round-boundary variants is the round *as it was played*, captured
 * after the creature's roll and before `R6` applies the loss and `RCLOSE` clears the modifiers —
 * the only moment at which every value the round sheet prints (each hero's die, the creature's
 * die, the modifiers that counted) exists at once. Without it the sheet could never show a
 * finished round: a committed `BattleState` is the *next* round's starting values, and a hero's
 * die value is not among them (spec §10.2's frozen sheet, §10.8's committed line).
 */
export type StepResult =
  | { kind: 'done'; state: BattleState; roundProgress: RoundProgress }
  | { kind: 'ready'; state: BattleState; roundProgress: RoundProgress }
  | { kind: 'awaiting'; state: BattleState; at: DecisionPoint };

// ---------------------------------------------------------------------------
// Small pure readers
// ---------------------------------------------------------------------------

export function effectiveWillpower(hero: HeroState): number {
  return hero.currentWillpower + hero.wpModifier;
}

export function effectiveCreatureWillpower(creature: CreatureState): number {
  if (creature.health.unit !== 'willpower') return NaN;
  return creature.health.current + creature.wpModifier;
}

/** The creature's dice count this round. A dragon has no willpower row to read it from (spec §9.2). */
export function creatureDiceCount(creature: CreatureState): number {
  if (creature.health.unit === 'lives') return creature.dice.counts[0];
  return diceCountForWillpower(creature.dice, effectiveCreatureWillpower(creature));
}

/** Every option is a string or a flat object (`WizardFlipValue`, `HerbValue`), so a shallow field
 *  compare is exact — and cheap enough for the worker, which checks every decision of every fight. */
function isLegalValue(legalOptions: readonly unknown[], value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return legalOptions.includes(value);
  const entries = Object.entries(value);
  return legalOptions.some(
    (option) =>
      typeof option === 'object' &&
      option !== null &&
      Object.keys(option).length === entries.length &&
      entries.every(([key, field]) => (option as Record<string, unknown>)[key] === field),
  );
}

/** Whether `loss` takes this hero to 0 — the willpower buffer absorbs first, the way `R6` applies a
 *  loss. Shared by the engine's `DP-SHIELD` and the auto-policy's knock-out carve-out. */
export function wouldKnockOut(
  hero: { currentWillpower: number; wpModifier: number },
  loss: number,
): boolean {
  return hero.currentWillpower - Math.max(0, loss - Math.max(0, hero.wpModifier)) <= 0;
}

function allyBonusOf(allies: { thorald: boolean; dwarves: boolean }): number {
  return (allies.thorald ? 4 : 0) + (allies.dwarves ? 4 : 0);
}

// ---------------------------------------------------------------------------
// The round loop (spec §5.4)
// ---------------------------------------------------------------------------

/** What `runRound` hands back; the heroes, creature, PRNG and log it played are on the loop. */
interface RoundResult {
  outcome: BattleOutcome | null;
  /** The round as played — see `StepResult`. */
  roundProgress: RoundProgress;
}

interface HeroRoll {
  /** His kept dice, and where they start in draw order. */
  faces: number[];
  die: Die;
  startIndex: number;
  /** `null` until a brew he is offered has been answered. */
  dieValue: number | null;
}

interface RoundLoopState {
  heroes: HeroState[];
  creature: CreatureState;
  allies: { thorald: boolean; dwarves: boolean };
  prngState: PrngState;
  round: number;
  log: LogEntry[];
  wizardFlipUsed: boolean;
  /** Each hero's roll, set as `R3` settles his row (spec §10.7's die train). */
  rolls: Map<HeroKind, HeroRoll>;
  /** `null` until `R4` rolls; the creature rolls after every hero (spec §10.8's `creature —`). */
  creatureDieValue: number | null;
  creatureFaces: number[];
  creatureFacesStartIndex: number | null;
  /** This round's overrides, copied in from `BattleState.roundDieOverrides` at the top of `step`
   *  (spec §10.4) — read-only here, consulted by draw order as `drawDie` advances `drawIndex`. */
  dieOverrides: (DieOverride | null)[];
  /** How many dice `drawDie` has drawn so far this round; also exposed on `RoundProgress`. */
  drawIndex: number;
  /** Every face the PRNG produced this round, in draw order, before any override. */
  drawnFaces: number[];
}

/**
 * Draws one die (spec §10.4): the PRNG always advances — "the app draws regardless, so the seed
 * still describes the battle" — and an override recorded at this draw's position silently
 * replaces the value handed back, exactly the way a retyped die would read on the sheet. This is
 * the *only* site `rollDie` is called from inside the round loop, so every individual die drawn —
 * a hero's own dice, the archer's one-at-a-time draws, the creature's — passes through it.
 */
function drawDie(loop: RoundLoopState, die: Die): number {
  const [face, nextPrng] = rollDie(die, loop.prngState);
  loop.prngState = nextPrng;
  loop.drawnFaces.push(face);
  const override = loop.dieOverrides[loop.drawIndex] ?? null;
  loop.drawIndex += 1;
  return override !== null ? override.value : face;
}

/** A decision point as its asker builds it; `ask` adds the round and its progress. */
type Asked<Id extends DecisionPointId> = Omit<
  Extract<DecisionPoint, { id: Id }>,
  'round' | 'roundProgress'
> & { id: Id };

/**
 * Asks one decision point and hands back its answer — checked against the point's id and legal
 * options, and logged. Every decision in the round loop goes through here, which is what makes
 * every point carry the round's progress as of the moment it is asked.
 */
function* ask<Id extends DecisionPointId>(
  loop: RoundLoopState,
  asked: Asked<Id>,
): Generator<DecisionPoint, Extract<Answer, { id: Id }>, Answer> {
  const point = {
    ...asked,
    round: loop.round,
    roundProgress: roundProgressOf(loop),
  } as unknown as Extract<DecisionPoint, { id: Id }>;
  const answer = yield point;
  if (answer.id !== point.id) {
    throw new Error(`battle: expected an answer to ${point.id}, got ${answer.id}`);
  }
  const options: readonly unknown[] = point.legalOptions;
  const illegal =
    point.id === 'DP-CARD'
      ? checkCardAnswer(point as unknown as CardSituation, answer.value as CardAnswer)
      : isLegalValue(options, answer.value)
        ? null
        : 'not among the legal options';
  if (illegal !== null) {
    throw new Error(
      `battle: ${JSON.stringify(answer.value)} is not a legal answer to ${point.id} (${illegal})`,
    );
  }
  loop.log.push({
    round: loop.round,
    id: answer.id,
    answerer: answer.answerer,
    answer: answer.value,
    options: point.legalOptions as Answer['value'][],
    rationale: answer.rationale,
  });
  return answer as Extract<Answer, { id: Id }>;
}

function helmActiveFor(hero: HeroState): boolean {
  return hero.items.helm && HERO_BOARDS[hero.kind].helmEffective;
}

/** The round as it stands right now, for the decision points that need it (spec §7.2, §7.3). */
function roundProgressOf(loop: RoundLoopState): RoundProgress {
  return {
    allyBonus: allyBonusOf(loop.allies),
    heroes: loop.heroes
      .filter((hero) => hero.participating)
      .map((hero) => {
        const roll = loop.rolls.get(hero.kind);
        return {
          hero: hero.kind,
          strength: hero.strength,
          strModifier: hero.strModifier,
          currentWillpower: hero.currentWillpower,
          wpModifier: hero.wpModifier,
          helmActive: helmActiveFor(hero),
          runeStones: hero.items.runeStones,
          dieValue: roll?.dieValue ?? null,
          diceFaces: roll?.faces ?? [],
          diceFacesDie: roll?.die ?? null,
          diceFacesStartIndex: roll?.startIndex ?? null,
        };
      }),
    creature: {
      strength: loop.creature.strength,
      strModifier: loop.creature.strModifier,
      dieValue: loop.creatureDieValue,
      diceFaces: [...loop.creatureFaces],
      diceFacesStartIndex: loop.creatureFacesStartIndex,
    },
    drawIndex: loop.drawIndex,
  };
}

function* offerWizardFlip(
  loop: RoundLoopState,
  ownerHero: HeroState,
  die: Die,
  diceRemaining: number,
  keptFaces: number[],
): Generator<DecisionPoint, void, Answer> {
  if (loop.wizardFlipUsed) return;
  const wizard = loop.heroes.find((h) => h.participating && HERO_BOARDS[h.kind].mayFlipOneDie);
  if (!wizard) return;

  const legalOptions: WizardFlipValue[] = [
    { decision: 'decline' },
    ...keptFaces.map((_, dieIndex) => ({ decision: 'flip' as const, dieIndex })),
  ];
  const answer = yield* ask(loop, {
    id: 'DP-WIZARD-FLIP',
    hero: wizard.kind,
    ownerHero: ownerHero.kind,
    keptDice: [...keptFaces],
    die,
    diceRemaining,
    helmActive: helmActiveFor(ownerHero),
    legalOptions,
  });

  if (answer.value.decision === 'flip') {
    const face = keptFaces[answer.value.dieIndex];
    if (face === undefined) throw new Error('battle: wizard flip index out of range');
    keptFaces[answer.value.dieIndex] = oppositeFace(die, face);
    loop.wizardFlipUsed = true;
  }
}

function* rollHeroRow(
  loop: RoundLoopState,
  hero: HeroState,
): Generator<DecisionPoint, { die: Die; faces: number[] }, Answer> {
  const board = HERO_BOARDS[hero.kind];

  const ownDiceCount = diceCountForWillpower(heroDiceTable(hero.kind), effectiveWillpower(hero));

  let useBlackDie = false;
  if (hero.items.runeStones) {
    const legalOptions: RunestoneValue[] = ['own-dice', 'black-die'];
    const answer = yield* ask(loop, {
      id: 'DP-RUNESTONE',
      hero: hero.kind,
      diceCount: ownDiceCount,
      helmActive: helmActiveFor(hero),
      legalOptions,
    });
    useBlackDie = answer.value === 'black-die';
  }

  const die: Die = useBlackDie ? 'black' : 'd6';
  const diceCount = useBlackDie ? 1 : ownDiceCount;

  const keptFaces: number[] = [];
  let diceRolled = 0;
  while (diceRolled < diceCount) {
    const face = drawDie(loop, die);
    diceRolled += 1;
    const diceRemaining = diceCount - diceRolled;

    let keep = true;
    if (board.rollsOneAtATime && diceRemaining > 0) {
      const legalOptions: ArcherStopValue[] = ['stop', 'continue'];
      const answer = yield* ask(loop, {
        id: 'DP-ARCHER-STOP',
        hero: hero.kind,
        die: face,
        diceRolled,
        diceRemaining,
        legalOptions,
      });
      keep = answer.value === 'stop';
    }

    if (keep) {
      keptFaces.push(face);
      // The archer keeps exactly one die and his row ends there, so nothing of his is still to
      // come however many dice his band nominally holds.
      yield* offerWizardFlip(loop, hero, die, board.rollsOneAtATime ? 0 : diceRemaining, keptFaces);
      if (board.rollsOneAtATime) break;
    }
  }

  return { die, faces: keptFaces };
}

/** `R1` for one hero — leave, then pay the hour (spec §5.4 R1, GAME_RULES.md §1.1, §2, §3). */
function* payForRound(
  loop: RoundLoopState,
  hero: HeroState,
): Generator<DecisionPoint, void, Answer> {
  const effWp = effectiveWillpower(hero);
  const forced = effWp <= 0;
  const overtimeCost = hero.hours > 0 ? 0 : 2;
  const retreatOptions: RetreatValue[] = forced ? ['leave'] : ['stay', 'leave'];
  const retreatAnswer = yield* ask(loop, {
    id: 'DP-RETREAT',
    hero: hero.kind,
    effectiveWillpower: effWp,
    overtimeCost,
    legalOptions: retreatOptions,
  });

  if (retreatAnswer.value === 'leave') {
    hero.participating = false;
    return;
  }

  if (hero.hours > 0) {
    hero.hours -= 1;
    return;
  }
  const canPay = hero.overtime > 0 && effWp > 2;
  const overtimeOptions: OvertimeValue[] = canPay ? ['pay', 'withdraw'] : ['withdraw'];
  const overtimeAnswer = yield* ask(loop, {
    id: 'DP-OVERTIME',
    hero: hero.kind,
    hoursLeft: hero.hours,
    overtimeLeft: hero.overtime,
    willpowerAfterCost: effWp - 2,
    legalOptions: overtimeOptions,
  });

  if (overtimeAnswer.value === 'withdraw') {
    hero.participating = false;
  } else {
    hero.overtime -= 1;
    // Legality is gated on effective willpower (spec §5.7), so the cost has to come out the same
    // way a round loss does — buffer first (GAME_RULES.md: overtime may never take a hero down to
    // 0), or a large positive wpModifier with low currentWillpower would legally pay and go
    // negative.
    applyLoss(hero, 2);
  }
}

/** `R3` for one hero — his roll, then the brew that may double it and the herb on his strength. */
function* resolveHero(
  loop: RoundLoopState,
  hero: HeroState,
): Generator<DecisionPoint, void, Answer> {
  const startIndex = loop.drawIndex;
  const { die, faces } = yield* rollHeroRow(loop, hero);
  const roll: HeroRoll = { faces, die, startIndex, dieValue: null };
  loop.rolls.set(hero.kind, roll);
  const resolvedValue = resolveValue(faces, helmActiveFor(hero));

  let dieValue = resolvedValue;
  if (hero.items.brewPortions > 0) {
    const doubledValue = brewDoubledValue(faces);
    const legalOptions: BrewValue[] = ['drink', 'decline'];
    const answer = yield* ask(loop, {
      id: 'DP-BREW',
      hero: hero.kind,
      highestSingle: Math.max(...faces),
      resolvedValue,
      doubledValue,
      legalOptions,
    });
    if (answer.value === 'drink') {
      dieValue = doubledValue;
      hero.items.brewPortions = (hero.items.brewPortions - 1) as 0 | 1 | 2;
    }
  }
  roll.dieValue = dieValue;

  if (hero.items.herbs.length > 0) {
    const availableTokens = hero.items.herbs.map((token, tokenIndex) => ({
      tokenIndex,
      bonus: token.bonus,
    }));
    const legalOptions: HerbValue[] = [
      { decision: 'none' },
      ...availableTokens.map((token) => ({
        decision: 'use' as const,
        tokenIndex: token.tokenIndex,
      })),
    ];
    const answer = yield* ask(loop, {
      id: 'DP-HERB',
      hero: hero.kind,
      availableTokens,
      legalOptions,
    });
    if (answer.value.decision === 'use') {
      const token = hero.items.herbs[answer.value.tokenIndex];
      if (token === undefined) throw new Error('battle: herb token index out of range');
      hero.strModifier += token.bonus;
      hero.items.herbs.splice(answer.value.tokenIndex, 1);
    }
  }
}

/** R7 / R10 — every hero at current willpower 0 leaves, loses 1 strength (floor 1), is restored to 3. */
function knockOutZeroedHeroes(heroes: HeroState[]): void {
  for (const hero of heroes) {
    if (!hero.participating) continue;
    if (hero.currentWillpower === 0) {
      hero.participating = false;
      hero.strength = Math.max(STRENGTH_FLOOR, hero.strength - 1);
      hero.currentWillpower = KNOCK_OUT_RESTORE;
    }
  }
}

/**
 * R9/R10 — turn the top card, ask the group, apply, and send the card where its outcome says
 * (spec §9.4). Returns whether the dragon is dead: the removed card is the life lost.
 */
function* resolveCard(
  loop: RoundLoopState,
  diff: number,
): Generator<DecisionPoint, boolean, Answer> {
  const cardId = loop.creature.dragonCards[0];
  if (cardId === undefined) throw new Error('battle: a dragon fight with no cards left');
  const outcome: CardOutcome = diff > 0 ? 'win' : diff < 0 ? 'lose' : 'draw';
  const { effects, blockable } = sectionOf(cardId, outcome, loop.creature.cardWillpowerGain);
  const participants = loop.heroes.filter((hero) => hero.participating);

  const answer = yield* ask(loop, {
    id: 'DP-CARD',
    card: cardId,
    outcome,
    effects,
    blockable,
    participants: participants.map(cloneHero),
    shielders: blockable
      ? participants.filter((hero) => hero.items.shieldUses > 0).map((hero) => hero.kind)
      : [],
    forcedOption: forcedOption(effects, participants),
    legalOptions: [],
  });

  // A shield cancels the whole section and costs its raiser a charge; it never changes the card's fate.
  if (answer.value.kind === 'shield') {
    const raiser = participants.find(
      (hero) => hero.kind === (answer.value as { hero: HeroKind }).hero,
    );
    if (raiser !== undefined) raiser.items.shieldUses = (raiser.items.shieldUses - 1) as 0 | 1;
  } else {
    applyCardAnswer(effects, participants, answer.value);
  }
  knockOutZeroedHeroes(loop.heroes); // R10

  const cards = loop.creature.dragonCards;
  cards.shift();
  if (outcome !== 'win') cards.push(cardId);
  return cards.length === 0;
}

function* runRound(loop: RoundLoopState): Generator<DecisionPoint, RoundResult, Answer> {
  // R1 — leave, then pay the hour
  for (const hero of loop.heroes) {
    if (hero.participating) yield* payForRound(loop, hero);
  }

  // R2 — nobody left: withdrawal. Nobody rolled and the creature never got its turn, so this is
  // an empty sheet by construction — every `dieValue` here is `null`.
  if (!loop.heroes.some((h) => h.participating)) {
    return { outcome: 'withdrawal', roundProgress: roundProgressOf(loop) };
  }

  // R3 — each participating hero resolves his own roll
  for (const hero of loop.heroes) {
    if (hero.participating) yield* resolveHero(loop, hero);
  }

  // R4 — the creature rolls (GAME_RULES.md §1.3, §9); it always adds identical dice.
  const creatureFaces = loop.creatureFaces;
  loop.creatureFacesStartIndex = loop.drawIndex;
  for (let i = 0, count = creatureDiceCount(loop.creature); i < count; i += 1) {
    creatureFaces.push(drawDie(loop, loop.creature.dice.die));
  }
  const creatureDieValue = resolveValue(creatureFaces, true);
  loop.creatureDieValue = creatureDieValue;
  const creatureBattleValue = creatureDieValue + loop.creature.strength + loop.creature.strModifier;

  // R5 — the collective battle value (GAME_RULES.md §1.2, §8)
  const participating = loop.heroes.filter((h) => h.participating);
  const groupValue =
    participating.reduce(
      (sum, h) => sum + h.strength + h.strModifier + (loop.rolls.get(h.kind)?.dieValue ?? 0),
      0,
    ) + allyBonusOf(loop.allies);

  const diff = groupValue - creatureBattleValue;

  let creatureDead: boolean;
  let roundProgress: RoundProgress;
  if (loop.creature.health.unit === 'lives') {
    // The round as played, before the card changes anyone (spec §10.2); R5b–R8 are skipped.
    roundProgress = roundProgressOf(loop);
    creatureDead = yield* resolveCard(loop, diff);
  } else {
    // R5b — the shield, reactive, once the loss is known (GAME_RULES.md §7.1)
    const shielded = new Set<HeroKind>();
    if (diff < 0) {
      const lossAmount = -diff;
      for (const hero of participating) {
        if (hero.items.shieldUses === 0) continue;
        const legalOptions: ShieldValue[] = ['shield', 'no-shield'];
        const answer = yield* ask(loop, {
          id: 'DP-SHIELD',
          hero: hero.kind,
          lossIfUnshielded: lossAmount,
          wouldKnockOut: wouldKnockOut(hero, lossAmount),
          legalOptions,
        });
        if (answer.value === 'shield') {
          hero.items.shieldUses = (hero.items.shieldUses - 1) as 0 | 1 | 2;
          shielded.add(hero.kind);
        }
      }
    }

    // The round as played, captured here and not at the end: `R6`/`R7`/`RCLOSE` below are about to
    // spend the damage, knock heroes out and clear every modifier, and a sheet showing a finished
    // round wants the values that *produced* that result, not the aftermath of it (spec §10.2).
    roundProgress = roundProgressOf(loop);

    // R6 — apply the loss (GAME_RULES.md §1 step 4)
    if (diff > 0) {
      loop.creature.health = {
        unit: 'willpower',
        current: (loop.creature.health as { unit: 'willpower'; current: number }).current - diff,
      };
    } else if (diff < 0) {
      for (const hero of participating) {
        if (!shielded.has(hero.kind)) applyLoss(hero, -diff);
      }
    }

    knockOutZeroedHeroes(loop.heroes); // R7
    // R8 — creature death check
    creatureDead = loop.creature.health.unit === 'willpower' && loop.creature.health.current <= 0;
  }

  // RCLOSE — clear every temporary modifier
  for (const hero of loop.heroes) {
    hero.wpModifier = 0;
    hero.strModifier = 0;
  }
  loop.creature.wpModifier = 0;
  loop.creature.strModifier = 0;

  // R11 — end conditions. A hero-count of zero here (R2 already handled a pre-roll withdrawal)
  // can only be the result of R7's knock-outs.
  let outcome: BattleOutcome | null = null;
  if (creatureDead) {
    outcome = 'creature-defeated';
  } else if (!loop.heroes.some((h) => h.participating)) {
    outcome = 'heroes-defeated';
  } else if (loop.round >= SAFETY_ROUND_LIMIT) {
    outcome = 'aborted';
  }

  return { outcome, roundProgress };
}

// ---------------------------------------------------------------------------
// step, reseed (spec §5.1, §5.11)
// ---------------------------------------------------------------------------

// Hand-written deep copies of the two shapes the round loop mutates: `structuredClone` was most of
// a simulated fight's CPU time. A nested field added to either shape must be copied here too.
function cloneHero(hero: HeroState): HeroState {
  return {
    ...hero,
    items: { ...hero.items, herbs: hero.items.herbs.map((token) => ({ ...token })) },
    locks: { ...hero.locks },
  };
}

function cloneCreature(creature: CreatureState): CreatureState {
  return {
    ...creature,
    health: { ...creature.health },
    dice: { ...creature.dice, counts: [...creature.dice.counts] },
    dragonCards: [...creature.dragonCards],
  };
}

/**
 * A round's generator, already fast-forwarded through `state.roundAnswers` — the within-round
 * replay `step`, `playRound` and `roundDecisions` share (spec §5.2). `points[i]` is the decision
 * `roundAnswers[i]` answered.
 */
function resumeRound(state: BattleState): {
  loop: RoundLoopState;
  generator: Generator<DecisionPoint, RoundResult, Answer>;
  cursor: IteratorResult<DecisionPoint, RoundResult>;
  points: DecisionPoint[];
} {
  if (state.outcome !== null) {
    throw new Error('battle: step called on a battle that has already ended');
  }
  const loop: RoundLoopState = {
    heroes: state.heroes.map(cloneHero),
    creature: cloneCreature(state.creature),
    allies: { ...state.allies },
    prngState: state.prngState,
    round: state.round + 1,
    log: [],
    wizardFlipUsed: false,
    rolls: new Map(),
    creatureDieValue: null,
    creatureFaces: [],
    creatureFacesStartIndex: null,
    dieOverrides: state.roundDieOverrides,
    drawIndex: 0,
    drawnFaces: [],
  };
  const generator = runRound(loop);

  const points: DecisionPoint[] = [];
  let cursor = generator.next();
  for (const priorAnswer of state.roundAnswers) {
    if (cursor.done) {
      throw new Error('battle: more recorded answers than decision points in this round');
    }
    points.push(cursor.value);
    cursor = generator.next(priorAnswer);
  }
  return { loop, generator, cursor, points };
}

type CommittedRound = Extract<StepResult, { kind: 'done' | 'ready' }>;

function commitRound(
  state: BattleState,
  loop: RoundLoopState,
  result: RoundResult,
): CommittedRound {
  const finalState: BattleState = {
    ...state,
    heroes: loop.heroes,
    creature: loop.creature,
    prngState: loop.prngState,
    round: loop.round,
    roundAnswers: [],
    // `roundDieOverrides` resets exactly like `roundAnswers`, and for the same reason: both are
    // scratch state for the round *in progress*, not its permanent record. §10.4's "stored…in the
    // log" is not `LogEntry[]` here — `LogEntry` is decision-point-shaped, and a die draw is never
    // a decision point (spec §10.4's whole point is that it draws regardless of the table). The
    // override survives on the round's start snapshot, which the log replays it from.
    roundDieOverrides: [],
    log: [...state.log, ...loop.log],
    outcome: result.outcome,
  };
  return result.outcome !== null
    ? { kind: 'done', state: finalState, roundProgress: result.roundProgress }
    : { kind: 'ready', state: finalState, roundProgress: result.roundProgress };
}

/**
 * One synchronous generator that suspends by returning. The engine is never `async` and never
 * imports `policy` — it asks by returning `{ kind: 'awaiting' }`, and who answers is the driver's
 * business.
 */
export function step(state: BattleState, answer?: Answer): StepResult {
  const { loop, generator, cursor: resumed } = resumeRound(state);
  let cursor = resumed;

  if (cursor.done) {
    if (answer !== undefined) {
      throw new Error('battle: an answer was given but this round has no pending decision');
    }
  } else if (answer !== undefined) {
    cursor = generator.next(answer);
  }

  if (!cursor.done) {
    const roundAnswers =
      answer !== undefined ? [...state.roundAnswers, answer] : state.roundAnswers;
    return { kind: 'awaiting', state: { ...state, roundAnswers }, at: cursor.value };
  }
  return commitRound(state, loop, cursor.value);
}

/**
 * Plays the rest of the round in one pass, asking `answerer` at every decision point — the same
 * round `step` commits, without replaying the round from its start once per decision (a full
 * party asks about 14 a round). For drivers that never pause: the worker and `autopilot`.
 * `answerer` sees the round-start `state`, as a `step`-driven policy does.
 */
export function playRound(
  state: BattleState,
  answerer: (point: DecisionPoint, state: BattleState) => Answer,
): CommittedRound {
  const { loop, generator, cursor: resumed } = resumeRound(state);
  let cursor = resumed;
  while (!cursor.done) cursor = generator.next(answerer(cursor.value, state));
  return commitRound(state, loop, cursor.value);
}

/**
 * The decision each of this round's answers answered: `roundDecisions(state)[i]` is the point
 * `roundAnswers[i]` was given to, found in one replay. `LogEntry`/`Answer` carry no `hero`, so this
 * is how the round sheet finds a row's own answer back in the sequence. `[]` on a finished battle.
 */
export function roundDecisions(state: BattleState): DecisionPoint[] {
  return state.outcome === null ? resumeRound(state).points : [];
}

/** Recovers the `Answer[]` a past round was actually resolved with, from the battle's own
 *  permanent `log` (spec §5.8) — a `LogEntry` already carries every field an `Answer` does bar
 *  the name (`answer` in place of `value`), so no replay is needed to get here, only a filter. */
export function answersForRound(log: readonly LogEntry[], round: number): Answer[] {
  return log
    .filter((entry) => entry.round === round)
    .map(
      (entry) =>
        ({
          id: entry.id,
          value: entry.answer,
          answerer: entry.answerer,
          rationale: entry.rationale,
        }) as Answer,
    );
}

function shuffleDragonCardIds(prngState: PrngState): [CardId[], PrngState] {
  const ids = DRAGON_CARDS.map((card) => card.id);
  let state = prngState;
  for (let i = ids.length - 1; i > 0; i -= 1) {
    const [value, nextState] = next(state);
    state = nextState;
    const j = Math.floor(value * (i + 1));
    const a = ids[i];
    const b = ids[j];
    if (a === undefined || b === undefined)
      throw new Error('unreachable: shuffle index out of range');
    ids[i] = b;
    ids[j] = a;
  }
  return [ids, state];
}

/**
 * This round's overrides with every die already drawn pinned to its face, so a new PRNG stream
 * changes only the dice still to come (spec §11.6) — and the recorded answers, some of which only
 * exist because of those dice (a second `DP-SHIELD`), still replay. An override the table set
 * stays as it was.
 *
 * shortcut: a pin is stored as an override whose `value` equals its `replacedValue`, so a fight
 * opened from it shows the pinned dice as overridden-to-themselves; give pins their own field if
 * the die train ever marks overrides visibly.
 */
function pinDrawnDice(state: BattleState): (DieOverride | null)[] {
  const { drawnFaces } = resumeRound(state).loop;
  const pinned: (DieOverride | null)[] = drawnFaces.map(
    (face, i) => state.roundDieOverrides[i] ?? { value: face, replacedValue: face },
  );
  return [...pinned, ...state.roundDieOverrides.slice(pinned.length)];
}

/**
 * A fresh fight from this configuration (spec §5.11): an independent copy with a new seed and
 * PRNG state, so fight *n* never inherits fight *n − 1*'s item uses. Every mutable part is copied;
 * log entries and answers, which nothing mutates, are shared. Mid-round, the dice already drawn
 * stay (`pinDrawnDice`). Re-draws the dragon card order too, iff `dragonCardsPinned` is false.
 */
export function reseed(state: BattleState, seed: number): BattleState {
  const clone: BattleState = {
    ...state,
    heroes: state.heroes.map(cloneHero),
    allies: { ...state.allies },
    creature: cloneCreature(state.creature),
    setup: { ...state.setup },
    policy: { ...state.policy },
    // Entries are never mutated in place — `step` only ever appends into fresh arrays.
    log: [...state.log],
    roundAnswers: [...state.roundAnswers],
    roundDieOverrides:
      state.roundAnswers.length > 0 ? pinDrawnDice(state) : [...state.roundDieOverrides],
  };
  clone.seed = seed;
  clone.prngState = createPrngState(seed);
  if (clone.creature.health.unit === 'lives' && !clone.creature.dragonCardsPinned) {
    const [dragonCards, nextPrngState] = shuffleDragonCardIds(clone.prngState);
    // A stack of N cards deals a random N of the five: "two are gone and I don't remember which".
    clone.creature.dragonCards = dragonCards.slice(
      0,
      clone.creature.dragonCards.length || undefined,
    );
    clone.prngState = nextPrngState;
  }
  return clone;
}

// ---------------------------------------------------------------------------
// The lenient reader (spec §5.9)
// ---------------------------------------------------------------------------

export interface LoadResult {
  state: BattleState;
  warnings: string[];
  /** A higher major `schemaVersion` loads read-only: viewable, not resumable. */
  readOnly: boolean;
}

function parseSemverMajor(version: unknown): number {
  if (typeof version !== 'string') return 0;
  const [major] = version.split('.');
  const parsed = Number.parseInt(major ?? '', 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

const KNOWN_TOP_LEVEL_FIELDS = new Set<keyof BattleState>([
  'schemaVersion',
  'seed',
  'prngState',
  'round',
  'outcome',
  'dieTrainWaits',
  'heroes',
  'allies',
  'creature',
  'setup',
  'policy',
  'log',
  'roundAnswers',
  'roundDieOverrides',
]);

/** A `'lives'` creature's remaining lives are its stack (spec §4.3), so a stale `current` beside
 *  it is dropped without a warning — it was never a field. */
function readHealth(raw: unknown): HealthState {
  const record = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return record.unit === 'lives' ? { unit: 'lives' } : (raw as HealthState);
}

/**
 * Loads a raw persisted value into a `BattleState`, never failing. Minor version differences are
 * restored silently; a lower or equal major version has unknown fields dropped (named in a
 * warning) and missing ones defaulted; a higher major version loads read-only, because resuming a
 * fight whose shape this build cannot fully represent would corrupt it rather than merely degrade
 * a view.
 */
export function loadBattleState(raw: unknown): LoadResult {
  const warnings: string[] = [];
  const record = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};

  const currentMajor = parseSemverMajor(SCHEMA_VERSION);
  const rawMajor = parseSemverMajor(record.schemaVersion);
  const readOnly = rawMajor > currentMajor;

  // A same-major unknown field is a minor bump's addition — restored silently (spec §5.9). Only
  // a major difference (either direction: the reader is symmetric) means the field was actually
  // removed, renamed or repurposed, which is what earns the warning.
  if (rawMajor !== currentMajor) {
    for (const key of Object.keys(record)) {
      if (!KNOWN_TOP_LEVEL_FIELDS.has(key as keyof BattleState)) {
        warnings.push(
          `the ${key} field in this entry is from an unrecognised version and was ignored`,
        );
      }
    }
  }

  const creatureRecord =
    typeof record.creature === 'object' && record.creature !== null
      ? (record.creature as Record<string, unknown>)
      : {};
  let dragonCards = creatureRecord.dragonCards;
  if (dragonCards === undefined || dragonCards === null) {
    warnings.push('the dragon-card stack in this entry is from an older version and was ignored');
    dragonCards = [];
  }

  const state: BattleState = {
    // A same-or-older major is defaulted into the current shape right here, so it carries the
    // current version; keeping the stored one made the worker reject it as stale. A higher major
    // stays as stored (read-only, never run).
    schemaVersion:
      readOnly && typeof record.schemaVersion === 'string' ? record.schemaVersion : SCHEMA_VERSION,
    seed: typeof record.seed === 'number' ? record.seed : 0,
    prngState: typeof record.prngState === 'number' ? record.prngState : createPrngState(0),
    round: typeof record.round === 'number' ? record.round : 0,
    outcome: (record.outcome as BattleOutcome | null | undefined) ?? null,
    dieTrainWaits: typeof record.dieTrainWaits === 'boolean' ? record.dieTrainWaits : false,
    heroes: Array.isArray(record.heroes) ? (record.heroes as HeroState[]) : [],
    allies:
      typeof record.allies === 'object' && record.allies !== null
        ? (record.allies as { thorald: boolean; dwarves: boolean })
        : { thorald: false, dwarves: false },
    creature: {
      ...(creatureRecord as unknown as CreatureState),
      health: readHealth(creatureRecord.health),
      dragonCards: dragonCards as CardId[],
    },
    setup:
      typeof record.setup === 'object' && record.setup !== null
        ? (record.setup as SetupInputs)
        : { difficulty: 'normal', playerCountOverride: null },
    policy:
      typeof record.policy === 'object' && record.policy !== null
        ? (record.policy as PolicySettings)
        : {
            itemsPolicy: DEFAULT_ITEMS_POLICY,
            shieldThreshold: DEFAULT_SHIELD_THRESHOLD,
            brewThreshold: DEFAULT_BREW_THRESHOLD,
            strengthThreshold: DEFAULT_STRENGTH_THRESHOLD,
          },
    log: Array.isArray(record.log) ? (record.log as LogEntry[]) : [],
    roundAnswers: Array.isArray(record.roundAnswers) ? (record.roundAnswers as Answer[]) : [],
    roundDieOverrides: Array.isArray(record.roundDieOverrides)
      ? (record.roundDieOverrides as (DieOverride | null)[])
      : [],
  };

  return { state, warnings, readOnly };
}
