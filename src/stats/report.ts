// Turns an `Aggregate`'s raw counts into the numbers spec §8.1 actually asks for — every
// proportion a Wilson estimate (spec §8.2), the one mean a Welford estimate, everything else a
// plain number. Still numbers only (spec §8.5): no formatting, no i18n, no rounding.

import type { HeroKind } from '../engine';
import { type Aggregate, OUTCOMES } from './aggregate';
import { type Estimate, meanEstimate, wilsonEstimate } from './interval';

export interface HeroReport {
  kind: HeroKind;
  knockOutChance: Estimate;
  /** `null` below `MIN_SAMPLES_FOR_MEAN` survived fights — the caller renders `—` (spec §8.2). */
  willpowerLeftIfSurvived: Estimate | null;
  /** `P(knock-out)`, floored to 0 for a hero whose `startingStrength` is already 1 (spec §8.1.2):
   *  there is no strength left to lose, so the estimate is a certainty, not a sample. */
  expectedStrengthLoss: Estimate;
}

export interface Report {
  fights: number;
  /** Strictly `creature-defeated` (spec §8.1.1) — never combined with `heroes-defeated` or
   *  `withdrawal`. */
  winChance: Estimate;
  outcomeShares: Record<(typeof OUTCOMES)[number], Estimate>;
  heroes: HeroReport[];
  /** Dragon fights only; meaningless (but still a real number) otherwise (spec §8.1.4). */
  itemLossChance: Estimate;
  roundHistogram: number[];
  firstFightIndex: Aggregate['firstFightIndex'];
}

/**
 * `startingStrength` is constant across every fight in a run (the same configuration reseeded
 * per fight), so it is supplied once here rather than carried per fight in `FightResult`.
 */
export function summarize(
  aggregate: Aggregate,
  startingStrength: Record<HeroKind, number>,
): Report {
  const outcomeShares = Object.fromEntries(
    OUTCOMES.map((outcome) => [
      outcome,
      wilsonEstimate(aggregate.outcomeCounts[outcome], aggregate.fights),
    ]),
  ) as Record<(typeof OUTCOMES)[number], Estimate>;

  const heroes: HeroReport[] = aggregate.heroes.map((hero) => {
    const knockOutChance = wilsonEstimate(hero.knockOuts, aggregate.fights);
    return {
      kind: hero.kind,
      knockOutChance,
      willpowerLeftIfSurvived: meanEstimate(hero.willpower),
      expectedStrengthLoss:
        startingStrength[hero.kind] <= 1 ? { value: 0, halfWidth: 0 } : knockOutChance,
    };
  });

  return {
    fights: aggregate.fights,
    winChance: outcomeShares['creature-defeated'],
    outcomeShares,
    heroes,
    itemLossChance: wilsonEstimate(aggregate.itemLossFights, aggregate.fights),
    roundHistogram: aggregate.roundHistogram,
    firstFightIndex: aggregate.firstFightIndex,
  };
}
