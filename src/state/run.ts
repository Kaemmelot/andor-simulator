// Pure helpers around one run of the worker (spec §11, §12) — kept free of runes so they are
// unit-testable without a Svelte component context.

import { AUTO_RUN_FLOOR_FIGHTS, AUTO_RUN_MAX_FIGHTS } from '../config';
import type { Aggregate } from '../stats';
import type { Stopping } from '../protocol';
import type { StoredAggregate } from '../storage';
import type { Settings } from './settings';

/** A manual Run's stopping rule (spec §12.1) — a fight count, no precision target, no time limit. */
export function manualStopping(settings: Pick<Settings, 'manualFightCount'>): Stopping {
  return { kind: 'fixed', fightCap: settings.manualFightCount };
}

/** An auto-run's stopping rule (spec §12.1, §12.2) — never a fight count (spec §12.5). `0` on the
 *  time-budget setting means "no limit", carried across the wire as `null`. */
export function autoRunStopping(
  settings: Pick<Settings, 'autoRunPrecision' | 'timeBudgetMs'>,
): Stopping {
  return {
    kind: 'adaptive',
    targetHalfWidth: settings.autoRunPrecision,
    floorFights: AUTO_RUN_FLOOR_FIGHTS,
    maxFights: AUTO_RUN_MAX_FIGHTS,
    timeBudgetMs: settings.timeBudgetMs === 0 ? null : settings.timeBudgetMs,
  };
}

/** Reshapes a worker `Aggregate` into the persisted, numbers-only `StoredAggregate` (spec §8.5,
 *  §14.4) — `staleness` and `appVersion` are provenance the aggregate itself does not carry. */
export function toStoredAggregate(
  aggregate: Aggregate,
  appVersion: string,
  staleness: StoredAggregate['staleness'],
): StoredAggregate {
  return {
    appVersion,
    staleness,
    fightsRun: aggregate.fights,
    outcomeCounts: aggregate.outcomeCounts,
    heroes: aggregate.heroes.map((hero) => ({
      kind: hero.kind,
      knockOuts: hero.knockOuts,
      willpower: hero.willpower,
    })),
    itemLossFights: aggregate.itemLossFights,
    roundHistogram: aggregate.roundHistogram,
    firstFightIndex: aggregate.firstFightIndex,
  };
}
