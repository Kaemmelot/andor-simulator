/**
 * Pure logic behind the `play` mode round sheet (spec §10) — kept out of the component so the
 * default-answer and row-derivation rules are independently testable without mounting Svelte
 * (mirrors `track.ts` beside `Track.svelte`).
 *
 * Deferred to ticket 16 (die train and overrides): individual die faces and die-value overrides.
 * The engine never surfaces a die's face at all, and only surfaces a hero's *resolved* value at
 * the moments a decision point carrying `roundProgress` happens to fire (`DP-WIZARD-FLIP`,
 * `DP-BREW`, `DP-HERB`). This module works with exactly that — a hero whose row never triggers one
 * of those three during a given round shows `dieValue: null` until the round ends, same as the
 * creature's row does for the whole round (spec §10.8's own example already shows `creature —`
 * throughout, so this is not a new gap ticket 15 introduces, just one it doesn't get to close for
 * every hero). Ticket 16's die-train yields a decision point per die, which will close it.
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
  const currentHero = currentDecision?.hero ?? null;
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
