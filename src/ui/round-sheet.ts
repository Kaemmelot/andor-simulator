/**
 * Pure logic behind the `play` mode round sheet (spec §10) — kept out of the component so the
 * default-answer and row-derivation rules are independently testable without mounting Svelte
 * (mirrors `track.ts` beside `Track.svelte`).
 *
 * `DecisionPoint.roundProgress` is carried by every variant (`battle.ts`), so a hero's resolved
 * `dieValue` never goes dark mid-round once it has landed. The creature's own committed value is
 * never exposed mid-round (spec §10.8's example shows `creature —` throughout for this reason).
 */

import {
  type Answer,
  type BattleState,
  type CardAnswer,
  type CardId,
  type DecisionPoint,
  type Die,
  type DieOverride,
  type HeroKind,
  type HeroState,
  type LogEntry,
  answersForRound,
  type RoundProgress,
  type StepResult,
  roundDecisions,
  step as engineStep,
} from '../engine';
import { m } from '../i18n';
import { formatSigned } from './format';

/** The blocking moments ticket 15 answers (spec §10.5): the archer's roll-again/stop is the only
 *  decision `play` ever pauses the sheet on. Every other id gets `defaultAnswerFor`'s default and
 *  is a row affordance the user may override later through its own control. */
export function isBlocking(point: DecisionPoint): boolean {
  // The card is the explicit proceed step, even for a section with nothing to choose (spec §9.2).
  return point.id === 'DP-ARCHER-STOP' || point.id === 'DP-CARD';
}

/** The default a `play` row auto-supplies for every non-blocking decision (spec §10.5): the
 *  table's *uneventful* choice — stay, pay, roll your own dice, decline the brew/herb/flip, no
 *  shield. Not the auto-policy: `play`'s defaults are fixed and never consult `policy`, so a round
 *  never quietly acts on the operator's behalf using auto's judgement — that stays `autopilot`'s
 *  alone (spec §10.11). Every row affordance the table actually wants stays reachable by answering
 *  again before the row moves on (spec §10.3's within-round replay).
 */
export function defaultAnswerFor(point: DecisionPoint): Answer {
  const human = { answerer: 'human' as const, rationale: { kind: 'human' as const } };
  switch (point.id) {
    case 'DP-RETREAT':
      return { id: 'DP-RETREAT', value: 'stay', ...human };
    case 'DP-OVERTIME':
      return { id: 'DP-OVERTIME', value: 'pay', ...human };
    case 'DP-RUNESTONE':
      return { id: 'DP-RUNESTONE', value: 'own-dice', ...human };
    case 'DP-WIZARD-FLIP':
      return { id: 'DP-WIZARD-FLIP', value: { decision: 'decline' }, ...human };
    case 'DP-BREW':
      return { id: 'DP-BREW', value: 'decline', ...human };
    case 'DP-HERB':
      return { id: 'DP-HERB', value: { decision: 'none' }, ...human };
    case 'DP-SHIELD':
      return { id: 'DP-SHIELD', value: 'no-shield', ...human };
    case 'DP-ARCHER-STOP':
    case 'DP-CARD':
      throw new Error(`round-sheet: ${point.id} always blocks and has no default`);
  }
}

/** Peeks the decision the round is currently paused on without answering it — a pure read through
 *  the engine's own `step`, never `AppState.step()` (which persists, invalidates the run, cancels
 *  an in-flight worker run — real side effects spec §11.8 ties to *every* call). `null` once the
 *  round has nothing left to decide (creature phase resolved, round `ready` or `done`), and `null`
 *  on a finished battle, which `battle.step` refuses to be called on at all — the sheet stays on
 *  screen after the last round, so it may not throw there. */
export function peekCurrentDecision(state: BattleState): DecisionPoint | null {
  if (state.outcome !== null) return null;
  const result = engineStep(state);
  return result.kind === 'awaiting' ? result.at : null;
}

export type RoundSheetRowState = 'not-started' | 'current' | 'left' | 'withdrawn' | 'done';

export interface RoundSheetHeroRow {
  hero: HeroKind;
  state: RoundSheetRowState;
  /** `null` until some decision point this round has exposed it (see module doc). */
  dieValue: number | null;
  strength: number;
  strModifier: number;
}

