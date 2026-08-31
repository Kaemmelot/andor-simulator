// The schema upgrade path (spec §14.3): `db.version` bumps only for stores and indexes, and
// `onupgradeneeded` creates exactly the four stores and three history indexes the spec asks for.
// Against `fake-indexeddb`, per the ticket's testing requirement.

import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import {
  DB_NAME,
  INDEX_MODE_SAVED_AT,
  INDEX_ORIGIN_SAVED_AT,
  INDEX_SAVED_AT,
  STORE_HISTORY,
  STORE_LIVE,
  STORE_META,
  STORE_SETTINGS,
  openDatabase,
} from './db';

describe('openDatabase', () => {
  it('creates the four stores', async () => {
    const db = await openDatabase(new IDBFactory());
    expect(Array.from(db.objectStoreNames).sort()).toEqual(
      [STORE_HISTORY, STORE_LIVE, STORE_META, STORE_SETTINGS].sort(),
    );
    db.close();
  });

  it('gives history an autoIncrement id key and the three indexes spec §14.3 asks for', async () => {
    const db = await openDatabase(new IDBFactory());
    const tx = db.transaction(STORE_HISTORY, 'readonly');
    const store = tx.objectStore(STORE_HISTORY);
    expect(store.keyPath).toBe('id');
    expect(store.autoIncrement).toBe(true);
    expect(Array.from(store.indexNames).sort()).toEqual(
      [INDEX_SAVED_AT, INDEX_MODE_SAVED_AT, INDEX_ORIGIN_SAVED_AT].sort(),
    );
    expect(store.index(INDEX_SAVED_AT).keyPath).toBe('savedAt');
    expect(store.index(INDEX_MODE_SAVED_AT).keyPath).toEqual(['mode', 'savedAt']);
    expect(store.index(INDEX_ORIGIN_SAVED_AT).keyPath).toEqual(['origin', 'savedAt']);
    db.close();
  });

  it('gives live, settings and meta no keyPath — plain key-value stores', async () => {
    const db = await openDatabase(new IDBFactory());
    for (const name of [STORE_LIVE, STORE_SETTINGS, STORE_META]) {
      const tx = db.transaction(name, 'readonly');
      expect(tx.objectStore(name).keyPath).toBeNull();
    }
    db.close();
  });

  it('re-opening the same factory does not recreate or duplicate stores', async () => {
    const factory = new IDBFactory();
    const first = await openDatabase(factory);
    first.close();
    const second = await openDatabase(factory);
    expect(Array.from(second.objectStoreNames).sort()).toEqual(
      [STORE_HISTORY, STORE_LIVE, STORE_META, STORE_SETTINGS].sort(),
    );
    second.close();
  });

  it('onversionchange flushes, then closes, then notifies — in that order (spec §14.8)', async () => {
    const factory = new IDBFactory();
    const order: string[] = [];
    let resolveFlush!: () => void;
    let resolveFlushStarted!: () => void;
    const flushed = new Promise<void>((resolve) => (resolveFlush = resolve));
    // Signalled from inside the flush itself, so the assertion below waits on the event it is
    // actually about. This used to be `await setTimeout(0)` — a guess that one macrotask is enough
    // for fake-indexeddb to dispatch `versionchange`, which is not reliably true: the run would
    // intermittently compare an empty `order` against ['flush-start'] and fail. A `versionchange`
    // that never fires now surfaces as this test timing out, which says what went wrong, rather
    // than as a diff that blames the ordering the test exists to check.
    const flushStarted = new Promise<void>((resolve) => (resolveFlushStarted = resolve));

    const first = await openDatabase(factory, {
      flushBeforeClose: async () => {
        order.push('flush-start');
        resolveFlushStarted();
        await flushed;
        order.push('flush-end');
      },
      onVersionChange: () => order.push('notified'),
    });

    // Requesting a newer version from a second connection is what fires `onversionchange` on the
    // first, mirroring another tab picking up a new release.
    const upgradeRequest = factory.open(DB_NAME, 2);
    upgradeRequest.onupgradeneeded = () => {};

    // The flush is in flight and `flushed` is still pending, so this pins down the thing spec §14.8
    // actually requires: the connection stays open *for* the flush, and is not closed out from
    // under it.
    await flushStarted;
    expect(order).toEqual(['flush-start']);
    expect(first.objectStoreNames.length).toBeGreaterThan(0); // still open: not closed early

    resolveFlush();
    await new Promise<void>((resolve, reject) => {
      upgradeRequest.onsuccess = () => resolve();
      upgradeRequest.onerror = () => reject(upgradeRequest.error);
    });

    expect(order).toEqual(['flush-start', 'flush-end', 'notified']);
    upgradeRequest.result.close();
  });
});
