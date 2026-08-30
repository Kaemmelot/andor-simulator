# Adaptive simulation count: stopping a run when it has learned enough

Type: grilling
Status: resolved
Assignee: Sebastian
Blocked by: 06

## Question

Graduated from the map's fog now that [`05`](05-worker-protocol.md) has settled the worker protocol.
That ticket left the door open deliberately: a run's `options` carries a **stopping condition** — a
fight cap plus an *optional precision target* — rather than a bare fight count, and the worker owns
the accumulator and its intervals, so it is already in a position to stop itself.

What it cannot decide is *when*, because that is a statement about which interval and how wide, and
[`06`](06-statistics-and-reporting.md) has not yet chosen one. Settle here:

- **The stopping rule.** Halt when the win-chance interval is under some width (~1 pp was the fog's
  guess), on a wall-clock budget, or on whichever comes first? Which statistic's interval governs —
  win chance alone, or the widest of everything reported?
- **Is it on by default, and is it user-visible at all?** The count ladder (1 000 / 10 000 / 100 000
  plus a free field) is a settled part of the UI. Does adaptive stopping replace that ladder, sit
  behind it as "stop early if confident", or hide entirely as an optimisation?
- **How the result is labelled.** A run that stopped at 3 400 fights must say so — [`05`](05-worker-protocol.md)
  already has `done` carrying `fightsRun`. Does a user who asked for 10 000 and got 3 400 feel
  short-changed, and what makes that legible rather than suspicious?
- **The interaction with the held run seed.** [`05`](05-worker-protocol.md) holds the run seed stable
  across debounced re-runs so consecutive results differ only by the configuration. If two
  configurations stop at *different* fight counts, that comparison is muddied again — do they still
  share a prefix of the same fight stream, and is that enough?
- **Cheap fights versus expensive ones.** A gor fight is far cheaper than a dragon fight with card
  effects. A time budget and a precision target answer very differently across those; which failure
  is worse — a slow run that is precise, or a fast one that is vague?
- **The floor.** A minimum fight count before the rule may fire at all, since an interval computed
  from 40 fights can be narrow by accident.

## From Performance budget

[`17`](17-performance-budget.md) §6a routes this ticket a measured budget failure, by the user's
decision, rather than tuning it away locally.

**A 10 000-fight dragon run is 416 ms warm on a flagship phone** — over the 400 ms debounce before
any margin, and ~1.25 s under 17's stated ×3 mid-range assumption. `play` recomputes its live win
chance ~15 times a round, so during a dragon fight the rail can never keep up. Contested is 169 ms
and fits; a gor fight is 21 ms. That spread of **×20 across workloads** is this ticket's *cheap
fights versus expensive ones* bullet made concrete, and it is the argument for a wall-clock
component: a fight-count ladder that is right for a gor is wrong for a dragon by an order of
magnitude.

Two constraints on the answer:

- **No play-specific default.** [`11`](11-mode-c-ux.md) §11 stands, reaffirmed by the user when 17
  offered to overturn it. Adaptive stopping is the right lever precisely because it is not per-mode.
- **A dragon run is an easy case for a precision target.** It sits at a 99 %+ win chance, so the
  win-chance interval — which [`06`](06-statistics-and-reporting.md) already chose as the governing
  statistic — is narrow long before 10 000 fights. The failure is one this ticket's rule should
  dissolve, not merely bound.

Also settled by 17 §6b and *not* this ticket's to re-decide: the auto-run may be switched **off**
entirely, making recalculation manual everywhere including `play`'s live win chance. That is the
user's escape hatch for a device the adaptive rule still cannot satisfy, and it means this ticket
need not guarantee an interactive result on every device.

## Answer

Eleven questions ruled across three rounds. **Adaptive stopping is a property of the auto-run, not
of the run.** The one setting the ticket was chartered to add turned into *two settings that mean
different things* — an auto-run runs to a **precision**, a manual run runs to a **count** — and that
split is what dissolves [`17`](17-performance-budget.md) §6's routed budget failure, rather than any
tuning of a stopping rule.

