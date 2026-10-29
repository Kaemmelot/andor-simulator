# Assemble the implementation spec

Type: task
Status: resolved
Assignee: claude
Blocked by: 02, 04, 05, 06, 08, 10, 11, 12, 13, 17, 18

## Question

Nothing to decide — this is the destination itself.

Assemble `.scratch/andor-simulator-build/spec.md` from every resolved ticket: architecture, engine contract, auto-policy, worker protocol, statistics, domain model and configuration schema, persistence schema, toolchain and repo structure, UI layout, mode C's flow, and the dragon. It has to be executable by build sessions with no design decisions left in it.

While assembling, check for contradictions between decisions made in different sessions — that is the real value of doing this as one pass rather than stitching as we go. Anything that contradicts goes back as a new ticket rather than being quietly reconciled.

Confirm `CONTEXT.md` is current, and that `GAME_RULES.md` and the spec agree.

## Answer

[`spec.md`](../../andor-simulator-build/spec.md) exists: 19 sections, assembled from all seventeen resolved tickets plus
`CONTEXT.md`, `GAME_RULES.md` and [`research/decision-points.md`](../research/decision-points.md)'s
round ordering. It is executable as it stands **except for one decision**, §18.

### What the single pass was worth

The ticket's premise — that doing this in one pass is what catches the contradictions — held. Seven
places where two resolved tickets disagreed came out of it, and they split cleanly into two kinds.

**Six were supersessions with exactly one surviving reading**, reconciled in the spec's §17 with the
losing reading named so nobody re-derives it from the older ticket:

1. `aggregate` (worker-side) → **`stats`** (top-level, both threads) — already corrected by
   [`12`](12-toolchain-and-pwa.md), restated because [`03`](03-engine-architecture.md)'s seam list is
   the one people will read.
2. **The round histogram has 20 bins, not 21.** Four tickets say "bins 1…20 plus a `20+` overflow" and
   "21 histogram bins", all written before [`07`](07-domain-model-and-config.md) set
   `SAFETY_ROUND_LIMIT = 20`. With rounds ∈ 1…20 **the overflow bin is unreachable**. Dropped, and it
   comes back if the limit is ever raised. This is the only one that would have shipped a dead code
   path.
3. **`health.current` is not a field for a `'lives'` creature.** [`13`](13-dragon.md) derives it from
   the stack length; [`07`](07-domain-model-and-config.md)'s schema still declares it for both units.
   Under "if it can be computed, it is not stored" the type becomes a small union.
4. **`manualDice` → `dieTrainWaits`.** [`11`](11-mode-c-ux.md) redefined the toggle from *may I
   override* to *does the train wait*; the old name now describes something else.
5. **`RunRecord.userStopped` → `reason`.** [`18`](18-adaptive-simulation-count.md)'s five-value enum
   strictly subsumes [`06`](06-statistics-and-reporting.md)'s boolean.
6. **`strengthThreshold` is a `PolicySettings` field, not a bare constant.**
   [`16`](16-shield-vs-dragon-cards.md) says it "lives in `config.ts` beside `shieldThreshold` and
   `brewThreshold`" — but those two are *battle-state fields whose defaults live in `config.ts`*, and
   `GAME_RULES.md`'s appendix lists it under *worth exposing as settings*. It follows the other two
   exactly.
7. Plus a seventh of the same kind: hero `locks` drops its `herb` boolean, which
   [`10`](10-ui-layout-prototype.md) moved onto the token.

**One is a genuine decision and went back as a ticket**, per this ticket's own instruction rather than
being quietly reconciled: [Does `play` keep a win-chance trace](19-play-win-chance-trace.md).
[`06`](06-statistics-and-reporting.md) and [`08`](08-persistence.md) scope the trace to `autopilot`;
both predate [`11`](11-mode-c-ux.md) §11's ruling that **the rail behaves identically in all three
modes**, which makes `play` produce the very estimates the trace is made of. Two readings are
defensible and the spec must not pick one silently. It is small — one field's population rule, one
sparkline's visibility condition, one line of help copy — and **nothing else in the spec depends on
it**, so build sessions are not blocked.

### `CONTEXT.md`

Current, with **one gap closed**: **Rules remark** is added. [`11`](11-mode-c-ux.md) §9 created it as
an explicit third category beside `validate()`'s error and warning — produced by the play surface
about an *action*, not by validation about a *state* — and §16's list of glossary changes did not
carry it. Everything else the map produced was already there, including the four terms
[`18`](18-adaptive-simulation-count.md) added last.

### `GAME_RULES.md`

The spec **does not restate the rules**; it cites sections. Checked against the document rather than
against the tickets: §1.1's nine-step sequence matches the spec's `R1`–`R11` loop including the
dragon branch, §12.1–§12.6's card contents match §9's `Effect` vocabulary and the auto-policy of §9.6,
and the appendix *What a simulator must choose* — six exposed settings, eight stated assumptions — is
carried verbatim as the spec's §7.10 and is the checklist for the ~30 help modals. **No disagreement
found.** The eight corrections and the struck dead text are the document's, and nothing in the spec
depends on a passage that was struck.

### Two things worth flagging for build sessions

- **The round loop's dragon branch is the highest-risk code in the app.** It skips `R5b`–`R8`
  entirely, moves knock-out evaluation after card application, and is the only place a hero can be
  knocked out on a round the heroes *won*. Three separate tickets converge on it and each states a
  piece.
- **The rendering harness is not optional.** [`10`](10-ui-layout-prototype.md) §9's finding — five
  defects and a `SyntaxError` on the first render of markup that had been read four times — applies to
  every UI session in this repo, not only to the prototype.
