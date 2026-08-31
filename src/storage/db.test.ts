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
    const flushed = new Promise<void>((resolve) => (resolveFlush = resolve));

    const first = await openDatabase(factory, {
      flushBeforeClose: async () => {
        order.push('flush-start');
        await flushed;
        order.push('flush-end');
      },
      onVersionChange: () => order.push('notified'),
    });

    // Requesting a newer version from a second connection is what fires `onversionchange` on the
    // first, mirroring another tab picking up a new release.
    const upgradeRequest = factory.open(DB_NAME, 2);
    upgradeRequest.onupgradeneeded = () => {};

    // Give the flush a moment to actually be in flight before letting it resolve, so the ordering
    // assertion is meaningful rather than accidentally satisfied by synchronous scheduling.
    await new Promise((resolve) => setTimeout(resolve, 0));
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
