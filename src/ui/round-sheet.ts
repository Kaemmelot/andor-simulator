/**
 * Pure logic behind the `play` mode round sheet (spec §10) — kept out of the component so the
 * default-answer and row-derivation rules are independently testable without mounting Svelte
 * (mirrors `track.ts` beside `Track.svelte`).
 *
 * `DecisionPoint.roundProgress` is carried by every variant (`battle.ts`), so a hero's resolved
 * `dieValue` never goes dark mid-round once it has landed — whichever decision the round is
 * currently paused on always carries the round's latest known progress. The creature's own
 * committed value is still never exposed mid-round (nothing here tries to guess at it; spec
 * §10.8's own example shows `creature —` throughout for exactly this reason).
 *
 * `findAnswerIndex`/`sheetMemoryFromAnswers` are what makes a row affordance "tappable whenever"
 * (spec §10.3/§10.4/§10.5): they recover which index in `roundAnswers` a given hero's decision
 * lives at (a `LogEntry` alone carries no `hero` field), so `RoundSheet.svelte` can call
 * `AppState.step(answer, at)` to reanswer it — the round then genuinely recomputes from that point
 * rather than being patched, since `AppState.step` truncates `roundAnswers` and lets `battle.ts`'s
 * own replay (spec §5.2) do the rest.
 *
 * `dieTrainReveal` (ticket 16, spec §10.7) reads a row's individual dice back off
 * `RoundProgressHero.diceFaces` — it never predicts a draw ahead of the engine, only presents one
 * already made:
 * `battle.ts`'s R1-then-R3 structure means a later hero's dice count cannot be known until the
 * engine actually reaches his own roll (an earlier hero's rune-stone choice, decided interleaved
 * with his row, changes how many draws precede everyone after him), so a genuine look-ahead would
 * have to duplicate that ordering rather than reuse it. The "wait" the die train's toggle promises
 * is therefore in *revealing* an already-rolled row one die at a time, not in delaying the roll —
 * spec §10.7's own wording is exactly this: the sheet "stops on every die with the drawn value
 * pre-filled," not before it is drawn. The archer is the one hero already exempt from this, because
 * `DP-ARCHER-STOP` genuinely does pause the engine before each of his draws.
 */

import {
  type Answer,
  type BattleState,
  type DecisionPoint,
  type Die,
  type DieOverride,
  type HeroKind,
  type HeroState,
  type LogEntry,
  type RoundProgress,
  step as engineStep,
} from '../engine';

/** The blocking moments ticket 15 answers (spec §10.5): the archer's roll-again/stop is the only
 *  decision `play` ever pauses the sheet on. Every other id gets `defaultAnswerFor`'s default and
 *  is a row affordance the user may override later through its own control. */
export function isBlocking(point: DecisionPoint): boolean {
  return point.id === 'DP-ARCHER-STOP';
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
      throw new Error('round-sheet: DP-ARCHER-STOP always blocks and has no default');
  }
}

