# Performance budget: what 10 000 fights and the parchment theme actually cost

Type: prototype
Status: resolved
Assignee: Sebastian
Blocked by: 07, 10

## Question

Graduated from the map's fog now that the engine's shape is settled: [`03`](03-engine-architecture.md)
chose **one generator-driven code path** for all three modes and explicitly refused a fused mode-A
fast path "until a measurement demands it". This ticket is that measurement.

Two budgets, one throwaway spike:

**The engine.** A mode-A run is 10 000 fights x ~10 rounds x ~15 yields, roughly 1.5M generator
suspensions, with the decision log off and no per-yield allocation. Settle:

- What does that actually cost on a mid-range phone, not a dev laptop?
- What is the acceptable ceiling before the debounced auto-run (default 400 ms) feels broken, and
  what does 100 000 fights cost at that rate?
- If it is too slow: does a fused fast path become necessary, and does the differential test
  `03` demands (both paths, same seed, identical outcomes) hold up as the safety net?
- Where the time actually goes — generator overhead, allocation, or the expectation maths the
  auto-policy runs per decision.

**The bundle.** The styling research ([`09`](09-styling-approach.md)) could run no build, so its
figures are compiler inputs and uncompiled sources: they establish ordering, not magnitude. One
build against real markup settles the *emitted* CSS and post-bundle JS weight, plus the 38.1 kB of
self-hosted fonts.

Blocked by [`07`](07-domain-model-and-config.md) (the spike needs hero and creature types) and
[`10`](10-ui-layout-prototype.md) (the CSS measurement needs real markup). The spike is throwaway
evidence, not production code; the answer records the numbers and the ruling on the fast path.

## From Mode C

[`11`](11-mode-c-ux.md) hands this ticket a workload charting did not anticipate. The user overturned
the recommendation to make the live win chance an opt-in advisory: **the rail's win chance is live in
play**, recomputed on every die entered and every item spent — roughly **15 full-run restarts a
round**, on a phone, while the round sheet re-renders.

Measure that case specifically. It takes no special tuning by decision ([`11`](11-mode-c-ux.md) §11):
same fight count, same auto-run delay as every other mode. If it proves too slow, the lever is the
fight-count setting that already exists, not a play-specific default.

---

# Answer

**The engine is fast enough everywhere but the dragon, the fused path is dead for good, and the one
allocation that genuinely hurts a phone is the round snapshot — which `odds` does not need.**

Evidence: [`prototype/perf-budget/`](../prototype/perf-budget/) (spike, page and headless runner)
and [`prototype/bundle-budget/`](../prototype/bundle-budget/) (a real Vite + Svelte 5 + Tailwind v4
build). Both READMEs list the fidelity choices and the deliberate approximations; **read those before
re-using any number**. Desktop is node v26.7.0, median of 3. Phone is Chrome 151 / Android, 6 cores,
calibration 49 ms for 20M integer ops, warm-up discarded, median of 3 per row.

## 1. The fused mode-A fast path is permanently refused

The suspension mechanism, measured in isolation and scaled by the run's real yield count, is
**3.7 % of a contested run on the phone** and 4.2 % on desktop (4.6 % dragon) — inside the run-to-run
spread. One suspension costs **16.5 ns** over a direct call, **19.7 ns** with the `step()` union
object on top.

[`03`](03-engine-architecture.md) ruling 3's refusal becomes **permanent rather than provisional**,
and the differential test it named as the price of admission is **never owed**. A second
implementation of the rules cannot pay for itself out of 3.7 %.

The question was answered **without writing the rules twice** — which was the cost 03 refused — by
measuring the mechanism synthetically and scaling it. That technique is the reusable part.

## 2. The `step()` union costs nothing

The tight `next()` loop lands **2.4 % under** the baseline on the phone, 0.7 % on desktop: inside the
noise. [`03`](03-engine-architecture.md) ruling 2's contract is unchanged, and the union object is
not a performance question.

*An earlier single timing said 16.7 % and was wrong.* See §8.

## 3. Round snapshots come off in `odds` — amending [`03`](03-engine-architecture.md) ruling 4

Against the warm drift-check baseline (169.4 ms), the phone puts **round snapshots at +18.7 %** and
the **decision log at +1.4 %**; desktop puts them at +3.7 % and +3.1 %. The log's cost is settled and
trivial — it is 342 k flat pushes. The snapshot is **26.6 k real deep copies**, and deep copies are
what a phone's allocator makes expensive.

**Ruling: `odds` keeps no round snapshots.** 03 ruling 4 takes a plain snapshot at every round
boundary so a reload replays at most one round, and [`11`](11-mode-c-ux.md) established that those
snapshots **are** the step-back mechanism — but **nobody can step back in `odds`, and no single fight
of a 10 000-fight run is ever resumed**, so it is paying for a capability that mode does not have.
`autopilot` and `play` keep them, as they keep the decision log.

