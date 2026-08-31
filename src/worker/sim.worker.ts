// The only file that may postMessage (spec §2.3, §11). Runs N fights from a template battle
// state and streams aggregates back; nothing per-fight ever crosses the boundary (spec §11.3).
//
// `odds` writes no log at all (spec §5.8): a fight's log is rebuilt from the round-0 template on
// every `reseed` and simply discarded when the next fight reseeds over it — it is never read here
// and never posted.

import { CANCEL_CHECK_FIGHTS, SCHEMA_VERSION, STREAM_INTERVAL_MS } from '../config';
import {
  type Answer,
  type BattleState,
  type HeroKind,
  deriveFightSeed,
  effectiveWillpower,
  reseed,
  step,
} from '../engine';
import { policy } from '../engine/policy';
import type {
  CancelReason,
  MainToWorkerMessage,
  RunOptions,
  WorkerToMainMessage,
} from '../protocol';
import { type Aggregate, type FightResult, addFight, createAggregate } from '../stats';

let activeRunId: number | null = null;
let cancelRequested: { runId: number; reason: CancelReason } | null = null;

function post(message: WorkerToMainMessage): void {
  self.postMessage(message);
}

// A standalone function, not an inline check: `cancelRequested = null` a few lines above `runId`'s
// use site otherwise makes TypeScript's control-flow analysis narrow this module `let` to `never`
// across the `await` in between, since nothing in `runFights` itself ever reassigns it back.
function takeCancelReason(runId: number): CancelReason | null {
  if (cancelRequested !== null && cancelRequested.runId === runId) {
    return cancelRequested.reason;
  }
  return null;
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * One fight, from `deriveFightSeed(runSeed, index)` to a resolved outcome (spec §11.5). Pure and
 * exported so it can be reused headlessly (no worker, no `postMessage`) — the same code path the
 * worker's own loop drives.
 */
export function simulateOneFight(template: BattleState, index: number, seed: number): FightResult {
  const state = reseed(template, seed);
  // A hero stops participating via a voluntary DP-RETREAT/DP-OVERTIME answer or an R7 knock-out;
  // the decision log carries no `hero` field (spec §5.8), so the only reliable signal is watching
  // the decision points as they are answered.
  const leftVoluntarily = new Set<HeroKind>();

  let result = step(state);
  while (result.kind !== 'done') {
    if (result.kind === 'ready') {
      result = step(result.state);
      continue;
    }
    const point = result.at;
    const answer: Answer = policy(point, result.state);
    if (point.id === 'DP-RETREAT' && answer.value === 'leave') leftVoluntarily.add(point.hero);
    if (point.id === 'DP-OVERTIME' && answer.value === 'withdraw') leftVoluntarily.add(point.hero);
    result = step(result.state, answer);
  }

  const finalState = result.state;
  if (finalState.outcome === null) {
    throw new Error('sim.worker: a fight ended without an outcome');
  }

  return {
    index,
    outcome: finalState.outcome,
    rounds: finalState.round,
    heroes: finalState.heroes.map((hero) => ({
      kind: hero.kind,
      knockedOut: !hero.participating && !leftVoluntarily.has(hero.kind),
      willpowerLeft: effectiveWillpower(hero),
    })),
    // Dragon fights are out of scope until ticket 21; `step` already rejects `'lives'` creatures.
    itemLost: false,
  };
}

function errorMessage(
  runId: number,
  error: unknown,
  fightIndex: number,
  fightSeed: number,
): WorkerToMainMessage {
  return {
    type: 'error',
    runId,
    message: error instanceof Error ? error.message : String(error),
    fightIndex,
    fightSeed,
  };
}

function bail(runId: number, template: BattleState, text: string): void {
  post(errorMessage(runId, new Error(text), 0, deriveFightSeed(template.seed, 0)));
}

async function runFights(runId: number, template: BattleState, options: RunOptions): Promise<void> {
  activeRunId = runId;
  cancelRequested = null;

  if (template.schemaVersion !== SCHEMA_VERSION) {
    bail(
      runId,
      template,
      `sim.worker: stale schemaVersion "${template.schemaVersion}" (worker expects "${SCHEMA_VERSION}") — reload to pick up the update`,
    );
    return;
  }

  if (options.stopping.kind !== 'fixed') {
    bail(runId, template, 'sim.worker: adaptive stopping is not implemented until ticket 08');
    return;
  }

  const runSeed = template.seed;
  const fightCap = options.stopping.fightCap;
  const startTime = performance.now();
  let lastStreamTime = startTime;
  let aggregate: Aggregate = createAggregate(template.heroes.map((hero) => hero.kind));
  let i = 0;

  while (i < fightCap) {
    const batchEnd = Math.min(i + CANCEL_CHECK_FIGHTS, fightCap);
    for (; i < batchEnd; i += 1) {
      const seed = deriveFightSeed(runSeed, i);
      let fight: FightResult;
      try {
        fight = simulateOneFight(template, i, seed);
      } catch (error) {
        post(errorMessage(runId, error, i, seed));
        return;
      }
      aggregate = addFight(aggregate, fight);
    }

    // Yields to the event loop so a queued `cancel` (or a superseding `run`) gets processed —
    // without this, the synchronous fight loop would never let `self.onmessage` run, and
    // cancellation would never land within a batch (spec §11.4).
    await yieldToEventLoop();

    // A stale run left over from a message ordering race — the caller has already moved on.
    if (activeRunId !== runId) return;

    const cancelReason = takeCancelReason(runId);
    if (cancelReason !== null) {
      post(
        cancelReason === 'user-stopped'
          ? { type: 'cancelled', runId, reason: cancelReason, aggregate, fightsRun: i }
          : { type: 'cancelled', runId, reason: cancelReason },
      );
      return;
    }

    const now = performance.now();
    if (now - lastStreamTime >= STREAM_INTERVAL_MS) {
      post({ type: 'progress', runId, aggregate, fightsCompleted: i });
      lastStreamTime = now;
    }
  }

  post({
    type: 'done',
    runId,
    aggregate,
    fightsRun: i,
    reason: 'cap',
    runSeed,
    elapsedMs: performance.now() - startTime,
  });
}

// Guarded, not unconditional: `simulateOneFight` above is imported headlessly under plain Node
// (scripts/run-odds.ts, spec §11's "verifiable headlessly" requirement), where no `self` exists.
// In every real worker context `self` is always defined, so this registers unconditionally there.
if (typeof self !== 'undefined') {
  self.onmessage = (event: MessageEvent<MainToWorkerMessage>) => {
    const message = event.data;
    if (message.type === 'cancel') {
      cancelRequested = { runId: message.runId, reason: message.reason };
      return;
    }
    void runFights(message.runId, message.state, message.options);
  };
}
