// The no-storage fallback (spec §14.10). These are the properties `createAppState` relies on when
// it boots against this instead of IndexedDB: every method resolves, a written live record reads
// back, and the history ring behaves the way the real store's does for the operations the UI
// offers. What it deliberately does *not* do is persist — that is the whole point, and the app
// tells the user so.

import { describe, expect, it } from 'vitest';
import { makeHistoryEntry, makeLiveRecord } from './__fixtures__/state';
import { createMemoryStorage } from './memory';

describe('createMemoryStorage', () => {
  it('reads back nothing before anything is written', async () => {
    const storage = createMemoryStorage();
    expect(await storage.live.read()).toBeUndefined();
    expect(await storage.settings.getAll()).toEqual({});
    expect(storage.previousAppVersion).toBeUndefined();
  });

  it('round-trips the live record', async () => {
    const storage = createMemoryStorage();
    const record = makeLiveRecord();
    storage.live.write(record);
    await storage.live.flush();

    const loaded = await storage.live.read();
    expect(loaded?.record).toEqual(record);
    expect(loaded?.readOnly).toBe(false);
  });

  it('round-trips settings', async () => {
    const storage = createMemoryStorage();
    await storage.settings.set('textSizePx', 21);
    expect(await storage.settings.get('textSizePx')).toBe(21);
    expect(await storage.settings.getAll()).toEqual({ textSizePx: 21 });
  });

  it('assigns ids, lists newest first, and filters by mode', async () => {
    const storage = createMemoryStorage();
    const first = await storage.history.save(makeHistoryEntry({ mode: 'odds' }));
    const second = await storage.history.save(makeHistoryEntry({ mode: 'play' }));
    expect(second).toBeGreaterThan(first);

    const all = await storage.history.list();
    expect(all.map((loaded) => loaded.record.id)).toEqual([second, first]);
    const played = await storage.history.list({ mode: 'play' });
    expect(played.map((loaded) => loaded.record.id)).toEqual([second]);
  });

  it('renames, removes, and clears', async () => {
    const storage = createMemoryStorage();
    const id = await storage.history.save(makeHistoryEntry({ name: null }));
    await storage.history.rename(id, 'keep this');
    expect((await storage.history.get(id))?.record.name).toBe('keep this');

    await storage.history.remove(id);
    expect(await storage.history.get(id)).toBeUndefined();

    await storage.history.save(makeHistoryEntry());
    await storage.history.clearAll();
    expect(await storage.history.list()).toEqual([]);
  });

  it('removeAutosaves keeps named autosaves and manual entries', async () => {
    const storage = createMemoryStorage();
    const unnamed = await storage.history.save(makeHistoryEntry({ origin: 'auto', name: null }));
    const named = await storage.history.save(makeHistoryEntry({ origin: 'auto', name: 'keep' }));
    const manual = await storage.history.save(makeHistoryEntry({ origin: 'manual', name: null }));

    await storage.history.removeAutosaves();

    const ids = (await storage.history.list()).map((loaded) => loaded.record.id);
    expect(ids).not.toContain(unnamed);
    expect(ids).toContain(named);
    expect(ids).toContain(manual);
  });

  it('reports no quota warning — nothing is stored in the origin at all', async () => {
    expect(await createMemoryStorage().quota.checkEstimate()).toBeNull();
  });
});