### 1. The split — the ruling everything else follows from

**A manual Run has no precision target and no time limit.** It runs its fight count or stops because
the user stopped it, exactly as [`05`](05-worker-protocol.md) rulings 20 and 21 describe. Adaptive
stopping applies **only** to the debounced auto-run.

Settings therefore carries **two** numbers where charting assumed one:

- **Auto-run precision** — a ladder of `±5 %` / `±2 %` / `±1 %` / `±0.5 %` plus a free numeric
  field. **Default ±2 %.**
- **Fight count** — the settled ladder `1 000 / 10 000 / 100 000` plus a free field, now governing
  **manual runs only**.

The user's framing: *the auto-run is a preview, the manual Run is the precise read.* A user who
finds the preview too vague presses Run for a fixed 100 000 rather than tightening a target. This is
also why no checkbox survives (§4).

**The unit is the `±` already on screen.** [`06`](06-statistics-and-reporting.md) rules that every
estimate is printed with its half-width, so the precision setting is not an abstraction to be
learned but a direct instruction about a number the user is looking at: *keep running until that ±
reaches this*. Named tiers (*Rough / Normal / Precise*) were rejected for hiding exactly that
quantity, and an "equivalent fight count" phrasing for making the setting say 10 000 while the run
reports 3 600.

### 2. The stopping rule

An auto-run stops on the **first** of four conditions:

| condition | `done.reason` |
| --- | --- |
| win-chance Wilson half-width ≤ target | `precision` |
| elapsed ≥ time budget | `budget` |
| fights ≥ `AUTO_RUN_MAX_FIGHTS` | `ceiling` |
| user pressed Stop | `user-stopped` |

with a **fight floor of 1 000** before `precision` may fire at all. A manual run has only `cap` and
`user-stopped`.

- **The governing statistic is win chance alone**, settled by [`06`](06-statistics-and-reporting.md)
  ruling 16 and not reopened.
- **The floor is 1 000** — the smallest count the fight-count ladder offers, so *adaptive stopping
  never delivers fewer fights than the user could have asked for manually*. Its second job is the
  numbers win chance does **not** govern: at ~300 fights a 99 %-win dragon run would render several
  per-hero willpower means as `—` under [`06`](06-statistics-and-reporting.md) ruling 3's `n < 30`
  guard and leave a threadbare round histogram, so the table would visibly hollow out. At 1 000 it
  stays populated.
- **The time budget is a user setting**, default **2 s**, a free numeric field **in seconds** beside
  the auto-run delay, `0` = no limit (the same idiom the delay already uses). Seconds rather than
  milliseconds because the delay is the only other time value in the app and is naturally in ms;
  converting once beats mixing units in one row.
- **`AUTO_RUN_MAX_FIGHTS = 100 000`, internal and unexposed** — the ladder's top rung reused as a
  ceiling. The two settings above are the whole exposed surface. It exists so an unreachable
  free-field target (`±0.05 %` at p = 0.5 asks for 3.8 M fights) degrades into *the best answer
  available* rather than into a run that only ever ends on the clock. With the default target it
  never binds.
- **Evaluated at the existing `CANCEL_CHECK_FIGHTS = 64` checkpoint**, the one that already services
  cancellation and the 100 ms stream. No new loop; granularity is one batch.

### 3. The arithmetic, and why the budget failure is gone

Wilson half-width at 95 % is `1.96·√(p(1−p)/n)`, so the fights an auto-run needs is

**n = z²·p(1−p) / target²** — at the default ±2 %, **n = 9 604·p(1−p)**, floored at 1 000.

| win chance | fights needed (default ±2 %) |
| --: | --: |
| 50 % | 2 401 |
| 70 % | 2 017 |
| 90 % | 864 → **floor 1 000** |
| 99 % | 95 → **floor 1 000** |

