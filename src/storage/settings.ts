// The `settings` store: key-value, one record per preference (spec §14.9).

import { STORE_SETTINGS } from './db';
import { requestToPromise, transactionDone } from './idb';
import type { SettingKey } from './types';

export async function getSetting<T>(db: IDBDatabase, key: SettingKey): Promise<T | undefined> {
  const tx = db.transaction(STORE_SETTINGS, 'readonly');
  const value = await requestToPromise(tx.objectStore(STORE_SETTINGS).get(key));
  await transactionDone(tx);
  return value as T | undefined;
}

export async function setSetting<T>(db: IDBDatabase, key: SettingKey, value: T): Promise<void> {
  const tx = db.transaction(STORE_SETTINGS, 'readwrite');
  tx.objectStore(STORE_SETTINGS).put(value, key);
  await transactionDone(tx);
}

export async function getAllSettings(
  db: IDBDatabase,
): Promise<Partial<Record<SettingKey, unknown>>> {
  const tx = db.transaction(STORE_SETTINGS, 'readonly');
  const store = tx.objectStore(STORE_SETTINGS);
  const keys = await requestToPromise(store.getAllKeys());
  const values = await requestToPromise(store.getAll());
  await transactionDone(tx);

  const result: Partial<Record<SettingKey, unknown>> = {};
  keys.forEach((key, index) => {
    result[key as SettingKey] = values[index];
  });
  return result;
}
