// Opening the `andor` database and wiring the multi-tab lifecycle (spec §14.3, §14.8).
// `db.version` bumps only for stores and indexes; `onupgradeneeded` never touches entry contents —
// migrating a record's shape is the lenient reader's job (`./reader.ts`), run lazily on read.

import { DB_VERSION } from '../config';

export const DB_NAME = 'andor';

export const STORE_LIVE = 'live';
export const STORE_HISTORY = 'history';
export const STORE_SETTINGS = 'settings';
export const STORE_META = 'meta';

export const LIVE_KEY = 'live';
export const META_KEY_APP_VERSION = 'appVersion';

export const INDEX_SAVED_AT = 'savedAt';
export const INDEX_MODE_SAVED_AT = 'mode_savedAt';
export const INDEX_ORIGIN_SAVED_AT = 'origin_savedAt';

function upgrade(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(STORE_LIVE)) {
    db.createObjectStore(STORE_LIVE);
  }
  if (!db.objectStoreNames.contains(STORE_HISTORY)) {
    const history = db.createObjectStore(STORE_HISTORY, { keyPath: 'id', autoIncrement: true });
    history.createIndex(INDEX_SAVED_AT, 'savedAt');
    history.createIndex(INDEX_MODE_SAVED_AT, ['mode', 'savedAt']);
    history.createIndex(INDEX_ORIGIN_SAVED_AT, ['origin', 'savedAt']);
  }
  if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
    db.createObjectStore(STORE_SETTINGS);
  }
  if (!db.objectStoreNames.contains(STORE_META)) {
    db.createObjectStore(STORE_META);
  }
}

export interface OpenDatabaseHandlers {
  /** Awaited before the connection closes — spec §14.8: "flushes the live state" is the first of
   *  the three things `onversionchange` must do, while the connection is still open to write with. */
  flushBeforeClose?: () => void | Promise<void>;
  /** Called once the connection has been closed — spec §14.8's third step: show a blocking
   *  "a new version is available — reload" panel rather than continuing against a closed database. */
  onVersionChange?: () => void;
  /** This tab is trying to upgrade but another tab's connection is blocking it — spec §14.8: "close
   *  the other tab" rather than hanging silently. */
  onBlocked?: () => void;
}

/** Opens (and if necessary creates) the `andor` database, wiring `onversionchange` /
 * `onblocked` per spec §14.8. Resolves once the connection is ready. */
export function openDatabase(
  indexedDBFactory: IDBFactory,
  handlers: OpenDatabaseHandlers = {},
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDBFactory.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => upgrade(request.result);

    request.onblocked = () => handlers.onBlocked?.();

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        void Promise.resolve(handlers.flushBeforeClose?.()).finally(() => {
          db.close();
          handlers.onVersionChange?.();
        });
      };
      resolve(db);
    };

    request.onerror = () => reject(request.error ?? new Error('storage: failed to open database'));
  });
}
