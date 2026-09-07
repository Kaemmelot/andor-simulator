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
 * Deferred to ticket 16 (die train and overrides): individual die *faces* and PRNG-value
 * overrides — this module only ever works with a hero's *resolved* total.
 */

import {
  type Answer,
  type BattleState,
  type DecisionPoint,
  type HeroKind,
  type HeroState,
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
 *  round has nothing left to decide (creature phase resolved, round `ready` or `done`). */
export function peekCurrentDecision(state: BattleState): DecisionPoint | null {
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

/** Which heroes this round's answer log already has `leave` (`DP-RETREAT`) or `withdraw`
 *  (`DP-OVERTIME`) for — derived fresh from `battleState.roundAnswers` rather than kept as the
 *  sheet's own side-channel `$state`, because a within-round reanswer (spec §10.3/§10.4) can
 *  discard an earlier leave/withdraw that a side-channel set would otherwise keep reporting after
 *  it no longer happened. `buildRows`'s `leftHeroes`/`withdrawnHeroes` want exactly this. */
export function sheetMemoryFromAnswers(battleState: BattleState): {
  leftHeroes: Set<HeroKind>;
  withdrawnHeroes: Set<HeroKind>;
} {
  const leftHeroes = new Set<HeroKind>();
  const withdrawnHeroes = new Set<HeroKind>();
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
    if (answer.id === 'DP-RETREAT' && answer.value === 'leave') leftHeroes.add(peeked.at.hero);
    if (answer.id === 'DP-OVERTIME' && answer.value === 'withdraw') {
      withdrawnHeroes.add(peeked.at.hero);
    }
  }
  return { leftHeroes, withdrawnHeroes };
}

/** The first row not yet resolved (spec §10.5's "current hero"): the target `advance()` (in
 *  `RoundSheet.svelte`) walks toward and stops at, in round-start hero order. `null` once every
 *  row is `done`/`left`/`withdrawn`. */
export function activeRowHero(rows: readonly RoundSheetHeroRow[]): HeroKind | null {
  const row = rows.find((r) => r.state === 'not-started' || r.state === 'current');
  return row?.hero ?? null;
}

/** The foot's committed line (spec §10.8): sums only rows whose die has landed. `null` when
 *  nothing has landed yet, so the caller renders the em dash rather than a bare `0`. */
export function committedHeroesValue(
  rows: readonly RoundSheetHeroRow[],
  allyBonus: number,
): number | null {
  const landed = rows.filter((row) => row.dieValue !== null);
  if (landed.length === 0) return null;
  return (
    landed.reduce((sum, row) => sum + row.strength + row.strModifier + (row.dieValue ?? 0), 0) +
    allyBonus
  );
}
