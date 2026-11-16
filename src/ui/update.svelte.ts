/**
 * The service-worker update's UI-facing state (spec §15.3). `src/pwa.ts` owns the registration and
 * writes here; `UpdateLamp` and `App` read. Kept apart so nothing under test imports the plugin's
 * virtual module.
 */
export const updateState = $state<{ ready: boolean; apply: (() => Promise<void>) | null }>({
  ready: false,
  apply: null,
});

/** Runs `fn` at most once per `intervalMs`; a call inside the window is dropped, not deferred. */
export function throttle(fn: () => void, intervalMs: number, now: () => number = Date.now) {
  let last = -Infinity;
  return () => {
    const t = now();
    if (t - last < intervalMs) return;
    last = t;
    fn();
  };
}

/**
 * The *Yes* path (spec §15.3): flush the live state (§14.8), then ask the new worker to take
 * over, then reload. The reload is unconditional — `flush` closes the database, so a tab that
 * stayed on after a lost skip-waiting message would silently fail every later save. A failed
 * flush does not strand the user on the old version either: the live state is persisted on every
 * step, so a reload loses at most the unapplied round sheet.
 */
export async function applyUpdate(
  flush: () => Promise<void>,
  reload: () => void = () => location.reload(),
): Promise<void> {
  await flush().catch((error: unknown) => console.warn('pwa: flush before update failed', error));
  await updateState
    .apply?.()
    .catch((error: unknown) => console.warn('pwa: skip-waiting failed', error));
  reload();
}
