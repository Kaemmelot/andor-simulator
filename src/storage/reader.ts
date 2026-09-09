// §5.9's lenient reader, applied to storage (spec §14.8): loading never fails, an entry saved by
// an older or newer build is defaulted/dropped-with-warning rather than rejected, and a state
// whose `schemaVersion` major exceeds this build's loads read-only. `loadBattleState` already does
// this for a bare `BattleState`; this module applies the same discipline to the record around it
// — the entry-level fields ticket 19+ added after an entry was saved, and every snapshot, not only
// the current `state`.

import { type BattleState, loadBattleState } from '../engine';
import type {
  HistoryEntry,
  LiveRecord,
  MarginalNote,
  RunRecord,
  StoredAggregate,
  TracePoint,
} from './types';

export interface LoadedRecord<T> {
  record: T;
  warnings: string[];
  /** True the moment any `BattleState` in the record (the current one, or a snapshot) was saved
   *  by a higher major `schemaVersion`. Spec §5.9: the whole record loads read-only, because
   *  resuming a shape this build cannot represent would corrupt the fight, not merely degrade the
   *  view. */
  readOnly: boolean;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asRecordOrNull<T>(value: unknown): T | null {
  return typeof value === 'object' && value !== null ? (value as T) : null;
}

interface CommonFields {
  state: BattleState;
  snapshots: BattleState[];
  pendingAnswers: HistoryEntry['pendingAnswers'];
  decisionLog: HistoryEntry['decisionLog'];
  winChanceTrace: TracePoint[];
  aggregate: StoredAggregate | null;
  marginalNotes: MarginalNote[];
  run: RunRecord | null;
  readOnly: boolean;
  warnings: string[];
}

function loadCommonFields(record: Record<string, unknown>): CommonFields {
  const warnings: string[] = [];
  const loadedState = loadBattleState(record.state);
  for (const warning of loadedState.warnings) warnings.push(`the current state: ${warning}`);
  const state = loadedState.state;

  let readOnly = loadedState.readOnly;
  const rawSnapshots = asArray(record.snapshots);
  const snapshots = rawSnapshots.map((snapshot, index) => {
    const loaded = loadBattleState(snapshot);
    for (const warning of loaded.warnings) warnings.push(`snapshot ${index}: ${warning}`);
    readOnly = readOnly || loaded.readOnly;
    return loaded.state;
  });

  return {
    state,
    snapshots,
    pendingAnswers: asArray(record.pendingAnswers) as HistoryEntry['pendingAnswers'],
    decisionLog: asArray(record.decisionLog) as HistoryEntry['decisionLog'],
    winChanceTrace: asArray(record.winChanceTrace) as TracePoint[],
    aggregate: asRecordOrNull<StoredAggregate>(record.aggregate),
    marginalNotes: asArray(record.marginalNotes) as MarginalNote[],
    run: asRecordOrNull<RunRecord>(record.run),
    readOnly,
    warnings,
  };
}

const KNOWN_MODES = new Set(['odds', 'autopilot', 'play']);

function loadMode(value: unknown): HistoryEntry['mode'] {
  return typeof value === 'string' && KNOWN_MODES.has(value)
    ? (value as HistoryEntry['mode'])
    : 'odds';
}

/** Loads a raw `history` row into a `HistoryEntry`, never failing (spec §5.9, §14.8). */
export function loadHistoryEntry(raw: unknown): LoadedRecord<HistoryEntry> {
  const record = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const common = loadCommonFields(record);

  const entry: HistoryEntry = {
    id: typeof record.id === 'number' ? record.id : 0,
    savedAt: typeof record.savedAt === 'number' ? record.savedAt : 0,
    name: typeof record.name === 'string' ? record.name : null,
    origin: record.origin === 'manual' ? 'manual' : 'auto',
    appVersion: typeof record.appVersion === 'string' ? record.appVersion : '0.0.0',
    mode: loadMode(record.mode),
    state: common.state,
    snapshots: common.snapshots,
    pendingAnswers: common.pendingAnswers,
    decisionLog: common.decisionLog,
    winChanceTrace: common.winChanceTrace,
    aggregate: common.aggregate,
    marginalNotes: common.marginalNotes,
    run: common.run,
  };

  return { record: entry, warnings: common.warnings, readOnly: common.readOnly };
}

/** Loads the raw `live` row into a `LiveRecord`, never failing. `undefined` in means no live
 *  record has ever been written (a first run of the app). */
export function loadLiveRecord(raw: unknown): LoadedRecord<LiveRecord> | undefined {
  if (raw === undefined) return undefined;
  const record = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const common = loadCommonFields(record);

  const live: LiveRecord = {
    appVersion: typeof record.appVersion === 'string' ? record.appVersion : '0.0.0',
    mode: loadMode(record.mode),
    state: common.state,
    snapshots: common.snapshots,
    pendingAnswers: common.pendingAnswers,
    decisionLog: common.decisionLog,
    winChanceTrace: common.winChanceTrace,
    aggregate: common.aggregate,
    marginalNotes: common.marginalNotes,
  };

  return { record: live, warnings: common.warnings, readOnly: common.readOnly };
}
