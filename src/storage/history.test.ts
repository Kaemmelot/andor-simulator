// The `history` store's list/get/rename/delete surface, and the autosave ring (spec §14.7),
// against `fake-indexeddb` per the ticket's testing requirement.

import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AUTOSAVE_KEEP } from '../config';
import { makeHistoryEntry } from './__fixtures__/state';
import type { HistoryEntry } from './types';
import { STORE_HISTORY, openDatabase } from './db';
import {
  HistorySaveError,
  clearAllHistory,
  deleteHistoryEntry,
  getHistoryEntry,
  listHistoryEntries,
  listHistorySummaries,
  removeAutosaves,
  renameHistoryEntry,
  saveHistoryEntry,
} from './history';

describe('history', () => {
  let db: IDBDatabase;

  beforeEach(async () => {
    db = await openDatabase(new IDBFactory());
  });

  afterEach(() => {
    db.close();
  });

  it('save assigns a monotonically increasing id', async () => {
    const first = await saveHistoryEntry(db, makeHistoryEntry());
    const second = await saveHistoryEntry(db, makeHistoryEntry());
    expect(second).toBeGreaterThan(first);
  });

  it('list returns newest first and filters by mode via the [mode, savedAt] index', async () => {
    const oddsId1 = await saveHistoryEntry(db, makeHistoryEntry({ mode: 'odds', savedAt: 1 }));
    const autopilotId = await saveHistoryEntry(
      db,
      makeHistoryEntry({ mode: 'autopilot', savedAt: 2 }),
    );
    const oddsId2 = await saveHistoryEntry(db, makeHistoryEntry({ mode: 'odds', savedAt: 3 }));

    const all = await listHistoryEntries(db);
    expect(all.map((e) => e.record.id)).toEqual([oddsId2, autopilotId, oddsId1]);

    const oddsOnly = await listHistoryEntries(db, { mode: 'odds' });
    expect(oddsOnly.map((e) => e.record.id)).toEqual([oddsId2, oddsId1]);
  });

  it('get returns undefined for a missing id, and the entry for a present one', async () => {
    expect(await getHistoryEntry(db, 999)).toBeUndefined();
    const id = await saveHistoryEntry(db, makeHistoryEntry({ name: 'kept' }));
    const loaded = await getHistoryEntry(db, id);
    expect(loaded?.record.name).toBe('kept');
  });

  it('rename promotes an autosave: name becomes non-null, nothing else changes', async () => {
    const id = await saveHistoryEntry(db, makeHistoryEntry({ origin: 'auto', name: null }));
    await renameHistoryEntry(db, id, 'a keeper');
    const loaded = await getHistoryEntry(db, id);
    expect(loaded?.record.name).toBe('a keeper');
    expect(loaded?.record.origin).toBe('auto');
  });

  it('delete removes exactly the given entry', async () => {
    const keep = await saveHistoryEntry(db, makeHistoryEntry());
    const gone = await saveHistoryEntry(db, makeHistoryEntry());
    await deleteHistoryEntry(db, gone);
    expect(await getHistoryEntry(db, gone)).toBeUndefined();
    expect(await getHistoryEntry(db, keep)).toBeDefined();
  });

  it('removeAutosaves deletes every unnamed auto entry and leaves manual and named entries alone', async () => {
    const manual = await saveHistoryEntry(db, makeHistoryEntry({ origin: 'manual', name: null }));
    const namedAuto = await saveHistoryEntry(
      db,
      makeHistoryEntry({ origin: 'auto', name: 'keep me' }),
    );
    const unnamedAuto = await saveHistoryEntry(
      db,
      makeHistoryEntry({ origin: 'auto', name: null }),
    );

    await removeAutosaves(db);

    expect(await getHistoryEntry(db, manual)).toBeDefined();
    expect(await getHistoryEntry(db, namedAuto)).toBeDefined();
    expect(await getHistoryEntry(db, unnamedAuto)).toBeUndefined();
  });

  it('clearAll empties history entirely', async () => {
    await saveHistoryEntry(db, makeHistoryEntry());
    await saveHistoryEntry(db, makeHistoryEntry({ origin: 'manual', name: 'named' }));
    await clearAllHistory(db);
    expect(await listHistoryEntries(db)).toEqual([]);
  });

  it('a failed save rejects with a HistorySaveError carrying the storage estimate (spec §14.7)', async () => {
    db.close();
    await expect(saveHistoryEntry(db, makeHistoryEntry())).rejects.toBeInstanceOf(HistorySaveError);
  });

  describe('the autosave ring', () => {
    // A raw bulk insert in one transaction — never through `saveHistoryEntry`, so it never prunes
    // — used only to seed the *background* of unnamed autosaves a test needs to already exist.
    // `store.add()` on an autoIncrement store assigns keys in call order, so against a fresh
    // `beforeEach` database the seeded ids are always `1..count`. The one write that must actually
    // exercise pruning — the entry that pushes the count past `AUTOSAVE_KEEP` — still goes through
    // the real `saveHistoryEntry`; seeding a hundred-odd rows through it too was only ever
    // incidental to what these tests check, and cost a real ~3-5s of `fake-indexeddb` transaction
    // overhead per test for it.
    function seedRawAutosaves(count: number, startSavedAt = 0): Promise<void> {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_HISTORY, 'readwrite');
        const store = tx.objectStore(STORE_HISTORY);
        for (let i = 0; i < count; i++) {
          store.add(makeHistoryEntry({ origin: 'auto', name: null, savedAt: startSavedAt + i }));
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }

    it('prunes unnamed autosaves beyond AUTOSAVE_KEEP, oldest first, inside the write transaction', async () => {
      await seedRawAutosaves(AUTOSAVE_KEEP + 4); // ids 1..AUTOSAVE_KEEP+4, savedAt 0..AUTOSAVE_KEEP+3
      const triggerId = await saveHistoryEntry(
        db,
        makeHistoryEntry({ origin: 'auto', name: null, savedAt: AUTOSAVE_KEEP + 4 }),
      );
      expect(triggerId).toBe(AUTOSAVE_KEEP + 5);

      const remaining = await listHistoryEntries(db);
      const remainingIds = new Set(remaining.map((e) => e.record.id));
      expect(remainingIds.size).toBe(AUTOSAVE_KEEP);

      // The five oldest (lowest id / savedAt, seeded first) were evicted...
      for (let id = 1; id <= 5; id++) expect(remainingIds.has(id)).toBe(false);
      // ...and the rest, including the trigger write itself, survive.
      for (let id = 6; id <= triggerId; id++) expect(remainingIds.has(id)).toBe(true);
    });

    it('never evicts manual saves or named autosaves, even once they would exceed AUTOSAVE_KEEP', async () => {
      const manualId = await saveHistoryEntry(
        db,
        makeHistoryEntry({ origin: 'manual', name: null, savedAt: -1 }),
      );
      const namedId = await saveHistoryEntry(
        db,
        makeHistoryEntry({ origin: 'auto', name: 'a keeper', savedAt: -2 }),
      );

      await seedRawAutosaves(AUTOSAVE_KEEP + 4);
      await saveHistoryEntry(
        db,
        makeHistoryEntry({ origin: 'auto', name: null, savedAt: AUTOSAVE_KEEP + 4 }),
      );

      expect(await getHistoryEntry(db, manualId)).toBeDefined();
      expect(await getHistoryEntry(db, namedId)).toBeDefined();
    });

    it('a renamed autosave survives a prune that would otherwise have evicted it', async () => {
      const toKeep = await saveHistoryEntry(
        db,
        makeHistoryEntry({ origin: 'auto', name: null, savedAt: 0 }),
      );
      await renameHistoryEntry(db, toKeep, 'promoted');

      await seedRawAutosaves(AUTOSAVE_KEEP + 4, 1);
      await saveHistoryEntry(
        db,
        makeHistoryEntry({ origin: 'auto', name: null, savedAt: AUTOSAVE_KEEP + 5 }),
      );

      expect(await getHistoryEntry(db, toKeep)).toBeDefined();
    });
  });

  it('summaries are newest first and carry the win chance, or null without numbers', async () => {
    await saveHistoryEntry(db, makeHistoryEntry({ name: 'bare', savedAt: 1 }));
    await saveHistoryEntry(
      db,
      makeHistoryEntry({
        name: 'with numbers',
        savedAt: 2,
        aggregate: {
          fightsRun: 4,
          outcomeCounts: { 'creature-defeated': 1 },
        } as unknown as HistoryEntry['aggregate'],
      }),
    );
    const rows = await listHistorySummaries(db);
    expect(rows.map((r) => r.name)).toEqual(['with numbers', 'bare']);
    expect(rows[1]!.winChance).toBeNull();
    expect(rows[0]!.winChance).toBe(0.25);
  });
});
