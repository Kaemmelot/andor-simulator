// Bridges the persisted, wire-shaped `StoredAggregate` (spec §8.5, §14.4) to `stats.Report` (spec
// §8.6) — the one reshape the rail needs and `state` has no reason to own, since `stats.summarize`
// is already on `ui`'s side of the dependency matrix (spec §2.3: `ui` may import `stats` and
// `engine` via their own `index.ts`).

import type { HeroKind, HeroState } from '../engine';
import type { StoredAggregate } from '../state';
import {
  type Aggregate,
  type Estimate,
  type Report,
  EMPTY_WELFORD,
  meanEstimate,
  summarize,
  updateWelford,
} from '../stats';

/** `StoredAggregate` restates `Aggregate` field-for-field (see `storage/types.ts`'s own comment)
 *  except for the one renamed field and the provenance (`appVersion`, `staleness`) `stats` never
 *  asks about. */
function toAggregate(stored: StoredAggregate): Aggregate {
  return {
    fights: stored.fightsRun,
    outcomeCounts: stored.outcomeCounts,
    heroes: stored.heroes,
    itemLossFights: stored.itemLossFights,
    roundHistogram: stored.roundHistogram,
    firstFightIndex: stored.firstFightIndex,
  };
}

/** `summarize`'s `startingStrength` argument (spec §8.1.2's floor-to-0 rule), read off whichever
 *  hero list produced the run — `odds`'s config, or the live `battleState` for `autopilot`. */
export function startingStrengthByKind(heroes: readonly HeroState[]): Record<HeroKind, number> {
  return Object.fromEntries(heroes.map((hero) => [hero.kind, hero.strength])) as Record<
    HeroKind,
    number
  >;
}

export function toReport(stored: StoredAggregate, heroes: readonly HeroState[]): Report {
  return summarize(toAggregate(stored), startingStrengthByKind(heroes));
}

/** Tier 2's "mean rounds" (spec §8.6) — not a field `stats.Report` carries, since it is exact,
 *  not sampled: every finished fight's round count is known, so it is recovered from
 *  `roundHistogram` rather than the worker growing a second Welford accumulator for it. Folded
 *  through the same `updateWelford`/`meanEstimate` pair as the willpower mean, so it inherits the
 *  same `n < MIN_SAMPLES_FOR_MEAN` guard (spec §8.2) rather than a second, hand-rolled one. */
export function meanRoundsEstimate(roundHistogram: readonly number[]): Estimate | null {
  let state = EMPTY_WELFORD;
  roundHistogram.forEach((count, index) => {
    const rounds = index + 1;
    for (let i = 0; i < count; i += 1) {
      state = updateWelford(state, rounds);
    }
  });
  return meanEstimate(state);
}
