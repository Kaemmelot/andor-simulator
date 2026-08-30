# Statistics: what we compute and how we present it

Type: grilling
Status: resolved
Blocked by: 03

## Question

Exactly which numbers does the simulator report, how are they computed, and how are they presented so a player can act on them?

Fixed by the brief and by charting: chance of winning, per-hero **knock-out chance** (never "death"), expected willpower loss per hero, and — for mode B — the expected number of rounds remaining. A confidence interval is displayed on every reported number, and the count ladder is 1 000 / 10 000 (default) / 100 000 plus a free field.

Open:

- **The outcome taxonomy.** `GAME_RULES.md` distinguishes *creature defeated*, *heroes defeated* and *heroes withdrew*, and only the first counts as a win. Do all three surface, and is "win chance" strictly the first?
- **The willpower-loss subtlety.** The rules exclude knocked-out heroes from the willpower-left average entirely rather than counting them as 0, so the figure means "willpower he ended with in the fights he survived". That is easy to misread. Is that the right statistic, should expected *loss* be reported instead of willpower *left*, and how is the exclusion made visible rather than buried?
- **Confidence intervals** — which interval for a proportion (Wald is wrong near 0 and 1; Wilson is barely harder), what to show for a mean, and how they are rendered without turning the panel into a statistics paper.
- **Distributions beyond means.** Is a round-count histogram, or the distribution of ending willpower, worth showing? A mean alone hides a bimodal fight.
- **Mode B's "expected remaining rounds"** — computed by simulating forward from the live state, and reported alongside the same statistics recomputed from that state.
- **Presentation** — what a player glances at first. The single actionable number is probably win chance; everything else is supporting detail.
- **Which numbers a history entry stores**, feeding the persistence ticket.

## From the domain model

[`07`](07-domain-model-and-config.md) made per-fight seeds derivable from the run seed, so **any
individual fight in a run is reproducible and can be handed to mode C as a live battle**. Whether the
panel offers that — most usefully on the *aborted* share, and perhaps on the tail of a bimodal
round-count distribution — is this ticket's call.

## Answer

Fourteen questions ruled across three rounds. **Win chance is the app; everything else is
supporting detail.** Four outcome shares, three numbers per hero, one histogram, Wilson intervals
everywhere, and a history entry that records *what the app said* rather than only what happened.

### The numbers

1. **Four outcome shares, summing to 100 % (Q1).** `creature defeated`, `heroes defeated`,
   `withdrawal`, `aborted`. **Win chance is strictly `creature defeated`.** `heroes defeated` and
   `withdrawal` are never summed into a single "loss" figure: a withdrawal leaves every hero alive
   with his strength intact, and conflating the two would misinform the exact decision this app
   exists to support. **`aborted` is different in kind** — it says the configuration does not
   terminate, not that the fight went badly — so it renders as a **warning row shown only when
   non-zero**, above the win chance, because it invalidates everything below it.
2. **Three numbers per hero (Q2), overturning `GAME_RULES.md` §4-Simulator's single figure.**
   - **Knock-out chance** — the primary per-hero number.
   - **Expected willpower left, conditional on not being knocked out** — the §4-Simulator
     statistic, kept, but with the condition **in the label on screen**, not in a footnote.
   - **Expected strength loss** — `P(knock-out)`, floored to 0 for a hero already at 1 strength.
     New. A knock-out costs a strength point that never returns inside this app's scope, and it is
     the most decision-relevant cost of a fight; the rules document omits it entirely.

   Rejected: **unconditional willpower left** (averages two incompatible worlds — survived at 9,
   knocked out at 3 — into a mean describing neither, and lets a hero who started at 2 "gain"
   willpower by being knocked out); and **expected willpower *loss*** (undefined across a knock-out,
   which is not a loss of *n* willpower but a knock-out plus a restoration to 3).
