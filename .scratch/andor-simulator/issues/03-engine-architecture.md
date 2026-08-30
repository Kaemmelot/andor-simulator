# Engine architecture: one resumable engine, three modes

Type: grilling
Status: resolved
Blocked by: 01, 15

## Question

**The crux of this map.** How is the battle engine shaped so that a single implementation serves all three modes, and what does that cost?

The settled premise: every judgement call is an explicit **decision point** the engine yields, and a **decision provider** answers it — the auto-policy for modes A and B, the human for mode C. Modes B and C share one live battle state and differ only in the provider, switchable mid-fight. What is *not* settled:

- **The resumption mechanism.** Generator/coroutine, an explicit state machine, or a step function returning either "next state" or "awaiting decision X"? A generator cannot be serialised mid-suspension, which matters because the live state must survive a reload paused at a decision point.
- **The tension with throughput.** Mode A runs 10 000 fights; a pausable, decision-yielding engine that allocates a decision object per archer die is far slower than a tight loop. Does the same code path really serve both, or does mode A get a fused fast path that must then be proven equivalent? If the latter, how is equivalence tested rather than hoped for?
- **State serialisability.** Battle state must be plain data with no closures over mutable state, including the PRNG state. What exactly is in it, and what is derived?
- **The decision log.** Every decision and its rationale is recorded whether a human or the auto-policy answered, so a battle can be replayed and reviewed. Is replay from `seed + decision log` a supported operation, and if so what happens when the engine changes and old logs no longer line up?
- **Module boundaries.** Where the seams fall between dice, expectations, the round, the battle, the policy, and the statistics aggregator — and which of those are deep modules worth hiding behind a narrow interface.

Consult `codebase-design` alongside `grilling` and `domain-modeling`.

## Added scope: temporary modifiers

The user wants a free **temporary modifier** on each hero: an integer, positive or negative, added on
top of his permanent strength and on top of his permanent willpower, and **reset to 0 after every
battle round**. Its purpose is to represent items and effects from newer editions of the game that this
application does not model, without modelling them.

That is cheap in the config surface and not cheap in the engine, so settle it here:

- **Where the modifier applies in the round sequence** — it is set before a round and cleared after it,
  but *when* during round resolution is the modified value read?
- **Does a willpower modifier move the hero's die-count row?** Die counts hang off willpower rows at
  7 and 14, so a +3 modifier on a hero at 12 willpower either grants him a die or does not. Deciding it
  grants one makes "current willpower" ambiguous everywhere; deciding it does not makes the modifier a
  pure battle-value term and much simpler.
- **Does a negative willpower modifier interact with knock-out?** A hero taken to 0 by a modifier rather
  than by a lost round is a different event from §4's knock-out.
- **What "reset after each battle round" means for the persisted live state and the decision log** — is
  the modifier part of the serialised battle state, and is setting it a logged event?
- **Modes A and B** — a modifier set once and cleared after round 1 behaves differently across a 10 000-
  fight run than across a stepped battle. Confirm the semantics are the same in all three modes.

## Answer

Twenty-one questions ruled across three rounds. The engine is **one synchronous, resumable,
generator-driven module that suspends by returning**, snapshotted at every round boundary, with
the auto-policy living outside it entirely.

### The resumption mechanism

