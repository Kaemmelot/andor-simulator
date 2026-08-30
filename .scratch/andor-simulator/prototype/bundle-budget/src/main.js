/* 12: one composition root. Everything DOM-facing is wired here and nowhere
   else, so the engine stays importable by a worker with no DOM at all. */
import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { app } from './lib/state.svelte.js';

/* the worker is started here, not inside a component — the engine seam must
   not know about the UI (05, 12) */
const worker = new Worker(new URL('./engine/worker.js', import.meta.url), { type: 'module' });
worker.onmessage = (e) => {
  if (e.data.type === 'done') app.running = false;
};

/* PWA registration is prompt-based (12); imported lazily so the register
   helper is its own chunk and never blocks first paint */
if ('serviceWorker' in navigator) {
  import('virtual:pwa-register')
    .then(({ registerSW }) => {
      registerSW({
        immediate: false,
        onNeedRefresh() { app.updateReady = true; }
      });
    })
    .catch(() => {});
}

mount(App, { target: document.getElementById('app') });
