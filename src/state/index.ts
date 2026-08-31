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
export { DEFAULT_SETTINGS, hydrateSettings } from './settings';
