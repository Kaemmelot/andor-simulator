# 07: The worker protocol — `odds`, end to end and headless

**What to build:** the first genuinely end-to-end slice. A caller hands the worker a battle state and
a fight count; the worker runs the fights, streams live aggregates back every 100 ms, and finishes
with a final snapshot. Cancel it and it stops within a batch. This is `odds` working, with no UI on
top of it yet.

Spec: §11.1–§11.5, §11.8, §11.9's payload contract.

**Blocked by:** 05, 06.

**Status:** ready-for-agent

- [ ] `protocol.ts` holds message types plus `STREAM_INTERVAL_MS` and `CANCEL_CHECK_FIGHTS` and **no
      logic**.
- [ ] **One long-lived module worker, spawned eagerly at app start**, instantiated the Vite-native way.
      At most one pending run queues if it is not ready; on an uncaught crash it respawns **once** and
      surfaces the error.
- [ ] A monotonic `runId` on every message; **both sides drop anything carrying a stale `runId`.**
- [ ] `RunOptions` carries `stopping` and `histogram` only — a property of the battle lives in the
      state, a property of *this run* lives in options. `Stopping` is a **tagged union**; the `fixed`
      arm ships here.
- [ ] **Aggregates only cross the boundary, never per-fight outcomes**, and **every message carries the
      complete current aggregate, not a delta**, so applying a snapshot is a straight assignment. No
      transferables.
- [ ] Time-based streaming at `STREAM_INTERVAL_MS`; the loop checks `performance.now()` every
      `CANCEL_CHECK_FIGHTS` fights, and always posts a final message.
- [ ] Cancellation is **cooperative**; `terminate()` exists only as a backstop when a cancel is not
      acknowledged within a timeout. `cancelled` carries a reason: **`user-stopped` keeps the partial
      snapshot, `superseded` discards it.**
- [ ] Each fight is `reseed(template, deriveFightSeed(runSeed, i))`; the worker holds the received
      state as a template and never mutates it.
- [ ] The worker **trusts the state** and checks `schemaVersion` only. A thrown error **aborts the whole
      run** and reports the **fight index and its derived seed**.
- [ ] `done` carries the final snapshot, `fightsRun`, `reason`, the `runSeed` and elapsed milliseconds.
- [ ] **No main-thread fallback** when `Worker` is unavailable: an explicit message that says
      simulations cannot run **and that `play` still works**.
- [ ] `autopilot` and `play` never step through the worker — `step()` stays synchronous and
      main-thread.
- [ ] Verifiable headlessly: a script or test runs 10 000 fights of a known configuration and prints
      win chance, mean rounds and the aborted share.
