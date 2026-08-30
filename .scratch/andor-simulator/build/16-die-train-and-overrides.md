# 16: The die train and overrides

**What to build:** the mode's inner loop — about fifteen dice a round, entered fast. The sheet steps
through the current row's dice with their legal faces offered as chips, number keys mapping to chip
position; a per-battle toggle decides whether it waits for each die or races ahead and lets you
overwrite what you notice.

Spec: §10.4, §10.7, §13.10's chip idiom.

**Blocked by:** 15.

**Status:** ready-for-agent

- [ ] The dice of the current row are stepped one at a time, the current one highlighted, its **legal
      faces offered as chips**: six for a d6, **four for the large black die** — `6, 8, 10, 12`, because
      its faces are `6, 6, 8, 10, 10, 12`.
- [ ] **Number keys map to chip position** — `1`–`6` on a d6, `1`–`4` on a black die: one finger habit
      for both. Tapping any die starts the train from there. A **skip** keeps the drawn value, and
      `Enter`/`Space` on the pre-filled chip **is** the skip.
- [ ] **The chips are a `radiogroup`**, deliberately the opposite call from the track: `6, 8, 10, 12`
      is a closed set of alternatives, not a scale. The radiogroup's own announcement ("6, 3 von 4")
      **is** the position mapping, so the number keys are self-describing rather than secret.
- [ ] **The per-battle toggle controls whether the train *waits*, not whether you may override.** Off:
      the app rolls the row and moves on. On: the sheet stops on every die with the drawn value
      pre-filled and waits for accept-or-type. **Overriding needs no arming in either case.**
- [ ] With the train waiting, stopping on a die **moves focus into that die's chip group**; with it off
      **nothing blocks and nothing steals focus**, so the non-visual reading of the toggle matches the
      visual one exactly.
- [ ] **Anything the application draws at random, the table may replace** — exactly two things are
      drawn: every individual die, and every card draw. **The app draws regardless**, so the seed still
      describes the battle.
- [ ] An override is stored as an explicit value in the log, **marked as an override with the PRNG value
      it replaced**, so restoring never re-derives it.
- [ ] Everything else the table changes is a **config event**: a temporary modifier, or an edit to
      willpower, strength, hours, participation or an item's *remaining uses*. **Using an item is not a
      config event** — drinking the brew is `DP-BREW`. The engine never yields for a config event, and a
      mid-round one is **replayed in position**.