**The ruling does not rest on the 18.7 %.** That figure is one suite run with 13–15 % spreads:
directional, not tight. At desktop's 3.7 % the snapshot would still come off, because it buys
`odds` nothing. The measurement sizes the prize (4–19 %); the unused capability is the reason.

The **decision log** needs no change: it is already off in `odds` by 03, and the phone has now
cleared it of the cost the cold run appeared to show. It writes **34.2 entries per fight** contested,
84.4 dragon.

## 4. The expectations memo is load-bearing

**×21.3 per fight without it** on the phone (×19–25 desktop), at a **99.2 % hit rate** against
**321 bounded row shapes** — 16.4 M hits to 135 k misses. [`04`](04-auto-policy.md)'s runtime
memoisation in `expectations` is vindicated, and the cache is bounded by row shapes, not by fights,
so it is free of the mid-battle-edit hazard that forbids memoising inside the engine.

## 5. The engine numbers

| workload, 10 000 fights | rounds/fight | yields | desktop ms | phone ms (warm) |
| --- | --: | --: | --: | --: |
| 2 heroes vs gor | 1.00 | 40 084 | 17 | 21 |
| 4 heroes vs troll | 1.01 | 130 381 | 74 | 80 |
| 4 heroes contested | 2.66 | 342 445 | 178 | **169–184** |
| 4 heroes, stalemate (round limit) | 3.11 | 394 941 | 186 | 195 |
| 4 heroes vs dragon | 5.85 | 843 959 | 365–394 | **416** |

- 100 000 fights extrapolates to **1.8 s** contested and ~4 s dragon, on either device.
- Play workload (15 restarts a round): desktop mean **166 ms** contested, **386 ms** dragon.
- **The mid-range phone is a documented ×3 multiplier, not a measurement.** The devices that ran the
  suite do 20 M integer ops in 33–49 ms, which is flagship-class. Every phone figure above should be
  read ×3 for a mid-range device: contested ~0.5 s, dragon ~1.25 s. **This is an assumption, stated
  so one run on a genuinely mid-range phone replaces it** without invalidating anything else here.

**The ticket's own ~10-rounds-a-fight estimate was wrong.** Real fights run 1–6 rounds, the dragon is
the longest realistic case at **5.85**, and a 10 000-fight run is **~840 k suspensions at most**, not
1.5 M. The `stalemate` preset was built to reach the 20-round safety limit and still averages 3.11,
because knock-outs end fights early: **the round limit is approached but rarely hit**, and `aborted`
reads 0.0 % everywhere. A true 20-round ceiling needs a creature that cannot hurt the heroes at all,
not merely an evenly matched one.

## 6. The dragon overruns the debounce — routed, not tuned

**A 10 000-fight dragon run is 416 ms warm on a flagship phone**, over the 400 ms debounce before any
mid-range margin, and ~1.25 s with it. Contested fits comfortably. Two rulings, both the user's:

**(a) It is [`18`](18-adaptive-simulation-count.md)'s to fix, not this ticket's and not
[`11`](11-mode-c-ux.md)'s to reopen.** No play-specific default fight count: 11 §11 stands. Adaptive
stopping is the right lever because it is not per-mode — 18's own *wall-clock budget* and *cheap
fights versus expensive ones* bullets are exactly this case, and a dragon run sitting at 99 %+ win
chance reaches a usable interval long before 10 000 fights. Routed to 18 as a concrete input.

**(b) The auto-run may be switched off entirely, making recalculation manual.** The map already has
the auto-run delay "configurable including 0 and off"; the user rules that **off** is a first-class
setting and that it **applies to `play`'s live win chance too**. Switched off, the rail's win chance
stops being live and updates only on **Run** — the user's own answer to a device that cannot keep up,
and the one lever that works on any workload without touching a default. It belongs in
[`10`](10-ui-layout-prototype.md)'s **Settings** card beside the auto-run delay, and the number it
leaves on the rail is **visibly stale** by the existing rule, not blanked.

Until 18 rules, [`05`](05-worker-protocol.md) already supplies the interim behaviour and it needs no
amendment: a superseded restart **discards**, `user-stopped` **keeps**, and a superseded result stays
on screen visibly stale.

## 7. The bundle

`bits-ui` is **dropped** — a user ruling made during this ticket. The split build priced it at
23.1 kB gzip for one `select`, larger than the entire Svelte runtime; it is replaced by a skinned
**native `<select>`**: zero bytes, correct ARIA for free, and on touch the system picker beats a
custom listbox. [`09`](09-styling-approach.md) had already found every other control must be
hand-skinned, so nothing else leaned on it. **This amends [`09`](09-styling-approach.md)**, and
leaves `svelte-dnd-action` as the only runtime dependency.

