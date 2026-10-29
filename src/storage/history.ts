// The `history` store: list, view, name, delete, and the autosave ring (spec §14.3, §14.7).

import { AUTOSAVE_KEEP } from '../config';
import { INDEX_MODE_SAVED_AT, INDEX_ORIGIN_SAVED_AT, INDEX_SAVED_AT, STORE_HISTORY } from './db';
import { requestToPromise, transactionDone } from './idb';
import { type StorageWarning, checkStorageEstimate } from './quota';
import { type LoadedRecord, loadHistoryEntry } from './reader';
import type { BattleMode, HistoryEntry, HistorySummary } from './types';

/** Thrown by `saveHistoryEntry` on a failed write, carrying the storage estimate taken at that
 *  moment (spec §14.7: "`estimate()` ... on any failed save") — `null` when the estimate API is
 *  unavailable or usage is still under the warn fraction. */
export class HistorySaveError extends Error {
  constructor(
    public readonly storageWarning: StorageWarning | null,
    options?: ErrorOptions,
  ) {
    super('storage: failed to save a history entry', options);
    this.name = 'HistorySaveError';
  }
}

/** The `[origin, savedAt]` range covering every `'auto'`-origin entry, oldest first — shared by
 *  the two places that walk it (spec §14.7's prune, and "Remove autosaves"). */
function autosaveRange(): IDBKeyRange {
  return IDBKeyRange.bound(['auto', -Infinity], ['auto', Infinity]);
}

/**
 * Walks `[origin, savedAt]` over `'auto'`, oldest first, and deletes unnamed entries beyond
 * `AUTOSAVE_KEEP` (spec §14.7). Runs on `store`, whose transaction the caller controls — this is
 * what lets pruning share the same transaction as the write that triggered it.
 */
function pruneAutosaveRing(store: IDBObjectStore): Promise<void> {
  return new Promise((resolve, reject) => {
    const index = store.index(INDEX_ORIGIN_SAVED_AT);
    const range = autosaveRange();
    const unnamedIds: number[] = [];

    const request = index.openCursor(range, 'next');
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor === null) {
        const surplus = unnamedIds.length - AUTOSAVE_KEEP;
        if (surplus > 0) {
          for (const id of unnamedIds.slice(0, surplus)) store.delete(id);
        }
        resolve();
        return;
      }
      const value = cursor.value as HistoryEntry;
      if (value.name === null) unnamedIds.push(value.id);
      cursor.continue();
    };
    request.onerror = () => reject(request.error ?? new Error('storage: autosave prune failed'));
  });
}

/** Writes a new history entry, pruning the autosave ring in the same transaction when the new
 *  entry is itself an unnamed autosave (spec §14.7). Resolves with the assigned `id`. */
export async function saveHistoryEntry(
  db: IDBDatabase,
  entry: Omit<HistoryEntry, 'id'>,
): Promise<number> {
  try {
    const tx = db.transaction(STORE_HISTORY, 'readwrite');
    const store = tx.objectStore(STORE_HISTORY);
    const id = await requestToPromise(store.add(entry));
    if (entry.origin === 'auto' && entry.name === null) {
      await pruneAutosaveRing(store);
    }
    await transactionDone(tx);
    return id as number;
  } catch (error) {
    throw new HistorySaveError(await checkStorageEstimate(), { cause: error });
  }
}

/** Newest first. `filter.mode`, when given, uses the `[mode, savedAt]` index rather than a
 *  full-store scan with a predicate. */
export async function listHistoryEntries(
  db: IDBDatabase,
  filter?: { mode?: BattleMode },
): Promise<LoadedRecord<HistoryEntry>[]> {
  const tx = db.transaction(STORE_HISTORY, 'readonly');
  const store = tx.objectStore(STORE_HISTORY);
  const useModeIndex = filter?.mode !== undefined;
  const source = useModeIndex ? store.index(INDEX_MODE_SAVED_AT) : store.index(INDEX_SAVED_AT);
  const range = useModeIndex
    ? IDBKeyRange.bound([filter.mode, -Infinity], [filter.mode, Infinity])
    : undefined;

  const entries: LoadedRecord<HistoryEntry>[] = [];
  await new Promise<void>((resolve, reject) => {
    const request = source.openCursor(range, 'prev');
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor === null) {
        resolve();
        return;
      }
      entries.push(loadHistoryEntry(cursor.value));
      cursor.continue();
    };
    request.onerror = () => reject(request.error ?? new Error('storage: history list failed'));
  });
  await transactionDone(tx);
  return entries;
}