/** The row a decision point belongs to. `DP-WIZARD-FLIP.hero` is the *wizard* — the one
 *  answering — not the row whose dice are actually landing; every other variant's `hero` already
 *  is the row it belongs to. Without this, a flip offer mid-warrior's-roll would highlight the
 *  wizard's row instead of the warrior's (spec §10.5's "the live row carries `aria-current`"). */
function rowHeroOf(point: DecisionPoint): HeroKind | null {
  if (point.id === 'DP-CARD') return null; // the card is the group's, not a hero row's
  return point.id === 'DP-WIZARD-FLIP' ? point.ownerHero : point.hero;
}

/** One row per participating hero, in hero order, built from the round-start roster plus whatever
 *  the latest-seen `roundProgress` snapshot the round has yielded so far knows (spec §10.2).
 *  `leftHeroes`/`withdrawnHeroes` are the heroes the sheet has itself already answered `leave` /
 *  `withdraw` for this round — the engine drops a left hero from `roundProgress` entirely, which
 *  is indistinguishable from "hasn't rolled yet" without the sheet's own memory of which it was. */
export function buildRows(
  roundStartHeroes: readonly HeroState[],
  latestProgress: RoundProgress | null,
  currentDecision: DecisionPoint | null,
  leftHeroes: ReadonlySet<HeroKind>,
  withdrawnHeroes: ReadonlySet<HeroKind>,
): RoundSheetHeroRow[] {
  const currentHero = currentDecision === null ? null : rowHeroOf(currentDecision);
  return roundStartHeroes
    .filter((hero) => hero.participating)
    .map((hero): RoundSheetHeroRow => {
      const progress = latestProgress?.heroes.find((p) => p.hero === hero.kind) ?? null;
      const state: RoundSheetRowState = leftHeroes.has(hero.kind)
        ? 'left'
        : withdrawnHeroes.has(hero.kind)
          ? 'withdrawn'
          : currentHero === hero.kind
            ? 'current'
            : progress?.dieValue != null
              ? 'done'
              : 'not-started';
      return {
        hero: hero.kind,
        state,
        dieValue: progress?.dieValue ?? null,
        strength: progress?.strength ?? hero.strength,
        strModifier: progress?.strModifier ?? 0,
      };
    });
}

/** The latest index into `points` (`roundDecisions`' output) whose decision matches `predicate` —
 *  the latest because it is the one a row affordance almost always means (the wizard's latest flip
 *  offer, not his first), and reanswering it discards the least of what came after (spec §10.3). */
export function lastIndexMatching(
  points: readonly DecisionPoint[],
  predicate: (point: DecisionPoint) => boolean,
): number | null {
  for (let i = points.length - 1; i >= 0; i -= 1) {
    if (predicate(points[i]!)) return i;
  }
  return null;
}

export interface SheetMemory {
  leftHeroes: Set<HeroKind>;
  withdrawnHeroes: Set<HeroKind>;
  /** Heroes who paid an hour off the clock in `R1b` this round. */
  hoursPaid: Set<HeroKind>;
  /** Heroes who paid an *overtime* hour (and its 2 willpower) instead. */
  overtimePaid: Set<HeroKind>;
}

/** What this round's answer log already says about `R1` — who left (`DP-RETREAT`), who withdrew
 *  (`DP-OVERTIME`), and who paid which kind of hour (spec §10.6's head). Derived fresh from
 *  `battleState.roundAnswers` rather than kept as the sheet's own side-channel `$state`, because a
 *  within-round reanswer (spec §10.3/§10.4) can discard an earlier answer that a side-channel set
 *  would otherwise keep reporting after it no longer happened.
 *
 *  Paying the ordinary hour is not a decision point at all — `battle.ts`'s `R1b` just decrements
 *  the clock — so it is read off the `DP-RETREAT` the hero *did* answer: its `overtimeCost` is 0
 *  exactly when he still had an hour left, and 2 when the round is about to ask `DP-OVERTIME`
 *  instead. That keeps the head's hours line derived from the same replay everything else here is,
 *  with no second copy of `R1`'s rule.
 *
 *  `points` is `roundDecisions(battleState)`, passed in by a caller that already has it. */