Against [`17`](17-performance-budget.md) §5's measured table, a **contested dragon auto-run is
~100 ms warm on a flagship phone and ~300 ms under 17's ×3 mid-range assumption** (2 401 of the
10 000 fights that cost 416 ms), and a 99.2 % dragon run is **the floor's 1 000 fights, ~42 ms /
~125 ms**. Both sit inside the 400 ms debounce with margin. **The failure 17 routed here is
dissolved rather than bounded**, which is what that ticket asked for, and it is dissolved by the
default target rather than by the time budget — the budget is the device-level backstop, not the
mechanism.

**The default is deliberately coarser than today.** ±2 % against the ±0.98 pp that 10 000 fights
delivers at p = 0.5 means a typical auto-run is now roughly a quarter of the fights. The objection is
that [`06`](06-statistics-and-reporting.md) ruling 7 leans on 0.3 pp moves being real. The answer is
**common random numbers**: [`05`](05-worker-protocol.md) ruling 19 holds the run seed stable across
debounced re-runs, so consecutive configurations share the fight stream and the *difference* between
them is estimated far better than either margin is. **The margin widens; the comparison does not.**
[`06`](06-statistics-and-reporting.md) ruling 7's one decimal place stands unchanged.

Two configurations that stop at *different* counts need no equalisation. They share the first
`min(nA, nB)` fights of the same stream and both satisfy the same target, so the residual noise from
the differing tail is bounded by the precision the user asked for. Forcing the second run to match
the first's count would be hidden per-comparison state that breaks the moment the target changes.

### 4. What is *not* exposed — a user ruling

**There is no "stop early when precise enough" checkbox.** Round 2 proposed one whose off state made
auto-runs use the manual fight count; the user removed it. Auto-runs are **always** adaptive, and the
only switch is [`17`](17-performance-budget.md) §6b's already-settled **auto-run off**, which makes
recalculation manual everywhere including `play`'s live win chance. Consequence to hold on to: with
the checkbox gone there is **no configuration in which an auto-run has a fight count**, which is what
lets the tagged union in §6 be total.

Also unexposed: the floor, the ceiling, and the 95 % confidence level. Nothing derives a target from
the fight-count ladder any more — round 1's cap-derived width (`target = 1.96·√(0.25/cap)`) is
**dead**, killed by the split in §1. What survives of it is the *justification for the default*: ±1 %
is what the 10 000 rung delivers in its worst case, and ±2 % is the deliberate step coarser that
makes the preview cheap.

### 5. What the user sees

**The fight count is always shown, with its stop reason.** Five labels:

- `cap` — *10 000 fights* (today's label, unchanged; manual runs only)
- `precision` — *3 600 fights — target precision reached*
- `budget` — *4 200 fights — time limit*
- `ceiling` — *100 000 fights — target precision not reached*
- `user-stopped` — [`05`](05-worker-protocol.md) ruling 21's existing relabel with the count reached

Only `budget` and `ceiling` report a shortfall, and both are honest about it; `ceiling` is the one
that tells a user their free-field target is unreachable for this configuration. The answer to "am I
being short-changed?" is already rendered beside the number — [`06`](06-statistics-and-reporting.md)
guarantees the `±` is always there, so **the count is the explanation, not the evidence**.

**No determinate progress bar for an adaptive run**, amending [`05`](05-worker-protocol.md) ruling
17. Its `fightsCompleted / fightCap` bar has lost its denominator: a live re-estimate of fights
needed is actively dishonest (the bar goes backwards on a run that is converging normally) and a bar
against the 100 000 ceiling shows 2 % and stops. Ruling 17 already says **progress *is* the
numbers**; the bar was the supporting device. A manual run keeps its bar. The practical case
dissolves it anyway: a default auto-run is ~100–300 ms, over before a bar could render.

**The auto-run precision setting gets a `?` help modal**, user-requested, explaining what "precise
enough" means — one of [`10`](10-ui-layout-prototype.md)'s ~30, and one of the few that explains the
app rather than the game.

### 6. Protocol — amending [`05`](05-worker-protocol.md) ruling 9

`options.stopping` becomes a **tagged union**, not a record with an optional precision field:

```ts
type Stopping =
  | { kind: 'fixed';    fightCap: number }
  | { kind: 'adaptive'; targetHalfWidth: number; floorFights: number;
                        maxFights: number; timeBudgetMs: number | null };
```

The invariants are real now and worth making unrepresentable: a manual run has no time budget and no
floor, an adaptive run has no user-chosen cap. An optional-field record lets a wrong combination
typecheck and leaves the worker asking *is `timeBudgetMs` set?* instead of *which rule am I
running?*. `done.reason` reads off the discriminant rather than inferring intent from which fields
were populated. `done` already carries `fightsRun`, `runSeed` and elapsed ms
([`05`](05-worker-protocol.md) ruling 14) — `reason` joins them.

`floorFights`, `maxFights`, the default target and the default time budget all live in
[`12`](12-toolchain-and-pwa.md)'s `config.ts` with the other tunables. The rule stays inside the
worker's loop; `stats` supplies the Wilson half-width it already computes for display, so **no new
seam and no new statistic**.

### 7. Consequences for settled tickets

**[`06`](06-statistics-and-reporting.md) ruling 10 — the autopilot win-chance trace — now stores a
half-width per point.** Adaptive stopping makes round-boundary runs complete far more often (fewer
of the gaps ruling 10 was trying to close), but each point now carries a *different* precision, and a
`budget`-stopped point may be much vaguer than its neighbours. One extra number per round, ~10 per
battle. A sparkline silently mixing ±0.4 % and ±6 % is exactly the "presented as though it were an
expectation" failure `CONTEXT.md`'s estimate/expectation split exists to prevent. Discarding
imprecise points instead was rejected: it reintroduces gaps precisely on the slow devices where the
trace is most informative. Rendering — a dot sized or shaded by its width is the cheap form — is
[`10`](10-ui-layout-prototype.md)'s.

**[`08`](08-persistence.md) — a history entry stores `fightsRun`, `reason` and the `stopping` union
itself.** The first two make the stored `±` legible a year later; the third makes the entry
**re-runnable**. Without it, an entry that stopped at 2 401 fights is indistinguishable from a
deliberate 2 401-fight manual run, and a later version comparing its recomputation against the stored
numbers — the whole point of [`06`](06-statistics-and-reporting.md) ruling 11 — could not tell
whether a difference came from the rules changing or from the target having been ±5 % that day. Four
small fields on an entry that already carries a battle state and a decision log. A stop reason is
**not** derivable from the aggregate's counts.

**[`11`](11-mode-c-ux.md) §11 stands untouched.** `play`'s live win chance is an auto-run like any
other and inherits the default target with no play-specific tuning — which is the property that made
this ticket, rather than 11 or 17, the right place to fix the dragon budget.

**[`10`](10-ui-layout-prototype.md)'s Settings card gains two rows and one help modal**: the
auto-run precision ladder, the time budget in seconds beside the auto-run delay, and the `?`
explaining "precise enough". The existing fight-count ladder is relabelled to say it governs manual
runs.

### 8. Terminology

`CONTEXT.md` gains **Auto-run**, **Manual run**, **Target precision** and **Fight floor**. The first
two are the ticket's central distinction and were unnamed before it: "run" alone can no longer say
whether a fight count or a precision governs.

### 9. Routed elsewhere

- [`14`](14-assemble-spec.md): the `Stopping` union, the five stop reasons, the two Settings rows and
  the four `config.ts` tunables.
- [`10`](10-ui-layout-prototype.md): the Settings rows, the help modal, the missing progress bar, and
  the sparkline's per-point precision.
- [`08`](08-persistence.md): `fightsRun` + `reason` + `stopping` on the stored aggregate.
