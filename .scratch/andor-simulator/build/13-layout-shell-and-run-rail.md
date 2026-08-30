# 13: The layout shell and the run rail

**What to build:** the app's frame, with real numbers in it. Two selector rows and exactly one open
panel; a rail carrying the mode, the Run button and the win chance; and, when a run is going, the
intervals visibly narrowing. The panels themselves are still stubs — this ticket is the shell and the
results surface.

Spec: §13.1, §8.6, §11.9, §12.4.

**Blocked by:** 10, 12.

**Status:** ready-for-agent

- [ ] **Two selector rows and exactly one open panel.** Row 1 is the four heroes; row 2 is
      **Creature · Group · Settings**, styled identically. You never see a hero and the creature at once.
- [ ] **Two breakpoint layouts, not three.** One centred column at every width; at **≥1000 px** the rail
      becomes a permanent left sidebar and history a third column.
- [ ] Below 1000 px the rail is a sticky top bar whose detail is **folded by default**, with the fold
      arrow on the win block's bottom-right corner; at ≥1000 px nothing folds and the arrow is gone.
- [ ] **Three presentation tiers**: tier 1 is win chance alone at display size with its `±`; tier 2 is
      one quiet row of outcome shares and mean rounds; tier 3 is the per-hero table, the item-loss
      chance where it applies, and the round histogram. The table is open by default at ≥1000 px and
      collapsed on narrow screens; the histogram is collapsed everywhere and shows **7 bins (1…6, `7+`)
      with a *Show all 20* toggle**.
- [ ] The **`aborted` warning renders only when non-zero, above tier 1**, because it invalidates
      everything below it.
- [ ] **Every reported number carries its interval** — the interval's presence is the visible marker of
      an estimate. Rendered as the number with a small `± half-width`, **never a `[lo, hi]` bracket
      pair**. **One decimal place throughout**; histogram counts are integers.
- [ ] Conditional willpower left carries **its condition in the on-screen label**, and renders `—`
      below `MIN_SAMPLES_FOR_MEAN`.
- [ ] **Progress is the numbers**: the panel updates live from each `progress` message. Superseded
      results stay on screen visibly stale ("recomputing"). A **Stop** button keeps the partial numbers.
- [ ] **The fight count is always shown with its stop reason**, using §12.4's five labels. A progress
      bar exists for **manual runs only** — an adaptive run gets none.
- [ ] Example-fight affordances: open an example win / wipe / withdrawal, and **open an aborted fight**,
      from `runSeed + index`.
- [ ] Verified through the render harness at 390 px and ≥1000 px, both palettes.