The confirming build makes it **−29.5 kB gzip, not the −23.1 predicted**: `bits-ui` was also holding
parts of the Svelte runtime alive (`vendor-svelte` 18.9 → 15.8 gzip) and its own helpers
(`vendor-other` 6.7 → 2.4).

| | before | after |
| --- | --: | --: |
| entry chunk gzip | 72.1 | **42.6** |
| shipped total gzip | 133.5 | **104.0** |
| shipped total brotli | 121.7 | **96.6** |
| first paint gzip | 115.9 | **86.3** |

Shipping build in full: entry **125.6 kB raw / 42.6 gzip / 37.9 brotli**, CSS 19.7 / 5.3 / 4.6,
worker 12.9 / 4.6 / 4.3, service worker 22.3 / 8.4 / 7.5, fonts 38.1 raw, help chunks ~0.5–0.8 gzip
each. **Shipped total 226.9 kB raw / 104.0 gzip / 96.6 brotli**; **first paint 86.3 gzip /
80.8 brotli**.

Attribution build (one chunk per dependency, for reading only): our app code **17.0 gzip**,
`vendor-svelte` 15.8, `vendor-dnd` 11.6, `vendor-other` 2.4, `vendor-bits-ui` an empty 0.08 kB stub.

Four bundle findings stand:

1. **Emitted CSS is 19.7 kB raw / 5.3 kB gzip** with the theme zeroed. Tailwind v4 is nearly free
   here — the one place [`09`](09-styling-approach.md)'s ordering-only research could have been badly
   wrong, and was not.
2. **Fonts are 38.1 kB**, matching 09's researched figure exactly. `@fontsource` also emits a `.woff`
   fallback beside every `.woff2` (45.0 kB more); no browser that runs Svelte 5 needs it, and 09 puts
   fonts in `public/fonts/` by hand anyway, so it would never ship. Counted separately, in no total.
3. **The lazy help chunks work as [`12`](12-toolchain-and-pwa.md) designed them**: ~0.5–0.8 kB gzip
   per topic per locale, precached but never parsed at start-up.
4. **Sourcemaps ship but are not precached** — the workbox glob excludes `.map`. 967 kB raw /
   258 kB gzip of sourcemap against a 227 kB shipped total. Deliberate.

## 8. Measurement hazards — do not repeat these

- **Ordering drift dominates.** A single timing put the tight loop 16.7 % ahead of the baseline; with
  a median of 3 and a drift-check baseline it collapsed to ~1 %. **Never rule on a single timing**,
  and read every variant against the **drift-check row**, not the ladder row — on both devices the
  raw `vs base` column is misleading by 8–10 %.
- **The first row is cold.** The first phone run had no warm-up and every later row, drift check
  included, beat the baseline by ~28 %. It produced an apparent decision-log cost of **+27.3 %** that
  the warm run reduced to **+1.4 %** — the single largest error this ticket made, and it survived
  only because it was a satisfying result. The page now runs a discarded warm-up first.
- **Pick a workload that lasts.** Four heroes crush a troll in **1.01 rounds** — arithmetically
  correct but it measures nothing. The default preset is `contested`.
- **Watch the sanity line.** Win chance, mean rounds and aborted share are printed on purpose; a
  100.0 % win at 1.01 rounds is what exposed the troll workload.

## 9. Corrections found — none in the rules

- The archer's five-die optimal-stopping value is **5.1296296**, and `GAME_RULES.md`'s printed
  **5.130 is correct**. An earlier revision of `bench-node.js` asserted 5.1299726 and reported a
  false MISMATCH. All eight expectation assertions pass on both devices: archer
  3.500 / 4.250 / 4.667 / 4.944 / 5.130, black die 8.667, two black with sums 12.222, helm with three
  d6 6.306.
- Determinism holds: same seed twice identical, `step()` union versus tight loop identical, round for
  round.
- **No error in `GAME_RULES.md` was found by this ticket.**

## 10. Routed elsewhere

- **[`03`](03-engine-architecture.md)**: ruling 3's refusal of the fused path is permanent and the
  differential test is never owed (§1); **ruling 4 is amended — no round snapshots in `odds`** (§3).
- **[`09`](09-styling-approach.md)**: `bits-ui` dropped for a native `<select>`, **−29.5 kB gzip**
  (§7).
- **[`18`](18-adaptive-simulation-count.md)**: the dragon's 416 ms is the concrete wall-clock case
  its stopping rule must answer (§6a). Noted in that ticket.
- **[`10`](10-ui-layout-prototype.md)** and **[`11`](11-mode-c-ux.md)**: auto-run **off** is a
  first-class Settings entry and it makes `play`'s win chance manual (§6b). 11 §11 is otherwise
  untouched.
- **[`14`](14-assemble-spec.md)**: the bundle table, the corrected rounds-per-fight figures, and the
  ×3 mid-range assumption as a stated assumption.
