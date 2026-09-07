// The round loop and resumption mechanism — see spec §5. `battle` never imports `policy`: it
// only ever asks a decision point by yielding and applies whatever it is handed back.
//
// Dragons are out of scope here (spec §4.3 ticket 04): `step` only plays the
// `health.unit === 'willpower'` path and throws if handed a `'lives'` creature.

import { SAFETY_ROUND_LIMIT, SCHEMA_VERSION } from '../config';
import {
  type CardId,
  type CreaturePreset,
  DRAGON_CARDS,
  type Die,
  type DiceTable,
  HERO_BOARDS,
  type HeroKind,
  heroDiceTable,
} from './domain';
import {
  brewDoubledValue,
  diceCountForWillpower,
  oppositeFace,
  resolveDieValue,
  rollDie,
} from './dice';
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
}

// ---------------------------------------------------------------------------
// Decision points (spec §4.7, §5.4, §5.8)
// ---------------------------------------------------------------------------

/** The nine-id union of spec §4.7. `DP-CARD` is declared but never fires until ticket 21. */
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
}

export interface RoundProgress {
  /** Every hero still participating after `R1`, in hero order. */
  heroes: RoundProgressHero[];
  /** +4 per ally, unconditional and attached to no hero (spec §4.5). */
  allyBonus: number;
  creature: RoundProgressCreature;
}

// Every variant carries `roundProgress` (spec §10.2's round-sheet reads it to know which heroes'
// dice have already landed): `ui/round-sheet.ts` peeks whichever decision the round is currently
// paused on to keep its own "latest known state of the round" snapshot fresh, and the round can
// legally move from one hero's dice straight into another hero's `DP-RETREAT`/`DP-RUNESTONE`/
// `DP-ARCHER-STOP`/`DP-SHIELD` with no `DP-WIZARD-FLIP`/`DP-BREW`/`DP-HERB` in between — without
// this on every variant, a landed die could go dark again the moment the pending decision moves
// on. `DP-CARD` is not among these variants at all yet (`DecisionPointId` names it, but ticket 21
// still owns its actual shape — see that constant's own comment) — nothing here guesses at it.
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
  | { kind: 'DP-SHIELD'; lossPrevented: number; wasKnockOut: boolean; shieldThreshold: number };

export type Answer =
  | { id: 'DP-RETREAT'; value: RetreatValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-OVERTIME'; value: OvertimeValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-RUNESTONE'; value: RunestoneValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-ARCHER-STOP'; value: ArcherStopValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-WIZARD-FLIP'; value: WizardFlipValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-BREW'; value: BrewValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-HERB'; value: HerbValue; answerer: Answerer; rationale: Rationale }
  | { id: 'DP-SHIELD'; value: ShieldValue; answerer: Answerer; rationale: Rationale };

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

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function isLegalValue<T>(legalOptions: T[], value: T): boolean {
  return legalOptions.some((option) => sameValue(option, value));
}

function expectId<Id extends DecisionPointId>(
  answer: Answer,
  id: Id,
): asserts answer is Extract<Answer, { id: Id }> {
  if (answer.id !== id) {
    throw new Error(`battle: expected an answer to ${id}, got ${answer.id}`);
  }
}

function expectLegal<T>(legalOptions: T[], value: T, id: DecisionPointId): void {
  if (!isLegalValue(legalOptions, value)) {
    throw new Error(`battle: ${JSON.stringify(value)} is not a legal answer to ${id}`);
  }
}

function makeLogEntry<T>(
  round: number,
  answer: { id: DecisionPointId; value: T; answerer: Answerer; rationale: Rationale },
  legalOptions: T[],
): LogEntry {
  return {
    round,
    id: answer.id,
    answerer: answer.answerer,
    answer: answer.value as Answer['value'],
    options: legalOptions as Answer['value'][],
    rationale: answer.rationale,
  };
}

// ---------------------------------------------------------------------------
// The round loop (spec §5.4)
// ---------------------------------------------------------------------------

interface RoundResult {
  heroes: HeroState[];
  creature: CreatureState;
  prngState: PrngState;
  log: LogEntry[];
  outcome: BattleOutcome | null;
  /** The round as played — see `StepResult`. */
  roundProgress: RoundProgress;
}

