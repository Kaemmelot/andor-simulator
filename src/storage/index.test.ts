// `openStorage` end to end: the composition of `db`, `live`, `history`, `settings` and `meta`
// behind the one public surface `state` (ticket 10) will consume — plus proof that the lenient
// reader (spec §5.9) is actually applied on the way *out* of storage, not just unit-tested in
// isolation.

import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '../config';
import { makeHistoryEntry, makeLiveRecord, makeState } from './__fixtures__/state';
import { DB_NAME, STORE_HISTORY } from './db';
import { openStorage } from './index';

describe('openStorage', () => {
  it('previousAppVersion is undefined on a first-ever open', async () => {
    const storage = await openStorage({ indexedDB: new IDBFactory() });
    expect(storage.previousAppVersion).toBeUndefined();
    await storage.close();
  });

  it('previousAppVersion reflects what the last open recorded', async () => {
    const factory = new IDBFactory();
    const first = await openStorage({ indexedDB: factory });
    await first.close();
    const second = await openStorage({ indexedDB: factory });
    // Both opens ran under the same test build, so the "previous" version equals the current one
    // — the point under test is that it is *recorded*, not that it differs.
    expect(second.previousAppVersion).toBeDefined();
    await second.close();
  });

  it('a step persists through live.write/read across a fresh connection', async () => {
    const factory = new IDBFactory();
    const first = await openStorage({ indexedDB: factory });
    first.live.write(makeLiveRecord({ mode: 'play' }));
    await first.live.flush();
    await first.close();

    const second = await openStorage({ indexedDB: factory });
    const loaded = await second.live.read();
    expect(loaded?.record.mode).toBe('play');
    await second.close();
  });

  it('history.save / list / get / rename / remove round-trip through the public surface', async () => {
    const storage = await openStorage({ indexedDB: new IDBFactory() });
    const id = await storage.history.save(makeHistoryEntry({ name: null, origin: 'manual' }));

    expect((await storage.history.list()).map((e) => e.record.id)).toEqual([id]);
    expect((await storage.history.get(id))?.record.id).toBe(id);

    await storage.history.rename(id, 'kept');
    expect((await storage.history.get(id))?.record.name).toBe('kept');

    await storage.history.remove(id);
    expect(await storage.history.get(id)).toBeUndefined();

    await storage.close();
  });

  it('settings.get / set / getAll round-trip through the public surface', async () => {
    const storage = await openStorage({ indexedDB: new IDBFactory() });
    await storage.settings.set('autoRunPrecision', 0.02);
    expect(await storage.settings.get('autoRunPrecision')).toBe(0.02);
    expect(await storage.settings.getAll()).toEqual({ autoRunPrecision: 0.02 });
    await storage.close();
  });

  it('applies the lenient reader to a history entry written by a raw, pre-migration hand', async () => {
    const factory = new IDBFactory();
    const storage = await openStorage({ indexedDB: factory });

    // Bypass `saveHistoryEntry` and put a legacy-shaped row directly, as an older build (or a
    // build from a later major that this one cannot fully represent) would have left it.
    const raw = {
      id: 1,
      savedAt: 1000,
      name: null,
      origin: 'auto',
      appVersion: '0.9.0',
      mode: 'odds',
      state: { ...makeState(), schemaVersion: '0.5.0', obsoleteField: 'from an ancient build' },
      snapshots: [],
      // `winChanceTrace`, `aggregate` and `run` are simply
      // absent, as they would be from a build that predates them.
    };

    // Write through the same factory's database directly, since the public surface has no
    // raw-insert escape hatch by design.
    await writeRawHistoryRow(factory, raw);

    const loaded = await storage.history.get(1);
    expect(loaded).toBeDefined();
    expect(loaded!.record.state).not.toHaveProperty('obsoleteField');
    expect(loaded!.record.aggregate).toBeNull();
    expect(loaded!.warnings.some((w) => w.includes('obsoleteField'))).toBe(true);
    // Defaulted into the current shape by the reader, so it carries the current version.
    expect(loaded!.record.state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION.startsWith('1')).toBe(true); // sanity: current major is still 1

    await storage.close();
  });
});

function writeRawHistoryRow(factory: IDBFactory, raw: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(STORE_HISTORY, 'readwrite');
      tx.objectStore(STORE_HISTORY).put(raw);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
    request.onerror = () => reject(request.error);
  });
}
