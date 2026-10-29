/// <reference types="vite-plugin-pwa/client" />
import { registerSW } from 'virtual:pwa-register';
import { UPDATE_CHECK_INTERVAL_MS } from './config';
import { throttle, updateState } from './ui/update.svelte';

/**
 * Service-worker registration (spec §15.3), `registerType: 'prompt'`: a waiting worker only raises
 * `updateState.ready`, which lights the lamp. Nothing reloads until the user says so. Checks run
 * once at startup and when the tab returns to the foreground, throttled; there is no timer.
 */
export function startPwa(): void {
  const applyUpdate = registerSW({
    onNeedRefresh() {
      updateState.ready = true;
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = throttle(
        () => void registration.update().catch(() => {}),
        UPDATE_CHECK_INTERVAL_MS,
      );
      check();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
    },
  });
  updateState.apply = () => applyUpdate(true);
}
