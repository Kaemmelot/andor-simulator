// The single-writer queue spec §14.6 asks for: at most one write in flight, writes arriving
// during it collapse into one trailing write, no debounce timer. `write` is given only the latest
// value — a whole-document `put`, never an increment — so a value pushed while a write is in
// flight simply replaces whatever was queued to go next.

export interface WriteQueue<T> {
  /** Enqueues `value`. Returns immediately; never awaited by the caller on the hot path. */
  push(value: T): void;
  /** Resolves once every write pushed so far — in flight or trailing — has completed. Used for
   *  the unconditional flush on `pagehide` / `visibilitychange` (spec §14.6) and before closing
   *  the connection on `onversionchange` (spec §14.8). */
  flush(): Promise<void>;
}

/**
 * `write` must never throw / reject in a way the caller needs to observe synchronously — it owns
 * its own error handling (spec §14.7: a failed save is where the storage estimate gets checked).
 * A rejection here is swallowed so one failed write can never wedge the queue for the writes that
 * follow it.
 */
export function createWriteQueue<T>(write: (value: T) => Promise<void>): WriteQueue<T> {
  let inFlight: Promise<void> | null = null;
  let trailing: { value: T } | null = null;

  function runNext(): void {
    const next = trailing;
    if (next === null) return;
    trailing = null;
    inFlight = write(next.value)
      .catch((error: unknown) => console.error('storage: queued write failed', error))
      .then(() => {
        inFlight = null;
        runNext();
      });
  }

  return {
    push(value) {
      trailing = { value };
      if (inFlight === null) runNext();
    },
    async flush() {
      while (inFlight !== null || trailing !== null) {
        if (inFlight === null) runNext();
        await inFlight;
      }
    },
  };
}
