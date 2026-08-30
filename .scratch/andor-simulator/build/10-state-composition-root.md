# 10: `state` — the composition root

**What to build:** the layer that ties the engine, the worker and storage into one live battle. It
owns the single live document, decides when a run is invalidated, holds the run seed stable so
consecutive configurations are comparable, and persists every step. No UI yet — but from here a
component can read a win chance that updates as the state changes.

Spec: §11.7, §11.8, §11.9, §12.1's two settings, §14.1, §14.2, §14.9.

**Blocked by:** 09.

**Status:** ready-for-agent

- [ ] Svelte 5 runes; `state` is the only module that may import worker client, storage, engine, stats
      and i18n together.
- [ ] **One live document.** `odds` runs from the live battle's round-0 snapshot; there is no separate
      configuration document, and switching modes cannot lose what was configured. Editing in `odds` at
      `round: 0` edits the live state directly.
- [ ] **One invalidation rule, stated once**: the state the run describes is no longer what is on
      screen. A config change, an `autopilot` step, a keystroke on a round sheet, a mode switch and
      opening a history entry all cancel as `superseded` and restart the debounce.
- [ ] **Backgrounding does not cancel.**
- [ ] **The run seed is held stable across debounced re-runs** (common random numbers) and is re-drawn
      only on an explicit Run press and on entering `odds` fresh. Run is never disabled mid-run.
- [ ] Auto-run vs manual Run as two distinct settings: **auto-run precision** (ladder + free field,
      default ±2 %) and **fights per manual run** (ladder + free field), plus auto-run delay (including
      0 and off) and the time budget in seconds.
- [ ] Superseded results stay in state, **marked stale**, until the first progress message of the next
      run replaces them wholesale. Stopping keeps the partial numbers, relabelled with the count reached.
- [ ] Validation issues live in derived state so they can be rendered beside a field as the user types.
- [ ] **View versus adopt**: opening a history entry leaves the live state untouched; edits and steps
      are allowed while viewing; **the first mutating act adopts**, and before it does, the outgoing
      live state is written to history as an autosave.
- [ ] Every step writes the whole live document through storage's queue; a reload restores the fight,
      the mode and the numbers (marked stale if the state has moved), but not which drawer was open.