/** Reads only the list-view fields off a raw row, defensively like the reader does. */
export function summarizeHistoryEntry(raw: unknown): HistorySummary {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const a = (typeof r.aggregate === 'object' ? r.aggregate : null) as {
    fightsRun?: unknown;
    outcomeCounts?: Record<string, unknown>;
  } | null;
  const wins = a?.outcomeCounts?.['creature-defeated'];
  return {
    id: typeof r.id === 'number' ? r.id : 0,
    savedAt: typeof r.savedAt === 'number' ? r.savedAt : 0,
    name: typeof r.name === 'string' ? r.name : null,
    origin: r.origin === 'manual' ? 'manual' : 'auto',
    mode: r.mode === 'autopilot' || r.mode === 'play' ? r.mode : 'odds',
    winChance:
      typeof wins === 'number' && typeof a?.fightsRun === 'number' && a.fightsRun > 0
        ? wins / a.fightsRun
        : null,
  };
}

/** Newest first, summaries only — what the list refreshes from after every history action. */
export async function listHistorySummaries(db: IDBDatabase): Promise<HistorySummary[]> {
  const tx = db.transaction(STORE_HISTORY, 'readonly');
  const summaries: HistorySummary[] = [];
  await new Promise<void>((resolve, reject) => {
    const request = tx.objectStore(STORE_HISTORY).index(INDEX_SAVED_AT).openCursor(null, 'prev');
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor === null) {
        resolve();
        return;
      }
      summaries.push(summarizeHistoryEntry(cursor.value));
      cursor.continue();
    };
    request.onerror = () => reject(request.error ?? new Error('storage: history list failed'));
  });
  await transactionDone(tx);
  return summaries;
}

export async function getHistoryEntry(
  db: IDBDatabase,
  id: number,
): Promise<LoadedRecord<HistoryEntry> | undefined> {
  const tx = db.transaction(STORE_HISTORY, 'readonly');
  const raw = await requestToPromise(tx.objectStore(STORE_HISTORY).get(id));
  await transactionDone(tx);
  return raw === undefined ? undefined : loadHistoryEntry(raw);
}

/** Naming an autosave promotes it out of the counted ring — this `put` is the whole of that
 *  promotion (spec §14.7): nothing else changes, and the next prune simply stops seeing it. */
export async function renameHistoryEntry(
  db: IDBDatabase,
  id: number,
  name: string | null,
): Promise<void> {
  const tx = db.transaction(STORE_HISTORY, 'readwrite');
  const store = tx.objectStore(STORE_HISTORY);
  const raw = await requestToPromise(store.get(id));
  if (raw !== undefined) store.put({ ...(raw as HistoryEntry), name });
  await transactionDone(tx);
}

export async function deleteHistoryEntry(db: IDBDatabase, id: number): Promise<void> {
  const tx = db.transaction(STORE_HISTORY, 'readwrite');
  tx.objectStore(STORE_HISTORY).delete(id);
  await transactionDone(tx);
}

/** Every `origin: 'auto'` **and** unnamed entry — named autosaves are left alone (spec §14.7). */
export async function removeAutosaves(db: IDBDatabase): Promise<void> {
  const tx = db.transaction(STORE_HISTORY, 'readwrite');
  const store = tx.objectStore(STORE_HISTORY);
  const index = store.index(INDEX_ORIGIN_SAVED_AT);

  await new Promise<void>((resolve, reject) => {
    const request = index.openCursor(autosaveRange());
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor === null) {
        resolve();
        return;
      }
      const value = cursor.value as HistoryEntry;
      if (value.name === null) cursor.delete();
      cursor.continue();
    };
    request.onerror = () => reject(request.error ?? new Error('storage: remove-autosaves failed'));
  });
  await transactionDone(tx);
}

/** Everything in `history`, manual and auto, named and unnamed — the live state is a different
 *  store and is untouched (spec §14.3, §14.7). */
export async function clearAllHistory(db: IDBDatabase): Promise<void> {
  const tx = db.transaction(STORE_HISTORY, 'readwrite');
  tx.objectStore(STORE_HISTORY).clear();
  await transactionDone(tx);
}
