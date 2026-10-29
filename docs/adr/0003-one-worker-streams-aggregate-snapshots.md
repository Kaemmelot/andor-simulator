# One long-lived worker that streams complete aggregates; stepping stays on the main thread

A single module worker is spawned eagerly at app start and runs at most one run at a time, cancelled cooperatively. It is not spawned once per run: the auto-run delay means users cancel constantly, and respawning would throw away warm JIT state. The worker owns the accumulator and posts a **complete aggregate snapshot**, never a delta and never per-fight outcomes. A dropped or late message therefore costs nothing, and the main thread has no fold logic to drift out of step. Any single fight can be reopened from the run seed and its index without ever having been shipped.

`autopilot` and `play` do **not** step through the worker. `step()` takes microseconds, `play` needs its result immediately, and a round trip would put the live battle state in two places. The engine is therefore imported by both threads. If `Worker` is unavailable, the app shows a message instead of falling back to the main thread.

Source: [Worker protocol](../../.scratch/andor-simulator/issues/05-worker-protocol.md)
