// The wire format between the main thread and the sim worker (spec §11.2, §11.3). Message types
// plus the two protocol constants — no logic crosses this file.

import type { BattleState } from './engine';
import type { Aggregate } from './stats';

export { CANCEL_CHECK_FIGHTS, STREAM_INTERVAL_MS } from './config';

/**
 * A property of *this run*, not of the battle (spec §11.2) — the state already carries seed, PRNG
 * state and policy knobs. `fixed` is a manual run's fight count; `adaptive` (ticket 08) is an
 * auto-run's precision target. A tagged union, not optional fields: a manual run has no time
 * budget and no floor, an adaptive run has no user-chosen cap.
 */
export type Stopping =
  | { kind: 'fixed'; fightCap: number }
  | {
      kind: 'adaptive';
      targetHalfWidth: number;
      floorFights: number;
      maxFights: number;
      timeBudgetMs: number | null;
    };

export interface RunOptions {
  stopping: Stopping;
  histogram: boolean;
}

/** `user-stopped` keeps the partial snapshot; `superseded` discards it (spec §11.4). */
export type CancelReason = 'user-stopped' | 'superseded';

/** Four of §12.4's five labels — `user-stopped` is a `CancelReason`, not a `DoneReason` (a
 *  cancelled run reports through the `cancelled` message, not `done`). Only `cap` is reachable
 *  until ticket 08 wires the `adaptive` arm of `Stopping` into the worker's loop. */
export type DoneReason = 'cap' | 'precision' | 'budget' | 'ceiling';

export type MainToWorkerMessage =
  | { type: 'run'; runId: number; state: BattleState; options: RunOptions }
  | { type: 'cancel'; runId: number; reason: CancelReason };

export type WorkerToMainMessage =
  | { type: 'progress'; runId: number; aggregate: Aggregate; fightsCompleted: number }
  | {
      type: 'done';
      runId: number;
      aggregate: Aggregate;
      fightsRun: number;
      reason: DoneReason;
      runSeed: number;
      elapsedMs: number;
    }
  | {
      type: 'cancelled';
      runId: number;
      reason: 'user-stopped';
      aggregate: Aggregate;
      fightsRun: number;
    }
  | { type: 'cancelled'; runId: number; reason: 'superseded' }
  | { type: 'error'; runId: number; message: string; fightIndex: number; fightSeed: number }
  /** Synthesised by `worker/client`, never by the worker itself (spec §11.1): `Worker` is
   *  unavailable, or the worker crashed twice. `play` still works either way. */
  | { type: 'unavailable'; message: string };
