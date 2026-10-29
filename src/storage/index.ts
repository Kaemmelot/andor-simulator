// The entire public surface of `storage` (spec §14) — everything outside this directory imports
// `storage` only through this file; `db`, `idb`, `history`, `settings`, `quota`, `meta`, `live`,
// `reader` and `queue` internals stay unreachable (enforced by eslint's `no-restricted-imports`
// zones, mirroring `engine/index.ts`).

import { APP_VERSION, BROADCAST_VERSION } from '../config';
import { type OpenDatabaseHandlers, openDatabase } from './db';
import {
  clearAllHistory,
  deleteHistoryEntry,
  getHistoryEntry,
  listHistoryEntries,
  listHistorySummaries,
  removeAutosaves,
  renameHistoryEntry,
  saveHistoryEntry,
} from './history';
import { type LiveStore, createLiveBroadcast, createLiveStore } from './live';
import { recordAppVersionOpened } from './meta';
import { checkStorageEstimate } from './quota';
import { getAllSettings, getSetting, setSetting } from './settings';
import type { BattleMode, HistoryEntry, SettingKey } from './types';

export type {
  BattleMode,
  HistoryEntry,
  HistorySummary,
  LiveRecord,
  MarginalNote,
  RunRecord,
  SettingKey,
  StoredAggregate,
  StoredHeroAggregate,
  StoredWelfordState,
  TracePoint,
} from './types';
export type { LoadedRecord } from './reader';
export type { StorageWarning } from './quota';
export type { LiveStore } from './live';
export { HistorySaveError } from './history';
// The no-storage fallback (spec §14.10) — a shipped `AndorStorage`, not a test double.
export { createMemoryStorage } from './memory';

const BROADCAST_CHANNEL_NAME = 'andor-live';

export interface OpenStorageOptions {
  /** Overridable for tests (`fake-indexeddb`); defaults to the global `indexedDB`. */
  indexedDB?: IDBFactory;
  /** Spec §14.8: the tab holding this connection is no longer the newest. Called after the live
   *  state has already been flushed and the connection closed — show the blocking reload panel. */
  onVersionChange?: () => void;
  /** Spec §14.8: this tab's own upgrade is blocked by another tab's open connection — "close the
   *  other tab" rather than hanging silently. */
  onBlocked?: () => void;
}

// Named `AndorStorage`, not `Storage` — the DOM already owns that identifier (`Web Storage`'s
// `localStorage` / `sessionStorage` interface), and a same-named export would be a landmine for
// any file importing both.
export interface AndorStorage {
  live: LiveStore;
  history: {
    /** Writes a new entry and, when it is itself an unnamed autosave, prunes the ring in the same
     *  transaction (spec §14.7). Resolves with the assigned `id`; rejects with a
     *  `HistorySaveError` (carrying the storage estimate) on failure. */
    save(entry: Omit<HistoryEntry, 'id'>): Promise<number>;
    list(filter?: { mode?: BattleMode }): ReturnType<typeof listHistoryEntries>;
    /** Newest first, list-view fields only. */
    summaries(): ReturnType<typeof listHistorySummaries>;
    get(id: number): ReturnType<typeof getHistoryEntry>;
    /** Naming an autosave promotes it out of the counted ring (spec §14.7). */
    rename(id: number, name: string | null): Promise<void>;
    remove(id: number): Promise<void>;
    /** Every `origin: 'auto'` and unnamed entry; named autosaves are left alone. */
    removeAutosaves(): Promise<void>;
    /** Everything in `history`; the live state is untouched. */
    clearAll(): Promise<void>;
  };
  settings: {
    get<T>(key: SettingKey): Promise<T | undefined>;
    set<T>(key: SettingKey, value: T): Promise<void>;
    getAll(): ReturnType<typeof getAllSettings>;
  };
  quota: {
    checkEstimate: typeof checkStorageEstimate;
  };
  /** The `appVersion` that opened this database on the *previous* open; `undefined` on a first
   *  ever open. Comparing it against `APP_VERSION` is how a release is detected (spec §14.3). */
  previousAppVersion: string | undefined;
  /** Flushes the live write queue, closes the broadcast channel and the database connection. */
  close(): Promise<void>;
}

/** Opens the `andor` database and wires the whole of spec §14 around it. */
export async function openStorage(options: OpenStorageOptions = {}): Promise<AndorStorage> {
  const indexedDBFactory = options.indexedDB ?? indexedDB;
  const broadcast = createLiveBroadcast(BROADCAST_CHANNEL_NAME, BROADCAST_VERSION);
  // A box, not a `let` reassigned later: `flushBeforeClose` closes over `liveBox` before `live`
  // exists (it only ever fires *after* the connection is fully open), and `liveBox` itself is
  // never reassigned — only `.current` is, once, below.
  const liveBox: { current: LiveStore | undefined } = { current: undefined };

  const handlers: OpenDatabaseHandlers = {
    onBlocked: options.onBlocked,
    flushBeforeClose: () => liveBox.current?.flush(),
    onVersionChange: () => options.onVersionChange?.(),
  };
  const db = await openDatabase(indexedDBFactory, handlers);
  const previousAppVersion = await recordAppVersionOpened(db, APP_VERSION);

  const live = createLiveStore(db, broadcast);
  liveBox.current = live;

  return {
    live,
    history: {
      save: (entry) => saveHistoryEntry(db, entry),
      list: (filter) => listHistoryEntries(db, filter),
      summaries: () => listHistorySummaries(db),
      get: (id) => getHistoryEntry(db, id),
      rename: (id, name) => renameHistoryEntry(db, id, name),
      remove: (id) => deleteHistoryEntry(db, id),
      removeAutosaves: () => removeAutosaves(db),
      clearAll: () => clearAllHistory(db),
    },
    settings: {
      get: (key) => getSetting(db, key),
      set: (key, value) => setSetting(db, key, value),
      getAll: () => getAllSettings(db),
    },
    quota: {
      checkEstimate: checkStorageEstimate,
    },
    previousAppVersion,
    async close() {
      await live?.flush();
      live?.destroy();
      db.close();
    },
  };
}
