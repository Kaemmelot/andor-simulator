# Does `play` keep a win-chance trace?

Type: grilling
Status: resolved
Assignee: Sebastian
Blocked by: —

## Question

Surfaced by [`14`](14-assemble-spec.md) while assembling the spec: two resolved tickets disagree,
and the disagreement is a decision rather than a wording slip.

[`06`](06-statistics-and-reporting.md) ruling 10 introduced the **win-chance trace** — one point per
completed round, drawn as a sparkline under tier 1 — and scoped it to `autopilot`, on the argument
that `autopilot` re-reports after every round while showing only the *current* number, when the story
it actually tells is "we were at 62 % three rounds ago and we are at 41 % now".
[`08`](08-persistence.md) ruling 6 followed it: `winChanceTrace: TracePoint[] // 'autopilot'; empty
otherwise`.

Both were resolved **before** [`11`](11-mode-c-ux.md) §11, where the user overturned the
recommendation to make `play`'s win chance an opt-in advisory and ruled that **the rail behaves
identically in all three modes** — win chance is live in `play`, recomputed on every die entered and
every item spent. `play` therefore produces exactly the same per-round-boundary estimates the trace is
made of, and the "we were at 62 %" story is at least as informative at a real table as it is under the
auto-policy.

So:

- **Does `play` accumulate and store a trace too?** "Identically in all three modes" implies yes; the
  persistence schema says no.
- **If yes, is the sparkline shown in `play`**, or accumulated silently and shown only when the entry
  is reviewed later?
- **What about a battle that switches modes mid-fight** — one trace across the whole battle, or does a
  handover to the auto-policy start a new one? The live state is shared, so a single array is the
  cheap answer, but a point contributed by `auto` and a point contributed by the table are arguably
  different measurements of the same fight.
- **`odds` is not in question** — it has no rounds of its own.

Not open, and not to be re-litigated: the trace's shape (`{ round, winChance, halfWidth }`), its
per-point half-width ([`18`](18-adaptive-simulation-count.md) §7), the gap semantics (a round
contributes a point only when a run actually completed at that boundary, so it is drawn as points
against round number and never as a dense series), and its storage on the live record and on a history
entry.

## Scope

Small: one field's population rule, one sparkline's visibility condition, and one line of help copy.
**Nothing else in [`spec.md`](../../andor-simulator-build/spec.md) depends on the answer** — the field, the `TracePoint` shape
and the per-point half-width are specified either way, and a build session can implement everything
else first. This ticket is the last thing standing between the map and a spec with no design decisions
left in it.

Consult `grilling` and `domain-modeling`. Update [`spec.md`](../../andor-simulator-build/spec.md) §8.7, §14.4 and §18 with the
ruling, and strike §18 once it is made.

## Answer

**Yes — and the trace turned out to be keyed, not accumulated.** The ticket asked one question and
scoped itself as "one field's population rule". Two of the six rulings below were not on its list,
because they already bit in `autopilot` and nobody had noticed.

### 1. `play` keeps a trace, on the same terms as `autopilot`

[`08`](08-persistence.md)'s `winChanceTrace: TracePoint[] // 'autopilot'; empty otherwise` becomes
**empty for `odds` only**. `odds` has no rounds of its own; the other two modes both have round
boundaries and both produce the estimate at them.

The deciding argument is that [`06`](06-statistics-and-reporting.md) ruling 10's own justification —
the mode re-reports every round while showing only the *current* number, when the story is "we were at
62 % three rounds ago and we are at 41 % now" — became true of `play` verbatim the moment
[`11`](11-mode-c-ux.md) §11 made win chance live there. The scoping was never a judgement that `play`
shouldn't have one; it was written when `play` didn't produce the estimates.

Cost is nil: the auto-run at the boundary has already computed the number. Keeping it `autopilot`-only
would have put a mode conditional in the one place the spec had just declared mode-free, and would have
left an entry saved from `play` silently lacking a chart the same battle in `autopilot` has — against
[`06`](06-statistics-and-reporting.md)'s ruling that an entry is *a record of what the app said*.

The counter-argument, stated and rejected: in `play` the number moves ~15 times a round, so a round
boundary is one arbitrary sample of a continuously-moving number. It doesn't survive — the trace was
always *one point per completed round*, and a round boundary is exactly as well-defined on a round
sheet as it is under the policy.

### 2. Completed is the only distinction — manual runs contribute points too

**Not asked by this ticket**, and it bites in `autopilot` as much as in `play`.
[`17`](17-performance-budget.md) §6b lets the user switch auto-runs **off entirely**, and that setting
exists precisely for the mid-range device where a dragon auto-run cannot keep up. Under an
auto-run-only reading, that user's trace is permanently empty — in both modes — on the device where it
is most informative.

