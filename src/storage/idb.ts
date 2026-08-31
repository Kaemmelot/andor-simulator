// Thin promise wrappers around the raw IDBRequest / IDBTransaction callback API — no dependency
// added for this, since every use here is a handful of lines (spec §2.3: storage may only import
// config, engine types and protocol types).

export function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('storage: request failed'));
  });
}

/** Resolves once `transaction` completes; rejects on `abort` / `error`. Awaiting this rather than
 *  the last request in a transaction is what lets pruning run *inside* the same transaction as the
 *  write that triggered it (spec §14.7) while still reporting one clean promise to the caller. */
export function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('storage: transaction failed'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('storage: transaction aborted'));
  });
}