export function sheetMemoryFromAnswers(
  battleState: BattleState,
  points: readonly DecisionPoint[] = roundDecisions(battleState),
): SheetMemory {
  const leftHeroes = new Set<HeroKind>();
  const withdrawnHeroes = new Set<HeroKind>();
  const hoursPaid = new Set<HeroKind>();
  const overtimePaid = new Set<HeroKind>();
  points.forEach((point, i) => {
    const answer = battleState.roundAnswers[i]!;
    if (answer.id === 'DP-RETREAT' && point.id === 'DP-RETREAT') {
      if (answer.value === 'leave') leftHeroes.add(point.hero);
      else if (point.overtimeCost === 0) hoursPaid.add(point.hero);
    }
    if (answer.id === 'DP-OVERTIME' && point.id === 'DP-OVERTIME') {
      if (answer.value === 'withdraw') withdrawnHeroes.add(point.hero);
      else overtimePaid.add(point.hero);
    }
  });
  return { leftHeroes, withdrawnHeroes, hoursPaid, overtimePaid };
}

/** The first row not yet resolved (spec §10.5's "current hero"): the target `advance()` (in
 *  `RoundSheet.svelte`) walks toward and stops at, in round-start hero order. `null` once every
 *  row is `done`/`left`/`withdrawn`. */
export function activeRowHero(rows: readonly RoundSheetHeroRow[]): HeroKind | null {
  const row = rows.find((r) => r.state === 'not-started' || r.state === 'current');
  return row?.hero ?? null;
}

/** Whether a row is past its turn this round — resolved, left or withdrawn. A missing row counts
 *  as resolved: there is nothing left to wait for on it. */
export function rowIsResolved(row: RoundSheetHeroRow | undefined): boolean {
  return row === undefined || (row.state !== 'current' && row.state !== 'not-started');
}

/** The live sheet's rows as of `point`, the decision the round is paused on. */
export function liveRows(battleState: BattleState, point: DecisionPoint): RoundSheetHeroRow[] {
  const memory = sheetMemoryFromAnswers(battleState);
  return buildRows(
    battleState.heroes,
    point.roundProgress,
    point,
    memory.leftHeroes,
    memory.withdrawnHeroes,
  );
}

/** A round has far fewer decisions than this (spec §10.7: ~15 dice a round); the bound only
 *  exists so a `stop` predicate that never becomes true cannot hang the tab. */
const MAX_AUTO_ANSWERS = 500;

/**
 * `Next`'s engine (spec §10.5): answers every non-blocking decision with `play`'s fixed default
 * through `step` until `stop` says the sheet has arrived, a blocking moment lands (the archer's
 * roll-again/stop), or the round commits. `stop` sees rows rebuilt after each answer rather than
 * the pending `point.hero`, because R1 (`DP-RETREAT`/`DP-OVERTIME`) runs for every hero before
 * anyone's dice — stopping on the pending hero changing would stop one full row short.
 *
 * Returns the progress of the decision it stopped on, or `null` if the round committed or had
 * nothing left to decide.
 */
export function pumpRound(
  battleState: BattleState,
  step: (answer: Answer) => StepResult,
  stop: (rows: RoundSheetHeroRow[]) => boolean,
): RoundProgress | null {
  let state = battleState;
  let point = peekCurrentDecision(state);
  for (let guard = 0; guard < MAX_AUTO_ANSWERS && point !== null; guard += 1) {
    if (isBlocking(point) || stop(liveRows(state, point))) return point.roundProgress;
    const result = step(defaultAnswerFor(point));
    if (result.kind !== 'awaiting') return null;
    state = result.state;
    point = result.at;
  }
  return point?.roundProgress ?? null;
}

/** A row's status cell: its battle value once resolved, otherwise what it is waiting on. */
export function rowStateLabel(row: RoundSheetHeroRow): string {
  switch (row.state) {
    case 'left':
      return m.round_sheet_left_status();
    case 'withdrawn':
      return m.round_sheet_withdrawn_status();
    case 'not-started':
      return m.round_sheet_not_started();
    case 'current':
      return m.round_sheet_rolling_next();
    case 'done':
      return String(heroRowValue(row) ?? 0);
  }
}

/** This round's temporary modifiers for `hero` (spec §10.6's "each hero's temporary modifier"),
 *  as the head and the log print them — `null` when both are 0. The round's own progress where it
 *  has any (a herb spent this round is already in `strModifier` there, captured before `RCLOSE`
 *  clears it), falling back to the round-start values a config edit put on him. */
export function modifierText(hero: HeroState, progress: RoundProgress | null): string | null {
  const fromProgress = progress?.heroes.find((p) => p.hero === hero.kind);
  const willpower = fromProgress?.wpModifier ?? hero.wpModifier;
  const strength = fromProgress?.strModifier ?? hero.strModifier;
  if (willpower === 0 && strength === 0) return null;
  return m.round_sheet_head_modifier({
    willpower: formatSigned(willpower),
    strength: formatSigned(strength),
  });
}

