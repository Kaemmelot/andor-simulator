# Worker protocol: streaming, cancellation, progress

Type: grilling
Status: resolved
Blocked by: 03

## Question

What is the message contract between the UI and the simulation worker?

Settled already: the simulation runs in a worker so the UI never blocks; auto-run is debounced (default 400 ms, configurable including 0 and off) with an always-present Run button; a config change mid-run **cancels** the in-flight run rather than queueing it; results stream in progressively rather than appearing at the end.

Open:

- **Message shapes** — what is sent to start a run, what comes back on each update, what signals completion, cancellation and error. Are results sent as running aggregates or as batches the main thread folds in?
- **Streaming cadence** — every N fights, or every N milliseconds? What keeps the worker responsive to a cancel message inside a long batch?
- **Cancellation** — cooperative checks inside the loop, or terminate and respawn the worker? Terminating is instant and simple but throws away warm JIT state and any partial result.
- **What crosses the boundary** — the config is small, but does the worker return per-fight outcomes (for distributions) or only aggregates? Structured-clone cost and whether anything justifies a transferable buffer.
- **Modes B and C** — do they use the worker at all? Stepping a single round is cheap, but the *statistics from the current state* that mode B shows are another 10 000-fight run. Is that one worker or two, and what happens when the user steps a round while the previous run is still going?
- **Progress reporting** — what the user sees while a run is in flight, and how that connects to the rolling-dice loading indicator.
- **Failure** — what happens when the worker throws, or when a pathological configuration produces a fight that never ends (the rules' safety round limit).

## From the engine architecture

[`03`](03-engine-architecture.md) settled two things this protocol inherits rather than revisits:

- **`aggregate` runs inside the worker.** It posts running statistics, never 10 000 per-battle
  outcome objects — doing the arithmetic on the thread that must stay responsive is backwards.
  If a distribution (round-count histogram) is wanted, the worker folds it too.
- **`aborted` is a fourth outcome.** The round limit lives inside the engine, so non-terminating
  fights are counted and reported ("3 % of fights did not terminate") rather than silently dropped.

Also settled: the engine is fully synchronous and suspends by returning, so the worker's inner loop
is an ordinary `while` over `step` with the auto-policy answering — no async machinery crosses into
the engine. The rune-stone probe run is already dead (ticket `15`), so nothing needs a pre-pass.

## From the domain model

[`07`](07-domain-model-and-config.md): a run carries a single **run seed**, and each fight's seed is
derived from it by index (`deriveFightSeed(runSeed, i)`). The worker therefore needs no seed list,
and any streamed result can name the fight it came from — which is what makes "open the fight that
aborted" possible in mode C. `start(config)` no longer exists; the worker calls
`reseed(state, fightSeed)` on the round-0 state it was handed.

## Answer

Twenty-four questions ruled across four rounds. **One long-lived worker, one live run at a time,
cancelled cooperatively; the worker owns the accumulator and posts a complete aggregate snapshot
every 100 ms; nothing but numbers crosses the boundary.**

### The worker and its lifetime

1. **One long-lived module worker, spawned eagerly at app start (Q1, Q2, Q14).** Not one per run:
   with a 400 ms debounce the user cancels constantly, and respawning each time throws away warm JIT
   state exactly when it matters. Eager because the app is small and running something is the first
   thing most users do; a run requested before the worker is ready queues as **at most one** pending
   run. On an uncaught worker crash it respawns **once** and surfaces the error rather than retrying
   silently.
2. **One worker for every kind of run.** A mode-A run and a mode-B "statistics from here" run are the
   same job — N fights from a starting state — and the two are never wanted at once, because the user
   is in one mode at a time. A single worker holding a single live `runId` is the whole scheduler.
3. **No main-thread fallback if `Worker` is unavailable (Q14).** An explicit "this browser cannot run
   simulations" message instead. A synchronous fallback would be a second driver to test and would
   freeze the UI for the exact workload the worker exists to avoid. The failure is **degraded, not
   fatal**: mode C stepping is main-thread, so the app stays usable — and the message should say so.
4. **Cancellation is cooperative (Q1).** The loop checks the current run generation at the same point
   it checks the streaming clock, so cancel latency is one batch. `terminate()` survives only as an
   escape hatch when the worker fails to acknowledge a cancel within a timeout — a bug backstop, never
   the normal path.
5. **Modes B and C do not step through the worker (Q3).** `step()` is synchronous and microseconds
   long, and mode C needs its result *now* to render the next decision point; a round trip adds latency
   and puts the live battle state in two places. The worker's only job is **run N fights from a given
   state and stream aggregates**. The engine and `expectations` are therefore imported by **both**
   threads — both are pure, and the auto-policy's mode-C advisories already required `expectations` on
   the main thread.

### What crosses the boundary

6. **Aggregates only, never per-fight outcomes (Q4).** Distributions are accumulated worker-side as
   **bounded histogram bins**, so the payload is a fixed size no matter the fight count. A specific
   fight is re-openable in mode C from `runSeed + index` without ever having been shipped. Nothing is
   formatted in the worker: **numbers only**, i18n stays main-thread.
7. **Every message carries the complete current aggregate, not a delta (Q5).** The accumulator lives
   in one place, the main thread has no fold logic to drift out of step, a dropped or reordered message
   costs nothing, and a late message from a cancelled run is discarded by `runId` instead of corrupting
   a running total. Applying a snapshot is a straight assignment.
8. **No transferables (Q15).** A few dozen numbers each way; structured clone is nowhere near the cost
   of a single fight.
9. **State versus options (Q15).** The rule: **a property of the battle goes in the state; a property
   of *this run* goes in `options`.** The state already carries seed, PRNG state, policy knobs and the
   player-count override, so `options` holds only the **stopping condition** (fight cap plus an optional
   precision target, reserved for adaptive stopping) and whether histogram bins are wanted. The decision
   log needs no flag — it is off in mode A by construction and the worker never logs.

### Cadence, envelope, failure

10. **Time-based streaming, `STREAM_INTERVAL_MS = 100` (Q6).** The loop checks `performance.now()`
    every `CANCEL_CHECK_FIGHTS = 64` fights — the same check that services cancellation — and always
    posts a final message. Fight cost varies far too much (a dragon fight with card effects versus a
    gor) for a fixed fight count to give a steady cadence; a time budget self-tunes to the device.
    **Both constants are named at the top of the worker module**, adjustable by a developer without
    hunting through the loop.
11. **The envelope (Q7).** A monotonic `runId` on every message; both sides **drop anything carrying a
    stale `runId`**.
    - main → worker: `{type:'run', runId, state, options}`, `{type:'cancel', runId, reason}`
    - worker → main: `{type:'progress'|'done'|'cancelled'|'error', runId, …}`
12. **`error` carries the fight index and its derived seed (Q7).** Without them a crash 7 000 fights
    into a run is unreproducible.
13. **A thrown error aborts the whole run (Q18).** A throw is a bug in the engine, not a property of
    the configuration — unlike `aborted`, which is a legitimate outcome the aggregator reports as a
    share. Skipping the fight and continuing would produce numbers from a code path already known to
    have gone wrong, under a results panel that looks fine.
14. **`done` carries the final snapshot, `fightsRun`, the `runSeed` and elapsed milliseconds (Q20).**
    Elapsed because *Performance budget* needs a real measurement on a real phone, and because a
    100 000-fight run should be able to say why it took what it took. What a mode-A **history entry**
    keeps out of that is *Persistence*'s call; this protocol simply gives it everything.
15. **The worker trusts the state it is handed (Q23).** `validate` runs on the main thread and errors
    already block the Run button; a second enforcement point means two rule sets to keep in step and a
    run that can fail for a reason the UI cannot show. The worker checks **`schemaVersion` only** —
    that catches a stale worker after an update, where the answer is "reload", not "fix your config".
16. **A fresh state per fight comes from `reseed(template, deriveFightSeed(runSeed, i))` (Q22).** The
    worker holds the received state as a template and never mutates it; `reseed` must therefore return
    a **deep, independent** state. One function owns "a fresh fight from this configuration", so there
    is no second path that could forget a nested field and let fight 4 000 inherit fight 3 999's item
    uses. Whether that per-fight allocation is affordable at 100 000 fights is a measurement — routed
    to *Performance budget*.

### What the user sees

17. **Progress *is* the numbers (Q9).** Each `progress` message carries the full aggregate plus
    `fightsCompleted`, and the results panel updates live — the intervals visibly narrow. A user who
    has seen enough can stop reading before the run ends. The bar is `fightsCompleted / fightCap`; the
    rolling-dice indicator, if it proves cheap, decorates that bar and **never covers the numbers**.
18. **Superseded results stay on screen, visibly stale (Q10).** Clearing on every keystroke reads as
    breakage; leaving them unmarked shows numbers belonging to a configuration no longer on screen,
    which is worse. Stale-and-marked ("recomputing") is the only honest option, and the first progress
    message replaces them wholesale.
19. **The run seed is held stable across debounced re-runs (Q11) — the notable ruling.** This is a
    comparison tool: the user tweaks an item and watches the win chance move. With a fresh seed per run,
    part of that movement is Monte Carlo noise — at 10 000 fights the interval is ±1 pp, easily as large
    as the effect being judged. A held seed makes consecutive runs differ **only** by the configuration
    (common random numbers, free here). It is re-drawn on an explicit **Run** press and on entering mode
    A fresh.
20. **Run cancels and restarts with a fresh seed (Q12).** Given 19, Run becomes the only way to draw an
    independent sample — press it twice and see whether a borderline number moves. It is never disabled
    mid-run, or a slow 100 000-fight run would be unabandonable, and it is the sole trigger when the
    debounce is set to off.
21. **A Stop button, and stopping keeps the partial numbers (Q16).** A partial aggregate is
    statistically valid — it is a run of fewer fights with wider intervals — and Q9 means the user is
    *looking at* those numbers when they decide to stop. They are relabelled with the count actually
    reached. Hence `cancelled` carries a **reason**: `user-stopped` keeps the partial snapshot,
    `superseded` discards it, because those numbers describe a configuration no longer on screen.
22. **Stepping in mode B triggers the same debounced auto-run as a config change (Q17).** A step is
    just another state change, and two rules for "what invalidates the numbers" is how they drift
    apart. The debounce is what makes it bearable: holding down step through five rounds fires one run
    at the end, not five cancelled ones.
23. **Switching mode and opening a history entry both cancel as `superseded` (Q19)** — same rule as a
    config change, stated once: the state the run describes is no longer what is on screen.
    **Backgrounding does not cancel** — a throttled tab still runs a worker's tight loop, and a user who
    kicks off 100 000 fights and switches tabs wants it finished on return. The 100 ms cadence
    coalesces while hidden, which idempotent snapshots make harmless.

### Mode B's starting point — the subtle one

24. **A mode-B run starts from the live state *including this round's answers* (Q13).** The persisted
    live state is *last round-start snapshot + the answers given so far this round*, and "statistics
    from here" can be asked while the engine sits at a decision point mid-round. The run message
    therefore carries **exactly the persisted live-state shape**, and the worker replays this round's
    answers before simulating forward. It is the only reading that matches what the user is looking at:
    they have just watched the archer stop on a 5, and the question in their head is "given *that*,
    where am I?". Costs nothing new — the replay machinery already exists for reload. Rejected:
    restarting from the top of the round (silently discards information visible on screen) and waiting
    for the round boundary.

### New seam

**`protocol`** — a single module exporting the discriminated unions in both directions plus the two
named constants, imported by the worker and the main thread and by nothing else (Q24). Types and
constants, no logic. It joins `rng`, `dice`, `expectations`, `battle`, `policy`, `aggregate`, `domain`
and `validate`.

### Terminology (Q21)

**Fight** is canonicalised as the unit *inside* a run, rather than renamed away: `deriveFightSeed` and
"fight seed" are already settled in two resolved tickets, and "10 000 battles" reads badly next to
"the battle" a user is stepping through in mode C — the distinct word usefully signals "one of many,
disposable". **Run** and **Fight** added to `CONTEXT.md`.

### Routed elsewhere

- *Statistics*: which interval, which numbers, and whether histogram bins are wanted at all. This
  protocol carries whatever that ticket asks for.
- **New ticket — [Adaptive simulation count](18-adaptive-simulation-count.md)**, graduated from the
  map's fog and blocked on *Statistics*. Settled here only that `options` carries a **stopping
  condition** (cap + optional precision target) rather than a bare fight count.
- *Persistence*: what a mode-A history entry keeps out of `done`, and whether a `user-stopped` partial
  result is savable.
- *Toolchain and PWA*: the physical module layout, `new Worker(new URL(…), {type:'module'})`, and
  where the shared engine sits relative to the worker entry point.
- *Performance budget*: the per-fight `reseed` allocation cost, and whether 100 ms streaming is
  affordable on a mid-range phone.
- *Mode C UX*: the rolling-dice indicator's treatment, and the stale-numbers marking.