3. **Wilson score interval at 95 % for every proportion (Q3)** — win chance, all four shares, every
   per-hero knock-out chance. Wald is wrong precisely where this app spends its time: win chances
   near 0 % and 100 % are the common case and are where Wald produces intervals crossing the bounds.
   For the conditional mean, a **normal interval** `mean ± 1.96·s/√n` off a **Welford** accumulator.
   **The trap: that mean's `n` is the *survived-fight* count**, which collapses toward zero exactly
   when knock-out chance is high — so **`n < 30` renders the number as `—`**, never as a mean with a
   meaningless interval.
4. **Rendered as the number with a small `± half-width` beside it**, never as a `[lo, hi]` bracket
   pair: brackets double the digits on screen and read as a range of *outcomes* rather than a
   statement of *precision*.
5. **Round-count histogram, yes; ending-willpower distribution, no (Q4).** "Is this a three-round
   fight or an eighteen-round grind?" is a question the means genuinely cannot answer and that drives
   a *configuration* decision the user can act on — hours and overtime. Bins `1…20` plus a `20+`
   overflow, bounded as *Worker protocol* requires. Ending willpower would be four distributions of
   21 bins answering a question knock-out chance already answers.
6. **Mode B's "expected remaining rounds" is not a second statistic (Q5).** A mode-B run starts from
   the live state, so its round-count distribution **is** the remaining-round distribution by
   construction. One accumulator, one histogram, one mean-with-interval; mode A labels it *rounds to
   resolve*, mode B labels it *rounds remaining*. No second code path.
7. **One decimal place throughout (Q10)** — percentages, willpower means and mean rounds alike;
   histogram counts are integers. The instinct is to round to whole percentage points, since a
   10 000-fight interval is ±1 pp. That instinct is wrong *here*: *Worker protocol* holds the run
   seed stable across debounced re-runs so consecutive configurations differ **only** by the change,
   and under common random numbers a genuine 0.3 pp effect is real and visible. **The interval
   communicates precision; the digits communicate the comparison.**

### Reopening one fight of ten thousand (Q6)

8. **The accumulator keeps the fight index of the first fight it sees in each of the four outcome
   classes** — four integers, no payload growth, and *Domain model* already made any fight
   reproducible from `runSeed + index`. That buys "open an example win / wipe / withdrawal" and, most
   valuably, **"open an aborted fight"**, which turns the `aborted` warning from an unactionable
   number into a debuggable one. Anything more selective — the tail of the round histogram — would
   need per-fight data that *Worker protocol* ruled out.

### Presentation (Q8)

9. **Three tiers.**
   - **Tier 1: win chance alone**, at display size, with its `±`. The single actionable number.
   - **Tier 2**, one quiet row: the outcome shares and mean rounds.
   - **Tier 3**: the **per-hero table** (hero, knock-out chance, willpower left if not knocked out,
     strength loss) and the **round histogram**. The table is open by default on desktop and
     collapsed on narrow screens; the histogram is collapsed by default everywhere.
   - The `aborted` warning, when it fires, sits **above tier 1**.
   - **Added by [`13`](13-dragon.md):** one more tier-3 number, the **chance of losing at least one
     item** — group-level, not per hero, with no distinction between one item and several. It exists
     for the same reason *expected strength loss* does (a permanent cost that outlives the fight), it
     is an estimate so it carries its Wilson interval, and it appears **only for a dragon fight**,
     since dragon card 2 is the only thing in the game that can take an item.
10. **Mode B keeps a win-chance trace (Q9).** Mode B re-reports after every round, but shows only the
    *current* number — while the story it actually tells is "we were at 62 % three rounds ago and we
    are at 41 % now". So: **one number appended per completed round** — the win-chance estimate from
    the run that finished at that round boundary — carried on the live state and drawn as a sparkline
    under tier 1 in mode B. Roughly ten numbers per battle. **A round contributes a point only when a
    run actually completed at that boundary**; superseded and user-stopped runs record nothing, so the
    trace has gaps and must be drawn as **points against round number**, never as a dense series.
    Storage routed to *Persistence*.

### What a history entry stores (Q11, Q13, Q14)