/** Peeks the decision the round is currently paused on without answering it — a pure read through
 *  the engine's own `step`, never `AppState.step()` (which persists, invalidates the run, cancels
 *  an in-flight worker run — real side effects spec §11.8 ties to *every* call). `null` once the
 *  round has nothing left to decide (creature phase resolved, round `ready` or `done`), and `null`
 *  on a finished battle, which `battle.step` refuses to be called on at all — the sheet stays on
 *  screen after the last round (its outcome block is ticket 17), so it may not throw there. */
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
function rowHeroOf(point: DecisionPoint): HeroKind {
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

/** Finds the latest index into `roundAnswers` (and `pendingAnswers`, which mirrors it 1:1 —
 *  `AppState.step` grows both together) whose decision matches `predicate`, by replaying the
 *  round from its start. `LogEntry` carries no `hero` field, so recovering "which index was hero
 *  X's `DP-RUNESTONE`" means re-asking the engine what each position's decision actually was —
 *  the only way a row affordance can be "tappable whenever" (spec §10.5) is to find its own
 *  answer back in the sequence before reanswering it via `AppState.step(answer, at)`. Searches
 *  from the end because the most recent matching decision is the one a row affordance almost
 *  always means (e.g. the wizard's latest flip offer, not his first) and because reanswering it
 *  discards the least — `at`'s "everything after is discarded" (spec §10.3) is unavoidable, but
 *  the latest match minimises what it throws away. `O(n²)` in the round's answer count, which
 *  stays small (spec §10.7: ~15 dice a round). */
export function findAnswerIndex(
  battleState: BattleState,
  predicate: (point: DecisionPoint) => boolean,
): number | null {
  for (let i = battleState.roundAnswers.length - 1; i >= 0; i -= 1) {
    const truncated: BattleState = {
      ...battleState,
      roundAnswers: battleState.roundAnswers.slice(0, i),
    };
    const peeked = engineStep(truncated);
    if (peeked.kind === 'awaiting' && predicate(peeked.at)) return i;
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
 *  with no second copy of `R1`'s rule. */
export function sheetMemoryFromAnswers(battleState: BattleState): SheetMemory {
  const leftHeroes = new Set<HeroKind>();
  const withdrawnHeroes = new Set<HeroKind>();
  const hoursPaid = new Set<HeroKind>();
  const overtimePaid = new Set<HeroKind>();
  for (let i = 0; i < battleState.roundAnswers.length; i += 1) {
    const answer = battleState.roundAnswers[i];
    if (answer === undefined) continue;
    if (answer.id !== 'DP-RETREAT' && answer.id !== 'DP-OVERTIME') continue;
    const truncated: BattleState = {
      ...battleState,
      roundAnswers: battleState.roundAnswers.slice(0, i),
    };
    const peeked = engineStep(truncated);
    // Unreachable: a valid index always has a decision behind it.
    if (peeked.kind !== 'awaiting') continue;
    const point = peeked.at;
    if (answer.id === 'DP-RETREAT' && point.id === 'DP-RETREAT') {
      if (answer.value === 'leave') leftHeroes.add(point.hero);
      else if (point.overtimeCost === 0) hoursPaid.add(point.hero);
    }
    if (answer.id === 'DP-OVERTIME' && point.id === 'DP-OVERTIME') {
      if (answer.value === 'withdraw') withdrawnHeroes.add(point.hero);
      else overtimePaid.add(point.hero);
    }
  }
  return { leftHeroes, withdrawnHeroes, hoursPaid, overtimePaid };
}

/** The first row not yet resolved (spec §10.5's "current hero"): the target `advance()` (in
 *  `RoundSheet.svelte`) walks toward and stops at, in round-start hero order. `null` once every
 *  row is `done`/`left`/`withdrawn`. */
export function activeRowHero(rows: readonly RoundSheetHeroRow[]): HeroKind | null {
  const row = rows.find((r) => r.state === 'not-started' || r.state === 'current');
  return row?.hero ?? null;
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
 *  stop — decision `j` belongs to another row, because a die with nothing to decide about it is
 *  not separately addressable until ticket 16 gives every die its own step. The round still
 *  genuinely reopens at a point before he rolled, which is as close as the engine's own order
 *  allows anyone to get. */
export function rewindIndexForRow(battleState: BattleState, hero: HeroKind): number | null {
  const dieHasLandedAt = (index: number): boolean => {
    const truncated: BattleState = {
      ...battleState,
      roundAnswers: battleState.roundAnswers.slice(0, index),
    };
    const peeked = engineStep(truncated);
    // Unreachable for an in-range index: a valid one always has a decision behind it.
    if (peeked.kind !== 'awaiting') return true;
    return (peeked.at.roundProgress.heroes.find((p) => p.hero === hero)?.dieValue ?? null) !== null;
  };
  for (let j = battleState.roundAnswers.length - 1; j >= 0; j -= 1) {
    if (!dieHasLandedAt(j)) return j >= 1 ? j - 1 : null;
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
  const start = progressHero.diceFacesStartIndex;
  const die = progressHero.diceFacesDie;
  return progressHero.diceFaces.map((face, i) => {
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

/**
 * Rebuilds an already-committed round's sheet from `startState` — the round-boundary snapshot
 * taken right before it began (`AppState.snapshots`) — and its own slice of the permanent log,
 * by replaying it through the engine exactly as `AppState.step` does one answer at a time. This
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
  let result = engineStep(startState);
  for (const answer of answers) {
    if (result.kind !== 'awaiting') break;
    result = engineStep(result.state, answer);
  }
  if (result.kind === 'awaiting') {
    throw new Error(`round-sheet: round ${round} did not resolve from its own logged answers`);
  }
  const memory = sheetMemoryFromAnswers({ ...startState, roundAnswers: answers });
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
