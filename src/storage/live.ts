// The `live` store: the one record that must survive a reload, written on every step through the
// single-writer queue (spec §14.1, §14.3, §14.6), announced over `BroadcastChannel` (spec §14.8),
// and protected by `navigator.storage.persist()` / `.estimate()` (spec §14.7).

import { LIVE_KEY, STORE_LIVE } from './db';
import { requestToPromise, transactionDone } from './idb';
import { type LoadedRecord, loadLiveRecord } from './reader';
import { type StorageWarning, checkStorageEstimate, requestPersistentStorage } from './quota';
import { createWriteQueue } from './queue';
import type { LiveRecord } from './types';

export const LIVE_BROADCAST_KIND = 'live-updated';

export interface LiveBroadcastMessage {
  v: number;
  kind: typeof LIVE_BROADCAST_KIND;
}

export interface LiveBroadcast {
  announce(): void;
  /** Fires when *another* tab announces a write — never for this tab's own writes. */
  subscribe(listener: () => void): () => void;
  close(): void;
}

/** `{ v, kind, … }`, versioned and ignorable (spec §14.8): an unrecognised `v` or `kind` is
 *  dropped, never thrown on — a message only hints "re-read the live state", so losing one costs a
 *  stale tab, never data. */
export function createLiveBroadcast(channelName: string, broadcastVersion: number): LiveBroadcast {
  if (typeof BroadcastChannel === 'undefined') {
    return { announce() {}, subscribe: () => () => {}, close() {} };
  }

  const channel = new BroadcastChannel(channelName);
  const listeners = new Set<() => void>();

  channel.onmessage = (event: MessageEvent<unknown>) => {
    const data = event.data;
    if (typeof data !== 'object' || data === null) return;
    const message = data as Partial<LiveBroadcastMessage>;
    if (message.v !== broadcastVersion || message.kind !== LIVE_BROADCAST_KIND) return;
    for (const listener of listeners) listener();
  };

  return {
    announce() {
      const message: LiveBroadcastMessage = { v: broadcastVersion, kind: LIVE_BROADCAST_KIND };
      channel.postMessage(message);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close() {
      channel.close();
    },
  };
}

export interface LiveStore {
  read(): Promise<LoadedRecord<LiveRecord> | undefined>;
  /** Enqueues a whole-document write; returns immediately (spec §14.6). */
  write(record: LiveRecord): void;
  /** Resolves once every write pushed so far has settled — the unconditional flush on
   *  `pagehide` / `visibilitychange`, and what `onversionchange` awaits before closing. */
  flush(): Promise<void>;
  /** Fires when another tab writes the live state. */
  onRemoteUpdate(listener: () => void): () => void;
  /** Fires after a write fails, with the storage estimate taken at that moment (spec §14.7) —
   *  `null` when the estimate API is unavailable or usage is still under the warn fraction. */
  onSaveFailed(listener: (warning: StorageWarning | null) => void): () => void;
  /** Removes the `pagehide` / `visibilitychange` listeners and closes the broadcast channel. */
  destroy(): void;
}

export function createLiveStore(db: IDBDatabase, broadcast: LiveBroadcast): LiveStore {
  const saveFailedListeners = new Set<(warning: StorageWarning | null) => void>();
  let hasPersistedRequested = false;

  async function writeToDb(record: LiveRecord): Promise<void> {
    try {
      const tx = db.transaction(STORE_LIVE, 'readwrite');
      tx.objectStore(STORE_LIVE).put(record, LIVE_KEY);
      await transactionDone(tx);
      broadcast.announce();
      if (!hasPersistedRequested) {
        hasPersistedRequested = true;
        void requestPersistentStorage();
      }
    } catch (error) {
      console.error('storage: live document write failed', error);
      const warning = await checkStorageEstimate();
      for (const listener of saveFailedListeners) listener(warning);
    }
  }

  const queue = createWriteQueue(writeToDb);

  const handleFlush = () => void queue.flush();
  const hasDocument = typeof document !== 'undefined';
  const hasWindow = typeof window !== 'undefined';
  if (hasDocument) document.addEventListener('visibilitychange', handleFlush);
  if (hasWindow) window.addEventListener('pagehide', handleFlush);

  return {
    async read() {
      const tx = db.transaction(STORE_LIVE, 'readonly');
      const raw = await requestToPromise(tx.objectStore(STORE_LIVE).get(LIVE_KEY));
      await transactionDone(tx);
      return loadLiveRecord(raw);
    },
    write(record) {
      queue.push(record);
    },
    flush() {
      return queue.flush();
    },
    onRemoteUpdate(listener) {
      return broadcast.subscribe(listener);
    },
    onSaveFailed(listener) {
      saveFailedListeners.add(listener);
      return () => saveFailedListeners.delete(listener);
    },
    destroy() {
      if (hasDocument) document.removeEventListener('visibilitychange', handleFlush);
      if (hasWindow) window.removeEventListener('pagehide', handleFlush);
      broadcast.close();
    },
  };
}