11. **Every entry stores its numbers — modes B and C included. A user overturn**, and on a stronger
    ground than the one proposed. The recommendation was to omit estimates from B/C entries because
    they are re-derivable in a second. They are — *from today's engine*. The point of storing them is
    that a later version's recomputation can be **compared against what the app actually reported at
    the time**, after a rules correction or an auto-policy change. An entry is therefore a record of
    **what was said**, not only of what happened.
12. **Mode A entry**: configuration, run seed, fights run, the complete final aggregate (the shares,
    the per-hero numbers, all intervals, the 21 histogram bins, the four example-fight indices),
    elapsed ms, and a flag marking a **user-stopped partial**. Never per-fight data.
    **Mode B / C entry**: the battle state, seed, PRNG state, decision log, the win-chance trace, and
    **the full aggregate as displayed**.
13. **`appVersion` stamped on every stored aggregate (Q13) — a second user ruling.** The proposal was
    a hand-bumped `resultsVersion`, incremented only on changes that could move the numbers; the
    ruling is the **actual version of the app that computed them**, which is unambiguous and needs no
    discipline to stay honest. It is **independent of `schemaVersion`**, which versions the *shape* of
    the state and deliberately would not change for a rules fix — the exact case this exists to catch.
    Never a build hash.
    **The consequence, which must be built for:** an entry goes out of date on *every* release, not
    only on number-moving ones. So the mismatch notice is **informational** — it names both versions
    and offers a re-run beside the stored numbers — and never implies the stored numbers are wrong.
14. **Provenance for numbers that were not current when saved (Q14).** *Worker protocol* leaves
    superseded results on screen marked stale, and mode C does not auto-run at all, so Save can land
    when the displayed aggregate belongs to an earlier state or when there is none. **Store what was on
    screen, with its provenance**: the aggregate carries its `fightsRun` and a **`staleness`** marker —
    `current`, `stale` (computed from an earlier state in this battle), or `absent`. An entry saved
    with `absent` is legal and simply has no numbers. Rejected: running a simulation on save (a save
    gesture that takes eight seconds and is cancellable is not a save gesture) and refusing to save
    (loses the fight, the one thing persistence must never do).

### Terminology (Q7)

15. **"Expected" is overloaded and stays overloaded, but the distinction is pinned.** The screen shows
    **projected battle value** — exact, by enumeration, from `expectations` — beside **expected
    willpower left** and **expected rounds**, which are sampled with real sampling error. Rather than
    rename anything user-facing, `CONTEXT.md` now separates an **expectation** (exact, never carries an
    interval) from an **estimate** (sampled, produced by `aggregate`, **always** carries one).
    **The interval's presence is the visible marker of which kind a number is — so it may never be
    omitted for tidiness.** `Win chance` and `Knock-out chance` also canonicalised.

### The fact *Adaptive simulation count* was waiting on (Q12)

16. **The governing interval is win chance alone** — not "the widest of everything reported". The
    per-hero conditional willpower mean has, by construction, a sample size of only the fights that
    hero survived, so in precisely the fights a user cares about — the marginal ones — its interval
    converges slowest and would hold a run open long past the point where the decision-relevant number
    stopped moving. Win chance is what the user acts on and what the held run seed exists to compare.
    The **width**, and whether adaptive stopping is on by default or user-visible at all, remain
    [Adaptive simulation count](18-adaptive-simulation-count.md)'s call.

### Routed elsewhere

- *Persistence*: the win-chance trace on the live state; the entry contents in §12; `appVersion` and
  `staleness` on the stored aggregate; the mismatch notice when a viewed entry is behind the running
  app.
- *Adaptive simulation count*: unblocked — the governing statistic is win chance.
- *UI layout prototype*: the three tiers, the `±` treatment, the collapsed histogram, the sparkline,
  and the per-hero table's narrow-screen form.
- *Mode C UX*: mode C shows no aggregate unless the user runs one, so the `absent` staleness case is
  its normal case, not an edge case.
- *Worker protocol* (already settled, now pinned down): the aggregate payload is the four shares, the
  per-hero triples, Wilson and Welford accumulators, 21 histogram bins, and four example-fight
  indices.
