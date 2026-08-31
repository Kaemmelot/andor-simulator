// `navigator.storage` — persistence and quota (spec §14.7). Numbers only, same discipline as
// `stats` (spec §8.5): formatting a warning message is a UI concern, not storage's.

import { STORAGE_WARN_FRACTION } from '../config';

/** The `StorageManager` behind `navigator.storage`, or `undefined` in an environment that has
 *  none — shared by `requestPersistentStorage` and `checkStorageEstimate` so neither repeats the
 *  `typeof navigator === 'undefined'` guard. */
function storageManager(): StorageManager | undefined {
  return typeof navigator === 'undefined' ? undefined : navigator.storage;
}

/** `navigator.storage.persist()`, called once on first save so the origin is not evicted under
 *  pressure. `false` (never a throw) in an environment without the API. */
export async function requestPersistentStorage(): Promise<boolean> {
  const manager = storageManager();
  if (manager?.persist === undefined) return false;
  return manager.persist();
}

export interface StorageWarning {
  usageBytes: number;
  quotaBytes: number;
  fraction: number;
}

/** `navigator.storage.estimate()`, called at startup and on any failed save. `null` when under
 *  `STORAGE_WARN_FRACTION` or when the API is unavailable — the caller only ever has to handle
 *  "no warning" and "a warning naming real numbers", never a generic full-storage message. */
export async function checkStorageEstimate(): Promise<StorageWarning | null> {
  const manager = storageManager();
  if (manager?.estimate === undefined) return null;
  const { usage, quota } = await manager.estimate();
  if (usage === undefined || quota === undefined || quota <= 0) return null;

  const fraction = usage / quota;
  if (fraction <= STORAGE_WARN_FRACTION) return null;
  return { usageBytes: usage, quotaBytes: quota, fraction };
}
