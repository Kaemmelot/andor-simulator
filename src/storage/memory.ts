// The storage the app runs on when there is no storage (spec §14, added after ticket 14).
//
// `openStorage()` can fail in two ways that are not bugs: it can *throw* (Firefox's private
// windows refuse `indexedDB.open` outright) and it can be too slow to matter. Either was fatal
// before this file existed, because `createAppState` awaits the open before it renders anything:
// a browser without IndexedDB did not get a degraded simulator, it got a loading message forever.
//
// The render harness's three tickets of "Wird geladen ..." screenshots were the *second* kind, but
// not for the reason first written down here: headless Chromium does not block IndexedDB. Its
// `--virtual-time-budget` clock fast-forwards past the open instead (spec §14.10). The harness now
// asks for this storage directly with `storage=memory`.
//
// This is a complete `AndorStorage` that keeps everything in one object and loses it on reload.
// Every method resolves; nothing rejects. It is not a mock — it ships, and `createAppState` falls
// back to it (spec §14.9's settings included, which is why a settings map is here at all).

import { summarizeHistoryEntry } from './history';
import type { AndorStorage } from './index';
import type { HistoryEntry, LiveRecord, SettingKey } from './types';

export function createMemoryStorage(): AndorStorage {
  let live: LiveRecord | undefined;
  const history = new Map<number, HistoryEntry>();
  const settings = new Map<SettingKey, unknown>();
  let nextId = 1;

  return {
    live: {
      read: () =>
        Promise.resolve(
          live === undefined ? undefined : { record: live, warnings: [], readOnly: false },
        ),
      write: (record) => {
        live = record;
      },
      flush: () => Promise.resolve(),
      // Nothing else can be writing: there is no database and no broadcast channel, so a remote
      // update and a failed save are both unreachable rather than merely unlikely. Both return
      // the unsubscribe function their contract promises anyway.
      onRemoteUpdate: () => () => {},
      onSaveFailed: () => () => {},
      destroy: () => {},
    },
    history: {
      save: (entry) => {
        const id = nextId++;
        history.set(id, { ...entry, id });
        return Promise.resolve(id);
      },
      list: (filter) =>
        Promise.resolve(
          [...history.values()]
            .filter((entry) => filter?.mode === undefined || entry.mode === filter.mode)
            .sort((a, b) => b.id - a.id)
            .map((record) => ({ record, warnings: [], readOnly: false })),
        ),
      summaries: () =>
        Promise.resolve(
          [...history.values()].sort((a, b) => b.id - a.id).map(summarizeHistoryEntry),
        ),
      get: (id) => {
        const record = history.get(id);
        return Promise.resolve(
          record === undefined ? undefined : { record, warnings: [], readOnly: false },
        );
      },
      rename: (id, name) => {
        const entry = history.get(id);
        if (entry !== undefined) history.set(id, { ...entry, name });
        return Promise.resolve();
      },
      remove: (id) => {
        history.delete(id);
        return Promise.resolve();
      },
      removeAutosaves: () => {
        for (const [id, entry] of history) {
          if (entry.origin === 'auto' && entry.name === null) history.delete(id);
        }
        return Promise.resolve();
      },
      clearAll: () => {
        history.clear();
        return Promise.resolve();
      },
    },
    settings: {
      get: <T>(key: SettingKey) => Promise.resolve(settings.get(key) as T | undefined),
      set: (key, value) => {
        settings.set(key, value);
        return Promise.resolve();
      },
      getAll: () =>
        Promise.resolve(Object.fromEntries(settings) as Partial<Record<SettingKey, unknown>>),
    },
    // No database, so no quota to be near: the warning this would raise is about *this* origin's
    // usage, and nothing here is stored in the origin at all.
    quota: { checkEstimate: () => Promise.resolve(null) },
    previousAppVersion: undefined,
    close: () => Promise.resolve(),
  };
}