1. **Generator with round-boundary snapshots (Q1).** The round is written as the nested loops
   §2 actually describes — per hero, per die, wizard flip after every die — inside a generator.
   A plain-data snapshot of the whole battle state, PRNG state included, is taken at each round
   boundary. Persisted live state = **last round-start snapshot + the answers given so far this
   round + the full decision log**. A reload replays at most one round, deterministically,
   because the PRNG state was snapshotted. Rejected: an explicit cursor state machine (turns the
   rules' control flow into cursor arithmetic, the easiest place to misread §7) and full replay
   from `seed + decision log` (makes the log a load-bearing format hostage to every engine change).
2. **The engine is never `async` (Q3).** `step()` returns `{done}`, `{ready}` or
   `{awaiting: DecisionPoint}`. Modes A and B drive it in a tight internal loop answering from the
   auto-policy; mode C returns to the event loop and calls `step(state, answer)` when the human
   clicks. There is no provider interface the engine awaits — **the engine asks by returning**, and
   who answers is the driver's business. Every engine test is a synchronous loop over a scripted
   answer list.
3. **One code path, no fused fast path (Q2).** 10 000 fights ≈ 1.5M yields, well inside a
   generator's budget provided nothing allocates per yield: the decision log is **off in mode A**
   and payloads are plain values, not fresh objects. A hand-fused mode-A loop is refused until a
   measurement demands it — two implementations of the rules is the most expensive thing this
   codebase could take on. The seam is shaped so one could slot in later, and a differential test
   against the same seed is the price of admission if it ever does.
4. **Snapshots are kept for every round, undo is not built (Q17).** One plain object per round at
   tens of rounds is nothing, and keeping the list makes "step back a round" available to modes B
   and C later. Whether that button exists is the mode-C UX ticket's call.
5. **The runaway guard is a fourth outcome (Q20).** The round limit lives **inside** the engine,
   which returns `aborted` alongside `creature defeated` / `heroes defeated` / `withdrawal`. Mode A
   must count and report those honestly ("3 % of fights did not terminate"); a driver-level abort
   would make them invisible to the aggregator. Modes B and C surface it as a warning.

### The battle state

6. **Contents (Q15, Q21).** One plain object, no closures:

   ```
   BattleState
     schemaVersion, seed, prngState
     round                     // 0 = configured but not started
     outcome                   // null while in progress
     playerCountOverride       // number | null
     manualDice                // boolean
     heroes[]                  // kind, order, participating, currentWillpower, strength,
                               //   wpModifier + strModifier (remaining), item uses left,
                               //   item locks, ally, hours, overtime, retreatThreshold
     creature                  // kind or custom definition, currentWillpower or dragon lives,
                               //   wpModifier + strModifier, shuffled card order + position
     policy                    // items-policy, shield-threshold (5), brew-threshold (3)
   ```

   **The rule: if it can be computed from these fields, it is not stored.** Derived and therefore
   absent — die-count rows, effective willpower, the collective battle value, every expectation, and
   the effective player count (`playerCountOverride ?? clamp(configuredHeroCount, 2, 4)`, computed
   from the hero list **fixed at battle start**, never from live participation — heroes leaving must
   not drop the dragon's legend-card strength). The **override itself is stored**: it is not
   derivable, and the map settled it as independently settable. The dragon's card order is drawn
   from the PRNG at battle start and stored, so a restored battle never reshuffles.
7. **The engine holds no invariants outside the state object (Q19), an explicit design rule.**
   Hand `step` any state, edited mid-battle or not, and it plays on; willpower, strength, item uses
   and hours are all legitimately editable at the table, each landing as a **config event** in the
   log. This forbids memoising anything across `step` calls — free to decide now, effectively
   impossible to retrofit once something has been cached.
8. **One version number, `schemaVersion`, semver (Q12, Q18).** It covers both "can this be read"
   and "does this engine still play it the same way"; two numbers means two compatibility matrices
   and a tie-break rule for a distinction the user cannot act on. **Minor** = additive (new optional
   field, new decision-point type), restored silently. **Major** = a field removed, renamed or given
   new meaning: the reader still loads what it understands, drops what it does not, defaults what is
   missing, and marks the entry with a warning **naming what was dropped** — "the shield state in
   this entry is from an older version and was ignored", not a bare triangle. **Loading never
   fails.** History entries are resumable, not merely viewable, so the persisted format is
   load-bearing; that is all the backwards compatibility it gets.

### The decision log

9. **Entry shape (Q16).** `round`, decision-point ID, answerer (`auto` | `human`), the answer, the
   options legal at that moment, and a **structured rationale** — a tagged union per decision point,
   never a pre-formatted sentence, because it renders in German and English. For the auto-policy that
   is its reasoning ("projected 14 vs creature's expected 17; brew gains 4 ≥ threshold 3"); for a
   human, simply `human`. This makes the "why did it drink the brew" panel a feature rather than a
   debug dump. Mode A writes no log at all.
10. **Replay from `seed + decision log` is not a supported operation (Q4).** History entries carry
    the full state snapshot, so a saved battle never depends on old log entries lining up with a new
    engine. The log is for review, plus the within-round replay of ruling 1.

### Manual dice — new scope from the user

11. **Mode C can take real dice results (Q8).** The engine **always rolls from the PRNG**, then in
    manual mode suspends and offers its value as the **default**, which the user accepts or
    overwrites. The PRNG therefore advances identically whether or not anyone overrides: the seed
    still describes the battle, accepting everything reproduces the pure simulation exactly, and
    toggling manual entry mid-battle does not silently change what every later roll would have been.
    The override is stored as an explicit value in the log (marked as an override, with the PRNG
    value it replaced), so restoring never re-derives it.
12. **One toggle, all dice, mode C only (Q9).** A per-battle **"enter dice manually"** setting,
    default off; while on, every individual die — hero *and* creature — suspends for confirmation.
    Per-die rather than per-hero because the archer stops between dice. Not offered in mode A
    (meaningless across 10 000 fights) or mode B (the auto-policy is playing).
13. **The engine must expose a running battle value (Q9).** The user wants the hero's or creature's
    final attack value displayed **live while typing**, so partial per-hero die values must be
    readable from the state mid-round and the engine's interface carries a derived
    "battle value so far". The display itself is routed to *Mode-C UX*.

### Temporary modifiers

14. **The modifier moves the die-count row (Q5) — overturning the recommendation.** Two terms are
    now named in `CONTEXT.md` so nothing reads the wrong one: **current willpower** (the persistent
    pool) and **effective willpower** (pool + remaining modifier). *Everything* in the round reads
    effective willpower — die row, loss absorbed, knock-out check. It is unambiguous because the
    buffer is only spent at the loss step, after every die has landed, so effective willpower is
    constant across a round's rolls.
15. **The willpower modifier is a buffer (Q6).** A round's loss eats the modifier before current
    willpower; whatever is left evaporates at round end. Rejected: writing the survivor back, which
    would make a "temporary" modifier a permanent willpower edit whenever the round went well — and
    the config surface already offers direct willpower editing.
    **Sharpened by [`13`](13-dragon.md):** "round end" is the **close** of the round — after any dragon
    card has resolved (`R9`) and after the knock-out re-check (`R10`) — so a card's loss can still eat
    the buffer. One clearing step, no dragon special case. This matters most in a dragon fight, where
    there is no round willpower loss, so the buffer reaches the card completely unspent every round.
    That ticket also makes `R10` load-bearing rather than conditional: a card **can** knock a hero out.
16. **Effective willpower ≤ 0 at round start is a *leave*, not a knock-out (Q10).** The hero does not
    join the round at `R1a`: he pays no hour, loses no strength point, and is **not** restored to 3
    willpower. Consequence for the outcome taxonomy: a group emptied this way ends in **withdrawal**,
    not *heroes defeated*. Rejected: refusing the configuration (makes a legitimate "hit by something
    we do not model" case unrepresentable) and clamping to 1 (silently discards user input).
17. **The creature gets a temporary modifier too (Q11).** Symmetric strength term and willpower
    buffer, cleared per round, its die row reading effective willpower exactly as a hero's does.
    Cheap while the state shape is open, expensive once the persistence schema is frozen.
18. **Identical semantics in all three modes (Q7): the next round only** — in mode A, round 1 of
    every simulated battle. It is part of the serialised state and setting it is a **config event**,
    never a decision point; the engine never yields for it. The control must read "this round only".

### Module seams (Q13, Q14)

Each a deep module behind a narrow interface:

- **`rng`** — seeded PRNG as plain serialisable state, `next(state) → [value, state]`. No hidden
  mutation, no global.
- **`dice`** — rolling a willpower row and resolving a hero's die value:
  `max(highest single, best identical sum)` with the helm, the brew doubling, the wizard's flip. All
  of §7's fiddly arithmetic in one place, kept **separate from `battle`** precisely because it is
  where the rules are most easily misread and it must be testable alone.
- **`expectations`** — exact expected-value maths by enumeration. Pure, cacheable, no engine
  dependency.
- **`battle`** — *the* deep module: `start(config) → BattleState`, `step(state, answer?) →
  StepResult`, the round snapshot, and the running battle value. All of `R1`–`R11` behind it.
- **`policy`** — the auto-policy as a pure function `(decisionPoint, state) → answer + rationale`.
  **The engine does not import it.**
- **`aggregate`** — folds N finished battles into statistics and confidence intervals, and **runs
  inside the worker** (Q14): posting 10 000 result objects across a structured clone to do the
  arithmetic on the thread meant to stay responsive is backwards. This constrains *Worker protocol*.

A thin **driver** (~20 lines) loops `step` and routes each suspension to either `policy` or the UI.
**That driver is the only place modes A, B and C differ.**

### Routed elsewhere

- *Mode-C UX*: the manual-dice toggle and its per-die entry UI, the live battle-value display, and
  the optional step-back button the per-round snapshots now make possible.
- *Domain model and configuration schema*: the creature's temporary modifier, `playerCountOverride`
  as a nullable field, and the item-lock flags in hero state.
- *Worker protocol*: `aggregate` runs worker-side and streams statistics, not per-battle outcomes;
  the `aborted` outcome is part of what it reports.
- *Persistence*: the semver reader rules — lenient load, drop the unreadable, warn naming what was
  dropped, never fail.

## Amended by Mode C

[`11`](11-mode-c-ux.md) turned two options into requirements:

- **Within-round replay.** A round is recomputed from its round-start snapshot plus its ordered
  answers whenever one of them changes, never mutated in place. This is what lets play accept an item
  or a rune-stone choice *after* the dice have landed.
- **Config events are replayed in position**, not retroactively to round start: a mid-round edit
  never reaches back to dice already rolled.
- The **manual dice toggle** is redefined — it no longer controls whether a die may be overridden
  (always true in play) but whether the **die train waits** on every die.
- **Card draws are overridable** on the same terms as dice.

## Amendment, from the shield-versus-cards ruling

[`16`](16-shield-vs-dragon-cards.md) added one branch to the round loop and removed one yield.

**The round loop branches on `health.unit`.** Under `'willpower'` nothing changes. Under `'lives'`
(the dragon) §1 step 4 is **skipped on both sides**: no willpower is applied to the heroes and none to
the creature. The round yields an outcome, a life is removed on a hero win, and the card resolves. The
*difference* between the battle values is computed but used only for its sign.

Consequences inside the loop:

- **`DP-SHIELD` (`R5b`) does not fire** when `health.unit === 'lives'`. The shield's only usage in a
  dragon fight is the card block.
- **No hero can be knocked out before the card resolves**, so knock-out evaluation moves after card
  application in the `'lives'` branch.
- **`DP-CARD` replaces `DP-CARD-OPTION`** and the never-created `DP-SHIELD-CARD`: one yield per card
  resolution, fired **unconditionally** — including for gains and for sections with no choice — because
  play requires an explicit confirm on every card. Answered with
  `{ kind: 'shield', hero: HeroKind } | { kind: 'effect', option?: 0 | 1, target?: HeroKind }`.
- **Replay** covers the card exactly as it covers dice: a shield raised, an option chosen or a target
  picked is an answer in the round's ordered answer list, so changing it recomputes the round from its
  round-start snapshot. Nothing has to be un-applied.