interface RoundLoopState {
  heroes: HeroState[];
  creature: CreatureState;
  allies: { thorald: boolean; dwarves: boolean };
  prngState: PrngState;
  round: number;
  log: LogEntry[];
  wizardFlipUsed: boolean;
  /** Resolved die value per hero, filled in as `R3` walks the hero order. */
  dieValues: Map<HeroKind, number>;
  /** `null` until `R4` rolls; the creature rolls after every hero (spec §10.8's `creature —`). */
  creatureDieValue: number | null;
}

function helmActiveFor(hero: HeroState): boolean {
  return hero.items.helm && HERO_BOARDS[hero.kind].helmEffective;
}

/** The round as it stands right now, for the decision points that need it (spec §7.2, §7.3). */
function roundProgressOf(loop: RoundLoopState): RoundProgress {
  return {
    allyBonus: (loop.allies.thorald ? 4 : 0) + (loop.allies.dwarves ? 4 : 0),
    heroes: loop.heroes
      .filter((hero) => hero.participating)
      .map((hero) => ({
        hero: hero.kind,
        strength: hero.strength,
        strModifier: hero.strModifier,
        currentWillpower: hero.currentWillpower,
        wpModifier: hero.wpModifier,
        helmActive: helmActiveFor(hero),
        runeStones: hero.items.runeStones,
        dieValue: loop.dieValues.get(hero.kind) ?? null,
      })),
    creature: {
      strength: loop.creature.strength,
      strModifier: loop.creature.strModifier,
      dieValue: loop.creatureDieValue,
    },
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
  const answer = yield {
    id: 'DP-WIZARD-FLIP',
    round: loop.round,
    hero: wizard.kind,
    ownerHero: ownerHero.kind,
    keptDice: [...keptFaces],
    die,
    diceRemaining,
    helmActive: helmActiveFor(ownerHero),
    roundProgress: roundProgressOf(loop),
    legalOptions,
  };
  expectId(answer, 'DP-WIZARD-FLIP');
  expectLegal(legalOptions, answer.value, 'DP-WIZARD-FLIP');
  loop.log.push(makeLogEntry(loop.round, answer, legalOptions));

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
    const answer = yield {
      id: 'DP-RUNESTONE',
      round: loop.round,
      hero: hero.kind,
      diceCount: ownDiceCount,
      helmActive: helmActiveFor(hero),
      roundProgress: roundProgressOf(loop),
      legalOptions,
    };
    expectId(answer, 'DP-RUNESTONE');
    expectLegal(legalOptions, answer.value, 'DP-RUNESTONE');
    loop.log.push(makeLogEntry(loop.round, answer, legalOptions));
    useBlackDie = answer.value === 'black-die';
  }

  const die: Die = useBlackDie ? 'black' : 'd6';
  const diceCount = useBlackDie ? 1 : ownDiceCount;

  const keptFaces: number[] = [];
  let diceRolled = 0;
  while (diceRolled < diceCount) {
    const [face, nextPrng] = rollDie(die, loop.prngState);
    loop.prngState = nextPrng;
    diceRolled += 1;
    const diceRemaining = diceCount - diceRolled;

    let keep = true;
    if (board.rollsOneAtATime && diceRemaining > 0) {
      const legalOptions: ArcherStopValue[] = ['stop', 'continue'];
      const answer = yield {
        id: 'DP-ARCHER-STOP',
        round: loop.round,
        hero: hero.kind,
        die: face,
        diceRolled,
        diceRemaining,
        roundProgress: roundProgressOf(loop),
        legalOptions,
      };
      expectId(answer, 'DP-ARCHER-STOP');
      expectLegal(legalOptions, answer.value, 'DP-ARCHER-STOP');
      loop.log.push(makeLogEntry(loop.round, answer, legalOptions));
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

function* runRound(loop: RoundLoopState): Generator<DecisionPoint, RoundResult, Answer> {
  const { round } = loop;

  // R1 — leave, then pay the hour (spec §5.4 R1, GAME_RULES.md §1.1, §2, §3)
  for (const hero of loop.heroes) {
    if (!hero.participating) continue;

    const effWp = effectiveWillpower(hero);
    const forced = effWp <= 0;
    const overtimeCost = hero.hours > 0 ? 0 : 2;
    const retreatOptions: RetreatValue[] = forced ? ['leave'] : ['stay', 'leave'];
    const retreatAnswer = yield {
      id: 'DP-RETREAT',
      round,
      hero: hero.kind,
      effectiveWillpower: effWp,
      overtimeCost,
      roundProgress: roundProgressOf(loop),
      legalOptions: retreatOptions,
    };
    expectId(retreatAnswer, 'DP-RETREAT');
    expectLegal(retreatOptions, retreatAnswer.value, 'DP-RETREAT');
    loop.log.push(makeLogEntry(round, retreatAnswer, retreatOptions));

    if (retreatAnswer.value === 'leave') {
      hero.participating = false;
      continue;
    }

    if (hero.hours > 0) {
      hero.hours -= 1;
    } else {
      const canPay = hero.overtime > 0 && effWp > 2;
      const overtimeOptions: OvertimeValue[] = canPay ? ['pay', 'withdraw'] : ['withdraw'];
      const overtimeAnswer = yield {
        id: 'DP-OVERTIME',
        round,
        hero: hero.kind,
        hoursLeft: hero.hours,
        overtimeLeft: hero.overtime,
        willpowerAfterCost: effWp - 2,
        roundProgress: roundProgressOf(loop),
        legalOptions: overtimeOptions,
      };
      expectId(overtimeAnswer, 'DP-OVERTIME');
      expectLegal(overtimeOptions, overtimeAnswer.value, 'DP-OVERTIME');
      loop.log.push(makeLogEntry(round, overtimeAnswer, overtimeOptions));

      if (overtimeAnswer.value === 'withdraw') {
        hero.participating = false;
      } else {
        hero.overtime -= 1;
        // Legality is gated on effective willpower (spec §5.7), so the cost has to come out the
        // same way a round loss does — buffer first (GAME_RULES.md: overtime may never take a
        // hero down to 0), or a large positive wpModifier with low currentWillpower would legally
        // pay and go negative.
        const bufferAbsorbs = Math.min(Math.max(0, hero.wpModifier), 2);
        hero.wpModifier -= bufferAbsorbs;
        hero.currentWillpower -= 2 - bufferAbsorbs;
      }
    }
  }

  // R2 — nobody left: withdrawal
  if (!loop.heroes.some((h) => h.participating)) {
    return {
      heroes: loop.heroes,
      creature: loop.creature,
      prngState: loop.prngState,
      log: loop.log,
      outcome: 'withdrawal',
      // Nobody rolled and the creature never got its turn, so this is an empty sheet by
      // construction — every `dieValue` here is `null`.
      roundProgress: roundProgressOf(loop),
    };
  }

  // R3 — each participating hero resolves his own roll
  const heroDieValues = loop.dieValues;
  for (const hero of loop.heroes) {
    if (!hero.participating) continue;

    const { faces } = yield* rollHeroRow(loop, hero);
    const helmActive = helmActiveFor(hero);
    const resolvedValue = resolveDieValue(faces, helmActive);

    let dieValue = resolvedValue;
    if (hero.items.brewPortions > 0) {
      const doubledValue = brewDoubledValue(faces);
      const highest = Math.max(...faces);
      const legalOptions: BrewValue[] = ['drink', 'decline'];
      const answer = yield {
        id: 'DP-BREW',
        round,
        hero: hero.kind,
        highestSingle: highest,
        resolvedValue,
        doubledValue,
        roundProgress: roundProgressOf(loop),
        legalOptions,
      };
      expectId(answer, 'DP-BREW');
      expectLegal(legalOptions, answer.value, 'DP-BREW');
      loop.log.push(makeLogEntry(round, answer, legalOptions));
      if (answer.value === 'drink') {
        dieValue = doubledValue;
        hero.items.brewPortions = (hero.items.brewPortions - 1) as 0 | 1 | 2;
      }
    }
    heroDieValues.set(hero.kind, dieValue);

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
      const answer = yield {
        id: 'DP-HERB',
        round,
        hero: hero.kind,
        availableTokens,
        roundProgress: roundProgressOf(loop),
        legalOptions,
      };
      expectId(answer, 'DP-HERB');
      expectLegal(legalOptions, answer.value, 'DP-HERB');
      loop.log.push(makeLogEntry(round, answer, legalOptions));
      if (answer.value.decision === 'use') {
        const token = hero.items.herbs[answer.value.tokenIndex];
        if (token === undefined) throw new Error('battle: herb token index out of range');
        hero.strModifier += token.bonus;
        hero.items.herbs.splice(answer.value.tokenIndex, 1);
      }
    }
  }

  // R4 — the creature rolls (GAME_RULES.md §1.3, §9); it always adds identical dice.
  const creatureEffWp = effectiveCreatureWillpower(loop.creature);
  const creatureDiceCount = diceCountForWillpower(loop.creature.dice, creatureEffWp);
  const creatureFaces: number[] = [];
  for (let i = 0; i < creatureDiceCount; i += 1) {
    const [face, nextPrng] = rollDie(loop.creature.dice.die, loop.prngState);
    loop.prngState = nextPrng;
    creatureFaces.push(face);
  }
  const creatureDieValue = resolveDieValue(creatureFaces, true);
  loop.creatureDieValue = creatureDieValue;
  const creatureBattleValue = creatureDieValue + loop.creature.strength + loop.creature.strModifier;

  // R5 — the collective battle value (GAME_RULES.md §1.2, §8)
  const participating = loop.heroes.filter((h) => h.participating);
  const allyBonus = (loop.allies.thorald ? 4 : 0) + (loop.allies.dwarves ? 4 : 0);
  const groupValue =
    participating.reduce(
      (sum, h) => sum + h.strength + h.strModifier + (heroDieValues.get(h.kind) ?? 0),
      0,
    ) + allyBonus;

  const diff = groupValue - creatureBattleValue;

  // R5b — the shield, reactive, once the loss is known (GAME_RULES.md §7.1)
  const shielded = new Set<HeroKind>();
  if (diff < 0) {
    const lossAmount = -diff;
    for (const hero of participating) {
      if (hero.items.shieldUses === 0) continue;
      const bufferAbsorbs = Math.max(0, hero.wpModifier);
      const remaining = Math.max(0, lossAmount - bufferAbsorbs);
      const wouldKnockOut = hero.currentWillpower - remaining <= 0;
      const legalOptions: ShieldValue[] = ['shield', 'no-shield'];
      const answer = yield {
        id: 'DP-SHIELD',
        round,
        hero: hero.kind,
        lossIfUnshielded: lossAmount,
        wouldKnockOut,
        roundProgress: roundProgressOf(loop),
        legalOptions,
      };
      expectId(answer, 'DP-SHIELD');
      expectLegal(legalOptions, answer.value, 'DP-SHIELD');
      loop.log.push(makeLogEntry(round, answer, legalOptions));
      if (answer.value === 'shield') {
        hero.items.shieldUses = (hero.items.shieldUses - 1) as 0 | 1 | 2;
        shielded.add(hero.kind);
      }
    }
  }

  // The round as played, captured here and not at the end: `R6`/`R7`/`RCLOSE` below are about to
  // spend the damage, knock heroes out and clear every modifier, and a sheet showing a finished
  // round wants the values that *produced* that result, not the aftermath of it (spec §10.2).
  const roundProgress = roundProgressOf(loop);

  // R6 — apply the loss (GAME_RULES.md §1 step 4)
  if (diff > 0) {
    loop.creature.health = {
      unit: 'willpower',
      current: (loop.creature.health as { unit: 'willpower'; current: number }).current - diff,
    };
  } else if (diff < 0) {
    const lossAmount = -diff;
    for (const hero of participating) {
      if (shielded.has(hero.kind)) continue;
      const bufferAbsorbs = Math.min(Math.max(0, hero.wpModifier), lossAmount);
      hero.wpModifier -= bufferAbsorbs;
      const remaining = lossAmount - bufferAbsorbs;
      hero.currentWillpower = Math.max(0, hero.currentWillpower - remaining);
    }
  }

  // R7 — knock-outs (GAME_RULES.md §4)
  for (const hero of loop.heroes) {
    if (!hero.participating) continue;
    if (hero.currentWillpower === 0) {
      hero.participating = false;
      hero.strength = Math.max(1, hero.strength - 1);
      hero.currentWillpower = 3;
    }
  }

  // R8 — creature death check
  const creatureDead =
    loop.creature.health.unit === 'willpower' && loop.creature.health.current <= 0;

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
  } else if (round >= SAFETY_ROUND_LIMIT) {
    outcome = 'aborted';
  }

  return {
    heroes: loop.heroes,
    creature: loop.creature,
    prngState: loop.prngState,
    log: loop.log,
    outcome,
    roundProgress,
  };
}

// ---------------------------------------------------------------------------
// step, reseed (spec §5.1, §5.11)
// ---------------------------------------------------------------------------

/**
 * One synchronous generator that suspends by returning. The engine is never `async` and never
 * imports `policy` — it asks by returning `{ kind: 'awaiting' }`, and who answers is the driver's
 * business.
 */
export function step(state: BattleState, answer?: Answer): StepResult {
  if (state.outcome !== null) {
    throw new Error('battle: step called on a battle that has already ended');
  }
  if (state.creature.health.unit !== 'willpower') {
    throw new Error('battle: only willpower creatures are supported until ticket 21 (the dragon)');
  }

  const round = state.round + 1;
  const loop: RoundLoopState = {
    heroes: structuredClone(state.heroes),
    creature: structuredClone(state.creature),
    allies: { ...state.allies },
    prngState: state.prngState,
    round,
    log: [],
    wizardFlipUsed: false,
    dieValues: new Map(),
    creatureDieValue: null,
  };
  const generator = runRound(loop);

  let cursor = generator.next();
  for (const priorAnswer of state.roundAnswers) {
    if (cursor.done) {
      throw new Error('battle: more recorded answers than decision points in this round');
    }
    cursor = generator.next(priorAnswer);
  }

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

  const result = cursor.value;
  const finalState: BattleState = {
    ...state,
    heroes: result.heroes,
    creature: result.creature,
    prngState: result.prngState,
    round,
    roundAnswers: [],
    log: [...state.log, ...result.log],
    outcome: result.outcome,
  };
  return result.outcome !== null
    ? { kind: 'done', state: finalState, roundProgress: result.roundProgress }
    : { kind: 'ready', state: finalState, roundProgress: result.roundProgress };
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
 * A fresh fight from this configuration (spec §5.11): a deep, independent copy with a new seed
 * and PRNG state, so fight *n* never inherits fight *n − 1*'s item uses. Re-draws the dragon
 * card order too, iff `dragonCardsPinned` is false.
 */
export function reseed(state: BattleState, seed: number): BattleState {
  const clone = structuredClone(state);
  clone.seed = seed;
  clone.prngState = createPrngState(seed);
  if (clone.creature.health.unit === 'lives' && !clone.creature.dragonCardsPinned) {
    const [dragonCards, nextPrngState] = shuffleDragonCardIds(clone.prngState);
    clone.creature.dragonCards = dragonCards;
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
]);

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
    schemaVersion: typeof record.schemaVersion === 'string' ? record.schemaVersion : SCHEMA_VERSION,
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
      dragonCards: dragonCards as CardId[],
    },
    setup:
      typeof record.setup === 'object' && record.setup !== null
        ? (record.setup as SetupInputs)
        : { difficulty: 'normal', playerCountOverride: null },
    policy:
      typeof record.policy === 'object' && record.policy !== null
        ? (record.policy as PolicySettings)
        : { itemsPolicy: 'auto', shieldThreshold: 5, brewThreshold: 3, strengthThreshold: 1 },
    log: Array.isArray(record.log) ? (record.log as LogEntry[]) : [],
    roundAnswers: Array.isArray(record.roundAnswers) ? (record.roundAnswers as Answer[]) : [],
  };

  return { state, warnings, readOnly };
}
