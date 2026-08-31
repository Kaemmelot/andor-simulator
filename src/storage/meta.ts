// The `meta` store: the `appVersion` that last opened the database, so a release is detectable
// without inspecting entries (spec §14.3).

import { META_KEY_APP_VERSION, STORE_META } from './db';
import { requestToPromise, transactionDone } from './idb';

/** Records `appVersion` as the version that just opened the database and returns whatever was
 *  recorded before this call (`undefined` on a first-ever open). */
export async function recordAppVersionOpened(
  db: IDBDatabase,
  appVersion: string,
): Promise<string | undefined> {
  const tx = db.transaction(STORE_META, 'readwrite');
  const store = tx.objectStore(STORE_META);
  const previous = await requestToPromise(store.get(META_KEY_APP_VERSION));
  store.put(appVersion, META_KEY_APP_VERSION);
  await transactionDone(tx);
  return previous as string | undefined;
}
