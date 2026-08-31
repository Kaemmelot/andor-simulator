// The `settings` store: key-value, one record per preference (spec §14.9).

import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from './db';
import { getAllSettings, getSetting, setSetting } from './settings';

describe('settings', () => {
  let db: IDBDatabase;

  beforeEach(async () => {
    db = await openDatabase(new IDBFactory());
  });

  afterEach(() => {
    db.close();
  });

  it('returns undefined for a setting never written', async () => {
    expect(await getSetting(db, 'locale')).toBeUndefined();
  });

  it('round-trips a written setting', async () => {
    await setSetting(db, 'locale', 'de');
    expect(await getSetting(db, 'locale')).toBe('de');
  });

  it('a later set overwrites, not merges', async () => {
    await setSetting(db, 'textSizePx', 16);
    await setSetting(db, 'textSizePx', 20);
    expect(await getSetting(db, 'textSizePx')).toBe(20);
  });

  it('getAll returns every written setting, keyed by name', async () => {
    await setSetting(db, 'locale', 'de');
    await setSetting(db, 'theme', 'aged-leather');
    expect(await getAllSettings(db)).toEqual({ locale: 'de', theme: 'aged-leather' });
  });
});
