/**
 * Every tunable in one file, imported directly — not settings records, not environment
 * variables, not runtime-overridable.
 *
 * Two blocks:
 * - The **fixed** block is read by code; no user can ever change it.
 * - The **`DEFAULT_*`** block supplies only the *initial* value of something the user then owns
 *   (a settings record, or a field in the battle state), so changing a default here never alters
 *   an existing battle or an existing preference.
 *
 * This module imports nothing — it is the leaf of the dependency graph (see the dependency
 * matrix, spec §2.3).
 */

// ---------------------------------------------------------------------------
// Fixed block — read by code, never user-editable.
// ---------------------------------------------------------------------------

// Persistence
export const AUTOSAVE_KEEP = 100;
export const STORAGE_WARN_FRACTION = 0.8;
/** How long `createAppState` waits for IndexedDB before booting on an in-memory store instead
 *  (spec §14.10). Generous on purpose: losing this race costs a session's persistence, while not
 *  having the bound at all costs the whole app — a browser that never answers `indexedDB.open`
 *  (a private window, the headless render harness) otherwise hangs on the loading message. */
export const STORAGE_OPEN_TIMEOUT_MS = 3_000;
/** How long the "updated in another tab" note stays up (spec §14.8's "brief"). */
export const UPDATED_ELSEWHERE_NOTE_MS = 4_000;
/** At most one service-worker update check per this long (spec §15.3): startup and returning to
 *  the foreground only, never a timer. */
export const UPDATE_CHECK_INTERVAL_MS = 15 * 60_000;

// Worker protocol
export const STREAM_INTERVAL_MS = 100;
export const CANCEL_CHECK_FIGHTS = 64;
// A bug backstop, never the normal path (spec §11.4): cancellation is cooperative and a batch is
// microseconds to low milliseconds, so this only ever fires against a worker that has stopped
// yielding entirely.
export const CANCEL_ACK_TIMEOUT_MS = 5_000;

// Domain
export const SAFETY_ROUND_LIMIT = 20;

// Statistics
export const CONFIDENCE_LEVEL = 0.95;
export const MIN_SAMPLES_FOR_MEAN = 30; // below this the conditional mean renders '—'
export const ROUND_HISTOGRAM_BINS = 20; // bins 1…20; there is no overflow bin

// Adaptive stopping
export const AUTO_RUN_FLOOR_FIGHTS = 1_000;
export const AUTO_RUN_MAX_FIGHTS = 100_000; // unexposed ceiling

// Versions — declared, bumped deliberately, independent axes. One bump does not reflexively
// drag the others along: DB_VERSION changes only when a store or index does; SCHEMA_VERSION only
// when the shape of a battle state does; BROADCAST_VERSION only when the message shape does.
export const SCHEMA_VERSION = '1.1.0'; // shape of a BattleState
export const DB_VERSION = 1; // IndexedDB stores and indexes only
export const BROADCAST_VERSION = 1; // the `v` on every BroadcastChannel message

// Version — injected at build time from package.json, never edited by hand.
declare const __APP_VERSION__: string;
export const APP_VERSION = __APP_VERSION__;

// ---------------------------------------------------------------------------
// DEFAULT_* block — initial values the user then owns.
// ---------------------------------------------------------------------------

export const DEFAULT_FIGHT_COUNT = 10_000; // manual runs only
export const FIGHT_COUNT_LADDER = [1_000, 10_000, 100_000] as const;
export const DEFAULT_DEBOUNCE_MS = 400;
export const DEFAULT_TARGET_HALF_WIDTH = 0.02; // auto-run precision, ±2 %
export const TARGET_PRECISION_LADDER = [0.05, 0.02, 0.01, 0.005] as const;
export const DEFAULT_TIME_BUDGET_MS = 2_000; // exposed in seconds; 0 = no limit
// 0 = fire the auto-run as soon as the invalidation debounce settles; the setting itself is
// `number | null`, where `null` is "off" — auto-run is on by default, with no extra delay.
export const DEFAULT_AUTO_RUN_DELAY_MS = 0;
export const AUTO_RUN_DELAY_LADDER = [0, 250, 1000, 3000] as const; // ms; "off" is a separate switch
export const DEFAULT_THEME = 'system';
// The two `play` advisories (spec §10.9) — both opt-in, both off by default.
export const DEFAULT_SHOW_WIZARD_FLIP_HINT = false;
export const DEFAULT_SHOW_PROJECTED_BATTLE_VALUE = false;
export const DEFAULT_SHIELD_THRESHOLD = 5;
export const DEFAULT_BREW_THRESHOLD = 3;
export const DEFAULT_STRENGTH_THRESHOLD = 1;
export const DEFAULT_ITEMS_POLICY = 'auto';
export const DEFAULT_LOCALE = 'de';
export const DEFAULT_TEXT_SIZE_PX = 16;
export const TEXT_SIZE_LADDER = [16, 18, 21, 24] as const; // px (spec §13.8)
