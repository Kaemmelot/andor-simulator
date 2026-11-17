// The entire public surface of `state` (spec §10) — the composition root. Everything outside this
// directory — meaning `ui/*` only, per the dependency matrix (spec §2.3) — imports `state` through
// this file; `app-state.svelte`, `bootstrap`, `run` and `settings` internals stay unreachable.

export type {
  AppState,
  AppStateOptions,
  RunStatus,
  Settings,
  Theme,
  WorkerError,
} from './app-state.svelte';
export { createAppState } from './app-state.svelte';

export { createDefaultBattleState } from './bootstrap';
export {
  DEFAULT_SETTINGS,
  SIDEBAR_WIDTH_REM,
  clampSidebarWidth,
  hydrateSettings,
} from './settings';

// `AppState.aggregate` is already typed `StoredAggregate | null` (from `storage`, which `ui` may
// not import directly, spec §2.3); re-exported here as a type only so `ui` can name the shape
// without a second, redundant dependency edge.
export type {
  BattleMode,
  HistoryEntry,
  HistorySummary,
  MarginalNote,
  RunRecord,
  StoredAggregate,
} from '../storage';