/** One hero row's battle value — strength, this round's strength modifier, and the die that
 *  landed. `null` until it has. */
export function heroRowValue(row: RoundSheetHeroRow): number | null {
  if (row.dieValue === null) return null;
  return row.strength + row.strModifier + row.dieValue;
}

/** The creature row (spec §10.2's last row) and the second half of the foot's committed line.
 *  `null` until `R4` has rolled, which is after every hero — so this is the em dash for most of
 *  the round, exactly as spec §10.8's example prints it. */
export function creatureRowValue(progress: RoundProgress | null): number | null {
  if (progress === null || progress.creature.dieValue === null) return null;
  return progress.creature.strength + progress.creature.strModifier + progress.creature.dieValue;
}

/** The foot's committed line (spec §10.8): sums only rows whose die has landed. `null` when
 *  nothing has landed yet, so the caller renders the em dash rather than a bare `0`. */
export function committedHeroesValue(
  rows: readonly RoundSheetHeroRow[],
  allyBonus: number,
): number | null {
  const landed = rows.filter((row) => row.dieValue !== null);
  if (landed.length === 0) return null;
  return landed.reduce((sum, row) => sum + (heroRowValue(row) ?? 0), 0) + allyBonus;
}

/** Which answer to re-give so that `hero`'s row becomes the live one again — spec §10.6's
 *  "tapping a hero's row makes it the current row", applied backwards to a row that has already
 *  resolved. `null` when there is no such answer, in which case the tap does nothing.
 *
 *  `roundAnswers` is monotone in "has this hero's die landed yet": `null` up to some index `j`,
 *  a value from there on. Re-giving answer `j - 1` — with the value it already had, so the replay
 *  up to that point is identical and only what came *after* is discarded (spec §10.3) — leaves the
 *  round paused on decision `j`, the last one at which his die had not yet landed.
 *
 *  For a hero whose row holds no decision of its own — no rune stone, brew, herb, flip or archer
 *  stop — decision `j` belongs to another row: a die is not a decision point, so the round reopens
 *  at the last decision before he rolled, as close as the engine's own order allows. */
