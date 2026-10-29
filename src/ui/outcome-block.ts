/**
 * Pure logic behind the outcome block (spec §10.13, ticket 17) — kept out of Svelte for the same
 * reason `round-sheet.ts` is: the numbers a finished fight's summary needs are a small, testable
 * derivation from two `BattleState`s, not something worth mounting a component to check.
 */

import { type BattleOutcome, type BattleState, type HeroKind } from '../engine';

export interface HeroOutcomeRow {
  hero: HeroKind;
  willpower: number;
  strength: number;
  /**
   * Read off the exact value `battle.ts`'s own knock-out step (`R7`) forces: `currentWillpower`
   * restored to 3 on a hero who started the fight and is no longer `participating`. A hero who
   * instead left or withdrew is also non-participating, but keeps whatever willpower he actually
   * had at the time; a benched hero never started at all.
   *
   * shortcut: a hero who left at exactly 3 willpower reads as knocked out, because the engine
   * records no "why" flag — have `battle.ts`'s `R7` record knock-outs if that ever matters.
   */
  knockedOut: boolean;
}

export interface FightOutcomeSummary {
  outcome: BattleOutcome;
  heroes: HeroOutcomeRow[];
  /** Total across every hero, win or lose, spent or not — an ordinary hour and an overtime hour
   *  both come straight out of `HeroState.hours`/`overtime` (spec §5.4's `R1b`). */
  hoursSpent: number;
  overtimeSpent: number;
}

/**
 * Summarises a finished battle for the outcome block: what happened, each hero's final
 * willpower and strength — showing a knocked-out hero *as* one, not as numbers nobody
 * recognises — and the party's total hours and overtime spent this fight.
 *
 * `fightStartState` is the fight's own round-0 configuration (`AppState.snapshots[0]`), read for
 * its heroes' starting `hours`/`overtime` only — every other field of it is irrelevant here.
 */
export function summarizeOutcome(
  finalState: BattleState,
  fightStartState: BattleState,
): FightOutcomeSummary {
  if (finalState.outcome === null) {
    throw new Error('outcome-block: summarizeOutcome called on a battle with no outcome');
  }
  const startByKind = new Map(fightStartState.heroes.map((hero) => [hero.kind, hero]));

  let hoursSpent = 0;
  let overtimeSpent = 0;
  const heroes: HeroOutcomeRow[] = finalState.heroes.map((hero) => {
    const start = startByKind.get(hero.kind);
    if (start !== undefined) {
      hoursSpent += start.hours - hero.hours;
      overtimeSpent += start.overtime - hero.overtime;
    }
    return {
      hero: hero.kind,
      willpower: hero.currentWillpower,
      strength: hero.strength,
      knockedOut:
        start?.participating === true && !hero.participating && hero.currentWillpower === 3,
    };
  });

  return { outcome: finalState.outcome, heroes, hoursSpent, overtimeSpent };
}
