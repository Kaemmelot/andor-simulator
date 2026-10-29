// Exercises `createWorkerClient` against a mock `Worker` — never a real one, so these tests stay
// fast and run under jsdom (spec §11.1). What is being tested is the client's own bookkeeping:
// runId allocation, message forwarding, and the crash/respawn/unavailable state machine — not the
// simulation itself, which `sim.worker.test.ts` covers.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CANCEL_ACK_TIMEOUT_MS } from '../config';
import type { MainToWorkerMessage, RunOptions, WorkerToMainMessage } from '../protocol';
import { createWorkerClient } from './client';

class MockWorker {
  static instances: MockWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  posted: MainToWorkerMessage[] = [];

  constructor(
    public url: string | URL,
    public options?: WorkerOptions,
  ) {
    MockWorker.instances.push(this);
  }

  postMessage(message: MainToWorkerMessage): void {
    this.posted.push(message);
  }

  terminate(): void {}

  /** Test helper: pretend the worker sent `message` back. */
  emit(message: WorkerToMainMessage): void {
    this.onmessage?.({ data: message } as unknown as MessageEvent);
  }

  /** Test helper: pretend the worker died. */
  crash(): void {
    this.onerror?.({} as unknown as ErrorEvent);
  }
}

const runOptions: RunOptions = { stopping: { kind: 'fixed', fightCap: 10 } };