export function rewindIndexForRow(battleState: BattleState, hero: HeroKind): number | null {
  const points = roundDecisions(battleState);
  for (let j = points.length - 1; j >= 0; j -= 1) {
    const landed = points[j]!.roundProgress.heroes.find((p) => p.hero === hero)?.dieValue ?? null;
    if (landed === null) return j >= 1 ? j - 1 : null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// The die train (ticket 16, spec §10.7)
// ---------------------------------------------------------------------------

/** The die train's chip domain: a d6 gets one chip per face; the large black die gets one per
 *  *value* — `6, 8, 10, 12` — not per physical face, because two of its six faces repeat a value
 *  (`6, 6, 8, 10, 10, 12`) and a chip is something the table chooses, not something the die lands
 *  on. Deliberately a fixed value set rather than the track's 1…20 scale — the two widgets take
 *  opposite ARIA roles for exactly this reason (spec §13.10). */
export function legalDieValues(die: Die): number[] {
  return die === 'd6' ? [1, 2, 3, 4, 5, 6] : [6, 8, 10, 12];
}

/** One die of the train. `natural` is what the app's own draw produced at this position, absent
 *  an override — read off the override's own `replacedValue` when one exists rather than the
 *  (now-overridden) face itself, so a die already overridden keeps showing what it *was* even
 *  after a second override replaces it again (spec §10.4's "restoring never re-derives it"). */
export interface DieTrainDie {
  /** Position in `BattleState.roundDieOverrides` — draw order, round-wide, not row-local. */
  drawIndex: number;
  die: Die;
  natural: number;
  /** The table's own choice, if this die already has one. */
  override: number | null;
}

/**
 * A resolved hero row's individual dice, for the die train's reveal (spec §10.7). `null` once his
 * row has not rolled at all yet — `RoundProgressHero.diceFacesStartIndex` is `null` exactly then.
 *
 * This reads a roll back rather than predicting one ahead of it: `battle.ts`'s `R1`-then-`R3`
 * structure means a later hero's own draw count is not knowable until the engine actually reaches
 * his turn (an earlier hero's rune-stone choice, decided *during* his own row, changes how many
 * draws precede everyone after him), so a genuine look-ahead would have to re-derive that ordering
 * rather than reuse it. Spec §10.7 itself reads this way too — the sheet "stops on every die with
 * the drawn value **pre-filled**," which is a die that has already landed, not one about to. The
 * archer is the one hero already exempt: `DP-ARCHER-STOP` genuinely pauses the engine before each
 * of his draws, so his current die is read straight off that live decision instead (in
 * `RoundSheet.svelte`, alongside its existing stop/continue control — there is no equivalent
 * "already landed" moment to wait for with him). The creature has no reveal at all: its whole row
 * rolls in one uninterrupted engine step, exactly why it shows `creature —` throughout the round
 * (spec §10.8) — overriding one of its dice is still possible by setting `roundDieOverrides`
 * directly, just not staged through this reveal.
 */
export function dieTrainReveal(
  roundProgress: RoundProgress,
  hero: HeroKind,
  roundDieOverrides: readonly (DieOverride | null)[],
): DieTrainDie[] | null {
  const progressHero = roundProgress.heroes.find((p) => p.hero === hero);
  if (
    progressHero === undefined ||
    progressHero.diceFacesStartIndex === null ||
    progressHero.diceFacesDie === null
  ) {
    return null;
  }
  return landedDice(
    progressHero.diceFaces,
    progressHero.diceFacesStartIndex,
    progressHero.diceFacesDie,
    roundDieOverrides,
  );
}

/** The creature's row as `dieTrainReveal` reads a hero's: `null` until it has rolled. */
export function creatureDieTrainReveal(
  roundProgress: RoundProgress,
  die: Die,
  roundDieOverrides: readonly (DieOverride | null)[],
): DieTrainDie[] | null {
  const { diceFaces, diceFacesStartIndex } = roundProgress.creature;
  return diceFacesStartIndex === null
    ? null
    : landedDice(diceFaces, diceFacesStartIndex, die, roundDieOverrides);
}

function landedDice(
  faces: readonly number[],
  start: number,
  die: Die,
  roundDieOverrides: readonly (DieOverride | null)[],
): DieTrainDie[] {
  return faces.map((face, i) => {
    const drawIndex = start + i;
    const override = roundDieOverrides[drawIndex] ?? null;
    return {
      drawIndex,
      die,
      natural: override !== null ? override.replacedValue : face,
      override: override !== null ? override.value : null,
    };
  });
}

/**
 * The `roundDieOverrides` array to hand `onEditBattleState` after the table sets or clears one
 * die's value (spec §10.4) — grown, never shrunk, to at least `drawIndex + 1` long, so an override
 * three dice ahead of the last-set one still lands at the right position. Clearing (`value: null`)
 * writes a `null` hole back rather than removing the tail, keeping every other index in place.
 */
export function withDieOverride(
  battleState: BattleState,
  drawIndex: number,
  value: number | null,
  replacedValue: number,
): (DieOverride | null)[] {
  const next = [...battleState.roundDieOverrides];
  while (next.length <= drawIndex) next.push(null);
  next[drawIndex] = value === null ? null : { value, replacedValue };
  return next;
}

/**
 * What a chip tap or number key means for `roundDieOverrides` (spec §10.4/§10.7): choosing the
 * die's own `natural` value is the skip — `Enter`/`Space` on the pre-filled chip — and clears any
 * override back to a hole rather than storing a redundant one, exactly `withDieOverride`'s own
 * contract. The one call site both the die train's reveal (`chooseTrainDie`) and the archer's live
 * control share, so the "is this actually a replacement" ternary is written once.
 */
export function chooseDie(
  battleState: BattleState,
  drawIndex: number,
  natural: number,
  value: number,
): (DieOverride | null)[] {
  return withDieOverride(battleState, drawIndex, value === natural ? null : value, natural);
}

// ---------------------------------------------------------------------------
// The log is the sheets (ticket 17, spec §10.12)
// ---------------------------------------------------------------------------

/** A round the engine has already committed, reconstructed rather than held on screen —
 *  `RoundSheet.svelte`'s own `submit()` builds one directly from a `StepResult` for the round it
 *  just finished; `frozenRoundFrom` below rebuilds the same shape for any *earlier* round from the
 *  log alone, which is what makes the log a list of these rather than a second rendering. */
export interface FrozenRound {
  round: number;
  rows: RoundSheetHeroRow[];
  progress: RoundProgress;
  memory: SheetMemory;
  /** That round's starting roster — the head reads participation and hours off it. */
  heroes: HeroState[];
  /** The rows the auto-policy answered something for (spec §10.11). */
  policyHeroes: Set<HeroKind>;
  /** The dragon card this round resolved, `null` for any other creature. */
  card: CardResolution | null;
}

/** What a dragon round's card did, read back from the round's own point and answer. */
export interface CardResolution {
  point: Extract<DecisionPoint, { id: 'DP-CARD' }>;
  answer: CardAnswer;
}

export function cardResolutionOf(
  points: readonly DecisionPoint[],
  answers: readonly Answer[],
): CardResolution | null {
  const index = points.findIndex((point) => point.id === 'DP-CARD');
  const point = points[index];
  const answer = answers[index];
  if (point?.id !== 'DP-CARD' || answer?.id !== 'DP-CARD') return null;
  return { point, answer: answer.value };
}

/** The rows whose answers this round came from the auto-policy rather than the operator — what
 *  `autopilot`'s "the policy chose this" note reads. */
export function policyChosenHeroes(
  state: BattleState,
  points: readonly DecisionPoint[] = roundDecisions(state),
): Set<HeroKind> {
  const heroes = new Set<HeroKind>();
  points.forEach((point, i) => {
    const hero = rowHeroOf(point);
    if (hero !== null && state.roundAnswers[i]?.answerer === 'auto') heroes.add(hero);
  });
  return heroes;
}

/**
 * Rebuilds an already-committed round's sheet from `startState` — the round-boundary snapshot
 * taken right before it began (`AppState.snapshots`) — and its own slice of the permanent log,
 * by replaying it through the engine exactly as `AppState.step` does. This
 * is the entire mechanism behind "no second rendering" (spec §10.12): a past round's rows, foot
 * and head all come from the same `buildRows`/`sheetMemoryFromAnswers` the live sheet uses,
 * never a separately maintained summary.
 */
export function frozenRoundFrom(
  startState: BattleState,
  round: number,
  log: readonly LogEntry[],
): FrozenRound {
  const answers = answersForRound(log, round);
  // `step` replays every given answer in one pass, so this is the whole round at once.
  const result = engineStep({ ...startState, roundAnswers: answers });
  if (result.kind === 'awaiting') {
    throw new Error(`round-sheet: round ${round} did not resolve from its own logged answers`);
  }
  const replayed = { ...startState, roundAnswers: answers };
  const points = roundDecisions(replayed);
  const memory = sheetMemoryFromAnswers(replayed, points);
  return {
    round,
    rows: buildRows(
      startState.heroes,
      result.roundProgress,
      null,
      memory.leftHeroes,
      memory.withdrawnHeroes,
    ),
    progress: result.roundProgress,
    memory,
    heroes: startState.heroes,
    policyHeroes: policyChosenHeroes(replayed, points),
    card: cardResolutionOf(points, answers),
  };
}

/**
 * Which round numbers belong in the log right now (spec §10.12): every round the engine has
 * committed, except one still being held on screen awaiting `Apply` — that one is still "the
 * current sheet", not yet history. Once the battle has ended there is no such holdout (spec
 * §10.13: the outcome block takes the current-sheet slot instead), so the just-finished round
 * joins the log immediately. Descending — the most recently applied round sits right below the
 * current sheet, the oldest at the foot — so reviewing what just happened never means scrolling
 * past the whole fight first.
 */
export function completedRoundNumbers(battleState: BattleState, awaitingApply: boolean): number[] {
  const through =
    battleState.outcome !== null || !awaitingApply ? battleState.round : battleState.round - 1;
  const rounds: number[] = [];
  for (let round = through; round >= 1; round -= 1) rounds.push(round);
  return rounds;
}

/**
 * The stack after the table turns over a card other than the one the app dealt (spec §9.4: a card
 * draw is an override on the same terms as a die). The drawn card and the app's guess trade
 * places, so the stack keeps its cards and only the order the table contradicted changes.
 */
export function withDrawnCard(stack: readonly CardId[], drawn: CardId): CardId[] {
  const at = stack.indexOf(drawn);
  const next = [...stack];
  const top = next[0];
  if (at <= 0 || top === undefined) return next;
  next[0] = drawn;
  next[at] = top;
  return next;
}
