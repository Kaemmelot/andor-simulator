/* THROWAWAY — the 05 protocol's shape, so the build emits a real worker chunk
   and the engine's weight is counted where it will actually land: one
   long-lived module worker, one live run at a time, a complete aggregate
   snapshot every STREAM_INTERVAL_MS, cancellation checked every
   CANCEL_CHECK_FIGHTS fights. */

import { runSlice, newAcc, deriveFightSeed } from './engine.js';

const STREAM_INTERVAL_MS = 100;
const CANCEL_CHECK_FIGHTS = 64;

let cancelled = false;
let runId = 0;

self.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === 'cancel') { cancelled = true; return; }
  if (msg.type !== 'run') return;

  const { cfg, runSeed, fights, id } = msg;
  runId = id;
  cancelled = false;

  const acc = newAcc(cfg.heroes.length);
  const counters = { yields: 0, rounds: 0, logEntries: 0 };
  let i = 0;
  let lastPost = performance.now();

  while (i < fights) {
    const to = Math.min(fights, i + CANCEL_CHECK_FIGHTS);
    runSlice(cfg, runSeed, i, to, acc, counters);
    i = to;
    if (cancelled) {
      self.postMessage({ type: 'done', id: runId, reason: 'user-stopped', fightsRun: i, acc });
      return;
    }
    const now = performance.now();
    if (now - lastPost >= STREAM_INTERVAL_MS) {
      lastPost = now;
      self.postMessage({ type: 'progress', id: runId, fightsRun: i, acc });
    }
  }
  self.postMessage({ type: 'done', id: runId, reason: 'complete', fightsRun: i, acc });
};