describe('createWorkerClient', () => {
  let originalWorker: typeof Worker | undefined;

  beforeEach(() => {
    originalWorker = globalThis.Worker;
    MockWorker.instances = [];
    // @ts-expect-error -- installing the test double for the duration of one test
    globalThis.Worker = MockWorker;
  });

  afterEach(() => {
    globalThis.Worker = originalWorker as typeof Worker;
  });

  it('spawns exactly one worker eagerly', () => {
    createWorkerClient();
    expect(MockWorker.instances).toHaveLength(1);
  });

  it('allocates monotonic runIds and posts a run message for each', () => {
    const client = createWorkerClient();
    const state = {} as never;
    const first = client.run(state, runOptions);
    const second = client.run(state, runOptions);
    expect(second).toBe(first + 1);

    const worker = MockWorker.instances[0]!;
    expect(worker.posted).toEqual([
      { type: 'run', runId: first, state, options: runOptions },
      { type: 'run', runId: second, state, options: runOptions },
    ]);
  });

  it('forwards a cancel to the worker', () => {
    const client = createWorkerClient();
    const runId = client.run({} as never, runOptions);
    client.cancel(runId, 'user-stopped');

    const worker = MockWorker.instances[0]!;
    expect(worker.posted.at(-1)).toEqual({ type: 'cancel', runId, reason: 'user-stopped' });
  });

  it('forwards worker messages for the current run to every subscriber, untouched', () => {
    const client = createWorkerClient();
    const runId = client.run({} as never, runOptions);
    const received: WorkerToMainMessage[] = [];
    client.subscribe((message) => received.push(message));

    const worker = MockWorker.instances[0]!;
    const done: WorkerToMainMessage = {
      type: 'done',
      runId,
      aggregate: { fights: 0 } as never,
      fightsRun: 10,
      reason: 'cap',
      runSeed: 5,
      elapsedMs: 12,
    };
    worker.emit(done);

    expect(received).toEqual([done]);
  });

  it('an unsubscribe stops further delivery', () => {
    const client = createWorkerClient();
    const runId = client.run({} as never, runOptions);
    const received: WorkerToMainMessage[] = [];
    const unsubscribe = client.subscribe((message) => received.push(message));
    unsubscribe();

    MockWorker.instances[0]!.emit({
      type: 'progress',
      runId,
      aggregate: {} as never,
      fightsCompleted: 1,
    });
    expect(received).toHaveLength(0);
  });

  it('drops a message carrying a stale runId, per side of the boundary (spec §11.2)', () => {
    const client = createWorkerClient();
    const staleRunId = client.run({} as never, runOptions);
    const currentRunId = client.run({} as never, runOptions);
    expect(currentRunId).toBe(staleRunId + 1);

    const received: WorkerToMainMessage[] = [];
    client.subscribe((message) => received.push(message));

    const worker = MockWorker.instances[0]!;
    worker.emit({
      type: 'progress',
      runId: staleRunId,
      aggregate: {} as never,
      fightsCompleted: 1,
    });
    worker.emit({
      type: 'progress',
      runId: currentRunId,
      aggregate: {} as never,
      fightsCompleted: 2,
    });

    expect(received).toEqual([
      { type: 'progress', runId: currentRunId, aggregate: {}, fightsCompleted: 2 },
    ]);
  });

  it('respawns once after a crash and surfaces an error for the in-flight run', () => {
    const client = createWorkerClient();
    const received: WorkerToMainMessage[] = [];
    client.subscribe((message) => received.push(message));

    const runId = client.run({} as never, runOptions);
    MockWorker.instances[0]!.crash();

    expect(MockWorker.instances).toHaveLength(2);
    expect(received).toEqual([
      { type: 'error', runId, message: expect.any(String), fightIndex: -1, fightSeed: -1 },
    ]);

    // The respawned worker is live: a further run reaches it.
    client.run({} as never, runOptions);
    expect(MockWorker.instances[1]!.posted).toHaveLength(1);
  });

  it('gives up after a second crash and reports simulations unavailable', () => {
    const client = createWorkerClient();
    const received: WorkerToMainMessage[] = [];
    client.subscribe((message) => received.push(message));

    client.run({} as never, runOptions);
    MockWorker.instances[0]!.crash();
    MockWorker.instances[1]!.crash();

    expect(MockWorker.instances).toHaveLength(2);
    expect(received.at(-1)).toEqual({ type: 'unavailable', message: expect.any(String) });

    received.length = 0;
    client.run({} as never, runOptions);
    expect(received).toEqual([{ type: 'unavailable', message: expect.any(String) }]);
  });

  it('reports unavailable instead of throwing when Worker does not exist', () => {
    // @ts-expect-error -- simulating an environment without Worker support
    globalThis.Worker = undefined;
    const client = createWorkerClient();
    const received: WorkerToMainMessage[] = [];
    client.subscribe((message) => received.push(message));

    client.run({} as never, runOptions);
    expect(received).toEqual([{ type: 'unavailable', message: expect.any(String) }]);
  });

  describe('the terminate() backstop (spec §11.4)', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('does not terminate a worker that acknowledges the cancel in time', () => {
      const client = createWorkerClient();
      const runId = client.run({} as never, runOptions);
      const worker = MockWorker.instances[0]!;
      const terminateSpy = vi.spyOn(worker, 'terminate');

      client.cancel(runId, 'user-stopped');
      worker.emit({
        type: 'cancelled',
        runId,
        reason: 'user-stopped',
        aggregate: {} as never,
        fightsRun: 5,
      });
      vi.advanceTimersByTime(CANCEL_ACK_TIMEOUT_MS);

      expect(terminateSpy).not.toHaveBeenCalled();
      expect(MockWorker.instances).toHaveLength(1);
    });

    it('does not terminate a worker that is busy with the run that superseded the cancelled one', () => {
      // The worker drops a superseded run silently rather than acknowledging it (spec §11.2), so
      // the superseding run's own messages are the only proof of life the client gets.
      const client = createWorkerClient();
      const firstRunId = client.run({} as never, runOptions);
      const worker = MockWorker.instances[0]!;
      const terminateSpy = vi.spyOn(worker, 'terminate');

      client.cancel(firstRunId, 'superseded');
      const secondRunId = client.run({} as never, runOptions);
      worker.emit({
        type: 'progress',
        runId: secondRunId,
        aggregate: {} as never,
        fightsCompleted: 64,
      });
      vi.advanceTimersByTime(CANCEL_ACK_TIMEOUT_MS);

      expect(terminateSpy).not.toHaveBeenCalled();
      expect(MockWorker.instances).toHaveLength(1);
    });

    it('terminates and respawns once when a cancel is never acknowledged', () => {
      const client = createWorkerClient();
      const received: WorkerToMainMessage[] = [];
      client.subscribe((message) => received.push(message));

      const runId = client.run({} as never, runOptions);
      const worker = MockWorker.instances[0]!;
      const terminateSpy = vi.spyOn(worker, 'terminate');

      client.cancel(runId, 'user-stopped');
      vi.advanceTimersByTime(CANCEL_ACK_TIMEOUT_MS);

      expect(terminateSpy).toHaveBeenCalledOnce();
      expect(MockWorker.instances).toHaveLength(2);
      expect(received).toEqual([
        { type: 'error', runId, message: expect.any(String), fightIndex: -1, fightSeed: -1 },
      ]);

      // A second unacknowledged cancel gives up, matching the ordinary crash path's "respawn
      // once" rule.
      const secondRunId = client.run({} as never, runOptions);
      client.cancel(secondRunId, 'user-stopped');
      vi.advanceTimersByTime(CANCEL_ACK_TIMEOUT_MS);

      expect(MockWorker.instances).toHaveLength(2);
      expect(received.at(-1)).toEqual({ type: 'unavailable', message: expect.any(String) });
    });
  });
});
