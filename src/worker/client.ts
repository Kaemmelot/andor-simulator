// Main-thread wrapper around the sim worker: ships messages, tracks the one live worker, and
// never simulates itself (spec §2.3, §11.1). `createWorkerClient` is a factory rather than a
// module-level singleton so the composition root controls exactly when the worker is spawned
// ("spawned eagerly at app start" means "once, when the app starts" — not "once, on first
// import") and so it can be constructed fresh in tests.

import { CANCEL_ACK_TIMEOUT_MS } from '../config';
import type {
  CancelReason,
  MainToWorkerMessage,
  RunOptions,
  WorkerToMainMessage,
} from '../protocol';

// `BattleState` reaches this file only through the `run` message's own shape (spec §2.3:
// worker/client may import config and protocol, never engine directly).
type BattleState = Extract<MainToWorkerMessage, { type: 'run' }>['state'];

export interface WorkerClient {
  /** Ships a run request and returns its monotonic `runId`. Never throws, never disabled — a slow
   *  run must stay abandonable (spec §11.7). */
  run(state: BattleState, options: RunOptions): number;
  cancel(runId: number, reason: CancelReason): void;
  subscribe(listener: (message: WorkerToMainMessage) => void): () => void;
}

interface PendingRun {
  runId: number;
  state: BattleState;
  options: RunOptions;
}

function post(worker: Worker, message: MainToWorkerMessage): void {
  worker.postMessage(message);
}

/** Spawns the one long-lived worker eagerly and returns a client bound to it. */
export function createWorkerClient(): WorkerClient {
  const listeners = new Set<(message: WorkerToMainMessage) => void>();
  let nextRunId = 1;
  let worker: Worker | null = null;
  let pendingRun: PendingRun | null = null;
  let hasCrashedOnce = false;
  let unavailable = false;
  // The runId of the most recent `run()` call — both sides drop anything carrying a stale runId
  // (spec §11.2); this is the client's half of that rule.
  let currentRunId: number | null = null;
  let pendingCancelRunId: number | null = null;
  let cancelTimeoutHandle: ReturnType<typeof setTimeout> | null = null;

  function emit(message: WorkerToMainMessage): void {
    for (const listener of listeners) listener(message);
  }

  function clearCancelTimeout(): void {
    if (cancelTimeoutHandle !== null) clearTimeout(cancelTimeoutHandle);
    cancelTimeoutHandle = null;
    pendingCancelRunId = null;
  }

  function handleWorkerMessage(message: WorkerToMainMessage): void {
    // The acknowledgment itself is evidence the worker is alive, even for a runId the client has
    // since moved on from — checked before the staleness drop below, or a merely-slow (not stuck)
    // worker would still get killed by the backstop once its timeout elapses.
    if (message.type === 'cancelled' && message.runId === pendingCancelRunId) {
      clearCancelTimeout();
    }
    if ('runId' in message && message.runId !== currentRunId) return;
    emit(message);
  }

  function flushPending(): void {
    if (worker !== null && pendingRun !== null) {
      const run = pendingRun;
      pendingRun = null;
      post(worker, { type: 'run', runId: run.runId, state: run.state, options: run.options });
    }
  }

  function spawn(): void {
    if (typeof Worker === 'undefined') {
      unavailable = true;
      return;
    }
    try {
      const spawned = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
      spawned.onmessage = (event: MessageEvent<WorkerToMainMessage>) =>
        handleWorkerMessage(event.data);
      spawned.onerror = () => handleCrash();
      worker = spawned;
    } catch {
      unavailable = true;
      return;
    }
    flushPending();
  }

  // On an uncaught crash, respawn exactly once and surface what happened; a second crash gives
  // up and reports simulations as unavailable — `play` still works either way (spec §11.1).
  function handleCrash(): void {
    worker = null;
    clearCancelTimeout();
    if (hasCrashedOnce) {
      unavailable = true;
      emit({
        type: 'unavailable',
        message:
          'The simulation worker crashed twice and could not be restarted. play still works.',
      });
      return;
    }
    hasCrashedOnce = true;
    if (currentRunId !== null) {
      emit({
        type: 'error',
        runId: currentRunId,
        message: 'sim.worker: the worker crashed and is restarting',
        fightIndex: -1,
        fightSeed: -1,
      });
    }
    spawn();
  }

  spawn();

  return {
    run(state, options) {
      const runId = nextRunId;
      nextRunId += 1;
      currentRunId = runId;

      if (unavailable) {
        emit({
          type: 'unavailable',
          message: 'This browser cannot run simulations. play still works.',
        });
        return runId;
      }

      if (worker !== null) {
        post(worker, { type: 'run', runId, state, options });
      } else {
        pendingRun = { runId, state, options };
      }
      return runId;
    },

    cancel(runId, reason) {
      if (pendingRun !== null && pendingRun.runId === runId) {
        pendingRun = null;
        return;
      }
      if (worker === null) return;

      post(worker, { type: 'cancel', runId, reason });

      // `terminate()` is a bug backstop, never the normal path (spec §11.4): cooperative
      // cancellation acks within one batch, so this only ever fires against a worker that has
      // stopped yielding entirely.
      pendingCancelRunId = runId;
      if (cancelTimeoutHandle !== null) clearTimeout(cancelTimeoutHandle);
      cancelTimeoutHandle = setTimeout(() => {
        cancelTimeoutHandle = null;
        pendingCancelRunId = null;
        worker?.terminate();
        // A stuck worker is treated the same as an uncaught crash (spec §11.1): respawn once,
        // surface the failure, give up on a second occurrence.
        handleCrash();
      }, CANCEL_ACK_TIMEOUT_MS);
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