§8.7's rule says a point is recorded when *a run actually completed at that boundary*. It never said
which kind, and the already-settled exclusions (superseded, user-stopped) are both **incomplete** runs.
A manual run that reaches its count is complete, and is the *more* precise of the two. Refusing it
would also have contradicted §8.7's own reason for storing a per-point half-width, which explicitly
rejected discarding imprecise points because that "reintroduces gaps precisely on the slow devices
where the trace is most informative".

### 3. The trace is keyed by round, not appended to

**Also not asked**, and the ruling that changed the most. Two situations produce a second reading for a
round that already has a point: an auto-run finishes at ±2 % and the user then presses **Run** for the
precise read, and **step back a round** (unbounded in both modes) followed by fighting that round
differently. A bare append list puts two points on the same x in the first case, and in the second
leaves a point describing a line of play that no longer exists — plotted *ahead* of the current
position, where it reads as the future.

One rule covers both: **at most one point per round; a completed run at round `r` writes point `r`,
replacing any existing one; stepping back to round `r` drops every point with `round > r`.** Stated as
intent: *the trace is the win-chance reading for each round of the line of play currently on the sheet.*

This deliberately diverges from [`spec.md`](../../andor-simulator-build/spec.md) §10.10, where a step-back makes the log
**record the rewind rather than erasing the round**. The two objects differ: the log is a time-ordered
list in which a rewind is an event with a natural place, while the trace is a chart *against round
number*, where an abandoned round has nowhere to live. The alternative — keeping ghost points and
rendering them differently — buys "we tried this round and it went worse" at the price of a second
visual language on a sparkline that already encodes precision by dot weight.

No shape change: `{ round, winChance, halfWidth }` stands, `round` simply becomes the key.

### 4. Round 0 is a point

Askable only once ruling 3 made `round` a key. §8.7 said *one point per completed round*, which
excludes the configured position — but that position is a real reading, computed anyway when the
configuration settles, and it is the baseline the whole story is measured from. Without it a two-round
fight shows two points and no *we started here*.

It also makes the trace continuous with `odds`: **a `play` battle's round-0 point is the number `odds`
reports for the same configuration**, which is a property worth having in an entry that claims to
record what the app said. Point `r` is the reading for the position after `r` completed rounds;
stepping back to round 0 leaves exactly the baseline point.

### 5. One trace across a mode switch, and no `mode` tag on a point

The ticket framed this as "a point contributed by `auto` and a point contributed by the table are
arguably different measurements of the same fight". **That framing is wrong, and naming why is the
useful part of this ruling**: every point is produced by the same auto-run, with the auto-policy as the
decision provider for the simulated future, in every mode. The mode determines who answered the
decisions in the *past* rounds — and those are already baked into the state the run starts from. So a
point measures **the position, not the player**, and two points either side of a handover are the same
kind of measurement of the same battle. One live state, one battle, one trace.

`TracePoint` therefore gains no `mode` field — and not merely because the ticket ruled the shape
closed. Provenance is **already recorded**: [`spec.md`](../../andor-simulator-build/spec.md) §5.8's `LogEntry` carries
`answerer: 'auto' | 'human'` on every decision, so which mode fought round 3 is recoverable. A tag on
the trace would be a second place to ask the same question — §17 ruling 7's exact argument for dropping
the herb lock boolean. A handover marker derived from the log stays possible and is **not built**: ten
dots already carry one visual language (precision by dot weight) and do not want a second.

### 6. Shown live in `play`, from two points onward

Not accumulated silently. The sparkline sits **under tier 1** in the run rail, which
[`11`](11-mode-c-ux.md) §11 put behind the `Game values | Next step` switch, so it never competes with
the round sheet for narrow-screen space — a user seeing it has already chosen to look at numbers.
"Accumulate but don't render" would only have relocated ruling 1's mode conditional from the storage
layer to the render layer.

The counter — that a chart moving under your hand at a table reads as the app scoring your play —
doesn't survive [`11`](11-mode-c-ux.md) §11's overturn, which made win chance live *because* watching it
move is what the user wants to see. The trace is that same number with its history attached.

**Rendered from two points onward**; below that the space collapses rather than showing an empty axis.
With the round-0 point that means it appears once round 1 completes. One `?` help modal covers it: what
the dots are and why some are heavier than others.

## Consequences

- [`spec.md`](../../andor-simulator-build/spec.md) §8.7 rewritten with all six rulings; §14.4's field comment becomes
  `// §8.7; empty for 'odds' only`.
- **§18 struck**, and the old §19 *Suggested build order* renumbered to §18. The header's *"complete
  except for the one decision in §18"* becomes **complete**.
- `CONTEXT.md` gains **Win-chance trace** — a term this map invented in
  [`06`](06-statistics-and-reporting.md) and never wrote down, the same omission
  [`14`](14-assemble-spec.md) caught with *rules remark*.
- Nothing else moves. The ticket's "nothing else in the spec depends on the answer" held.
