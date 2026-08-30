# 17: Step back, the log, and the end of a fight

**What to build:** the rest of `play`'s shape. A fight reads downward as one document — the current
sheet, then every applied round frozen below it — you can step back a round as far as you like, and
when the battle ends the sheet is replaced by an outcome block that shows the aftermath *as* an
aftermath and saves itself.

Spec: §10.10, §10.12, §10.13, §14.7's second autosave trigger.

**Blocked by:** 16.

**Status:** ready-for-agent

- [ ] **Step back a round, unbounded**, in `play` and `autopilot`: it restores the previous
      round-boundary snapshot and reopens that round's sheet. **The round snapshots are the ring** — no
      bounded auto-snapshot mechanism is built.
- [ ] The log **records the rewind rather than erasing the round.** (This is deliberately unlike the
      win-chance trace, ticket 19, which drops points ahead of the current round.)
- [ ] Direct editing survives as the honest repair for a mistake noticed five rounds later.
- [ ] **The log is the sheets — no second rendering.** An applied round freezes into exactly the sheet
      you were looking at, read-only, collapsed to a one-line result (`Round 3 — heroes 24, dragon 21,
      dragon loses a life`) and expandable to the full sheet.
- [ ] Config events and rewinds render as **marginal lines inside the round they happened in**.
- [ ] The log lives **below the current sheet, in the same scroll**. It inherits the sheet's focus and
      announcement behaviour and gets nothing bespoke.
- [ ] At the end of a fight the sheet is replaced by an **outcome block** at the foot of the log: what
      happened, each hero's final willpower and strength, hours and overtime spent — showing a
      knocked-out hero **as** restored to 3 willpower and down a strength point, not silently applied.
- [ ] **The battle is autosaved the moment it ends**, so a finished fight cannot be lost by not saving.
- [ ] **The name field is not focused** — on a phone the keyboard would hide the outcome. The primary
      action is a button, *Name this fight*, which **promotes the existing autosave** rather than
      writing a second entry.
