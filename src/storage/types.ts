// The persisted schema (spec §14.3, §14.4) — every shape written to or read from IndexedDB.
// Deliberately self-contained: `StoredAggregate` restates `stats.Aggregate`'s numbers-only shape
// structurally rather than importing it, because storage may only import engine and protocol
// types (spec §2.3) and a persisted record must not shift shape just because `stats` refactors
// internally.

import type { BattleOutcome, BattleState, HeroKind } from '../engine';
import type { DoneReason, Stopping } from '../protocol';

export type BattleMode = 'odds' | 'autopilot' | 'play';

/**
 * A marginal line (ticket 17, spec §10.12): a rewind or a mid-round config edit, attached to
 * whichever round it happened in rather than described by a `LogEntry` — neither is a decision
 * point, and `LogEntry` is decision-point-shaped (`battle.ts`'s own note on `roundDieOverrides`
 * resetting). `kind: 'rewind'` is only ever read back from older saves — a step back is no longer
 * recorded (CONTEXT.md: Step back) and the sheet does not show one; `kind: 'config'`'s `round` is whichever round was in progress (or
 * about to start) when the edit landed.
 */
export interface MarginalNote {
  round: number;
  kind: 'rewind' | 'config';
  at: number;
}

/** One win-chance reading per round, spec §8.7. */
export interface TracePoint {
  round: number;
  winChance: number;
  halfWidth: number;
}

/** A Welford accumulator's state, restated structurally — see the module comment. */
export interface StoredWelfordState {
  n: number;
  mean: number;
  m2: number;
}

export interface StoredHeroAggregate {
  kind: HeroKind;
  knockOuts: number;
  willpower: StoredWelfordState;
}

/** §8.5's payload, numbers only, plus the provenance §14.5 hangs off `aggregate.appVersion`. */
export interface StoredAggregate {
  /** The version that COMPUTED these numbers (spec §14.5) — the mismatch notice keys off this. */
  appVersion: string;
  staleness: 'current' | 'stale';
  fightsRun: number;
  outcomeCounts: Record<BattleOutcome, number>;
  heroes: StoredHeroAggregate[];
  itemLossFights: number;
  roundHistogram: number[];
  firstFightIndex: Record<BattleOutcome, number | null>;
}

/** `reason` is `DoneReason` plus the one `CancelReason` a stopped-but-kept run can carry (spec
 *  §11.4, §14.4): a `user-stopped` run still gets an autosave with its partial numbers. */
export interface RunRecord {
  runSeed: number;
  fightsRun: number;
  elapsedMs: number;
  reason: DoneReason | 'user-stopped';
  stopping: Stopping;
}

/**
 * The `live` store's single record — spec §14.3's fields ("`BattleState` (which carries this
 * round's answers and the decision log), the snapshot list, the win-chance trace, the last
 * aggregate, the current mode, and `appVersion`"), plus `marginalNotes` (ticket 17), which the
 * round log needs surviving a reload exactly like the decision log does. Listed explicitly, not
 * derived from `HistoryEntry` by omission — `HistoryEntry` also carries `run`, which §14.3 does
 * not list here (a `RunRecord` describes a *finished* run's provenance; the live document is
 * mid-fight), and deriving by `Omit` would silently let a future `HistoryEntry`-only field leak
 * into the live record.
 */
export interface LiveRecord {
  /** The version that last wrote this record (spec §14.5) — "last written by". */
  appVersion: string;
  mode: BattleMode;
  /** `'odds'`: the round-0 configuration. */
  state: BattleState;
  /** Per round; `[]` for `'odds'`. */
  snapshots: BattleState[];
  /** `[]` for `'odds'` only (spec §8.7). */
  winChanceTrace: TracePoint[];
  /** `null` IS staleness `'absent'` (spec §14.4). */
  aggregate: StoredAggregate | null;
  /** Rewinds and mid-round config edits (spec §10.12); `[]` for `'odds'`. */
  marginalNotes: MarginalNote[];
}

/**
 * One entry type for all three modes (spec §14.4) — optional-by-mode fields are left `null` /
 * `[]` rather than branched into a discriminated union, so every reader can get at `savedAt`,
 * `name` and `mode` without first switching on `mode`. Everything a `LiveRecord` carries, plus
 * history-only bookkeeping (`id`, `savedAt`, `name`, `origin`) and `run` — a finished run's
 * provenance, which only a saved *history* entry can have.
 */
export interface HistoryEntry extends LiveRecord {
  /** `autoIncrement`; newest = highest (spec §14.3). */
  id: number;
  savedAt: number;
  name: string | null;
  origin: 'manual' | 'auto';
  /** The version that CREATED this entry (spec §14.5) — immutable, never null. Overrides
   *  `LiveRecord.appVersion`'s "last written by" meaning: a history entry is never rewritten. */
  appVersion: string;
  run: RunRecord | null;
}

/** What the history list needs of an entry (spec §14.4) — read without the lenient reader pass
 *  over every snapshot, and without keeping states and traces in memory per row. */
export interface HistorySummary {
  id: number;
  savedAt: number;
  name: string | null;
  origin: 'manual' | 'auto';
  mode: BattleMode;
  /** Wins over fights run; `null` when the entry has no numbers. */
  winChance: number | null;
}

/** Preferences that outlive a battle (spec §14.9) — mode and policy defaults live on the battle
 *  state itself and are never duplicated here. */
export type SettingKey =
  | 'locale'
  | 'theme'
  | 'textSizePx'
  | 'manualFightCount'
  | 'autoRunPrecision'
  | 'autoRunDelayMs'
  | 'timeBudgetMs'
  | 'advancedDisclosureOpen'
  | 'showWizardFlipHint'
  | 'showProjectedBattleValue'
  | 'railWidthRem'
  | 'historyWidthRem'
  | 'historyVisible';
