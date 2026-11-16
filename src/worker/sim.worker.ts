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
  type DecisionPoint,
  type HeroKind,
  deriveFightSeed,
  effectiveWillpower,
  playRound,
  reseed,
} from '../engine';
import { policy } from '../engine/policy';
import type {
  CancelReason,
  DoneReason,
  MainToWorkerMessage,
  RunOptions,
  WorkerToMainMessage,
} from '../protocol';
import {
  type Aggregate,
  type FightResult,
  addFight,
  createAggregate,
  wilsonEstimate,
} from '../stats';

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

// Yields to *this* worker's task queue between batches, so a queued `cancel` (or a superseding
// `run`) gets processed. A task, not a microtask: a microtask checkpoint runs before the event loop
// ever looks at `self.onmessage`, so cancellation would never land within a batch (spec §11.4).
//
// A MessagePort message, not `setTimeout(resolve, 0)`. Two reasons, one real and one about tools:
//
//   - A chain of nested timers is clamped: past nesting level 5 the HTML spec floors every
//     `setTimeout(…, 0)` at 4 ms, so the fight loop paid 4 ms of pure idle per `CANCEL_CHECK_FIGHTS`
//     fights — about 6 seconds across the §12.2 ceiling of 100 000 fights, spent doing nothing.
//     Posting to a port is a task with no timer and no clamp.
//   - Under `--virtual-time-budget` (the render harness, spec §13.9) a worker shares the page's
//     virtual clock, and a timer fires only when that clock advances. Measured with
//     .scratch/andor-simulator-build/probes/worker-loop-probe.html: with the harness holding the
//     clock, the timer version completed 3 yields while this version completed all 200. The rail
//     could not be photographed with numbers in it at all until this changed.
//
// The channel is module-level: one port pair for the worker's lifetime, rather than a new one per
// batch.
const yieldChannel = typeof MessageChannel === 'undefined' ? null : new MessageChannel();

function yieldToEventLoop(): Promise<void> {
  // No MessageChannel means a non-browser host (the headless Node path of spec §11); a timer is
  // the correct fallback there, where neither the clamp nor virtual time is in play.
  if (yieldChannel === null) return new Promise((resolve) => setTimeout(resolve, 0));
  return new Promise((resolve) => {
    yieldChannel.port1.onmessage = () => resolve();
    yieldChannel.port2.postMessage(0);
  });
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
  // An item leaves the battle permanently only through a card's item branch (spec §8.1.4, §9.6).
  let itemLost = false;

  const answerer = (point: DecisionPoint, roundStart: BattleState): Answer => {
    const answer = policy(point, roundStart);
    if (point.id === 'DP-RETREAT' && answer.value === 'leave') leftVoluntarily.add(point.hero);
    if (point.id === 'DP-OVERTIME' && answer.value === 'withdraw') leftVoluntarily.add(point.hero);
    if (answer.id === 'DP-CARD' && answer.value.kind === 'effect') {
      itemLost ||= (answer.value.allocation ?? []).some((entry) => entry.item !== undefined);
    }
    return answer;
  };

  let result = playRound(state, answerer);
  while (result.kind !== 'done') result = playRound(result.state, answerer);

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
    itemLost,
  };
}

function errorMessage(
  runId: number,
  error: unknown,
  fightIndex: number,
  fightSeed: number,
): WorkerToMainMessage {
  console.error(`sim.worker: fight ${fightIndex} (seed ${fightSeed}) failed`, error);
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

  const stopping = options.stopping;
  const runSeed = template.seed;
  // The loop's own bound: a manual run stops at its chosen cap, an auto-run at the unexposed
  // ceiling (spec §12.2) — `precision`/`budget` return out of the loop early, so reaching this
  // bound on an adaptive run always means `ceiling`.
  const loopBound = stopping.kind === 'fixed' ? stopping.fightCap : stopping.maxFights;
  const startTime = performance.now();
  let lastStreamTime = startTime;
  // Only heroes who start the fight: a benched hero would otherwise read as knocked out in every
  // fight, since he ends it not participating without ever having left.
  let aggregate: Aggregate = createAggregate(
    template.heroes.filter((hero) => hero.participating).map((hero) => hero.kind),
  );
  let i = 0;

  function done(reason: DoneReason, now: number): void {
    post({
      type: 'done',
      runId,
      aggregate,
      fightsRun: i,
      reason,
      runSeed,
      elapsedMs: now - startTime,
    });
  }

  while (i < loopBound) {
    const batchEnd = Math.min(i + CANCEL_CHECK_FIGHTS, loopBound);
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

    if (stopping.kind === 'adaptive') {
      // §12.2's first two conditions, checked in the table's order; `ceiling` is the loop bound
      // above and `user-stopped` was just ruled out. The governing statistic is win chance
      // alone (spec §12.2) — never the per-hero willpower interval, and never checked before the
      // fight floor, so an auto-run never delivers fewer fights than the manual ladder's smallest
      // rung (spec §12.2).
      if (
        i >= stopping.floorFights &&
        wilsonEstimate(aggregate.outcomeCounts['creature-defeated'], i).halfWidth <=
          stopping.targetHalfWidth
      ) {
        done('precision', now);
        return;
      }
      if (stopping.timeBudgetMs !== null && now - startTime >= stopping.timeBudgetMs) {
        done('budget', now);
        return;
      }
    }

    if (now - lastStreamTime >= STREAM_INTERVAL_MS) {
      post({ type: 'progress', runId, aggregate, fightsCompleted: i });
      lastStreamTime = now;
    }
  }

  done(stopping.kind === 'fixed' ? 'cap' : 'ceiling', performance.now());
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
