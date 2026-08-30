# 20: The two advisories

**What to build:** the two opt-in hints `play` offers, both off by default. One tells you what the
flip you are about to decline would need to be worth; the other adds a subordinate projected line
under the committed battle value.

Spec: §10.8, §10.9, §13.5's settings entries.

**Blocked by:** 18.

**Status:** ready-for-agent

- [ ] **Exactly two advisories, both opt-in, both off by default**, each with its own help icon in
      Settings.
- [ ] **The wizard-flip hint** renders **on the flip affordance itself**: the gain the policy's
      threshold demands at this moment. It exists because the flip is the one decision whose cost is
      invisible — declining spends nothing, so the mistake never announces itself.
- [ ] **The projected battle value** is the **same arithmetic the `auto` items policy runs**, not a
      second calculation of it. This is what puts `expectations` and the projection on the main thread —
      permitted by the dependency matrix through `engine/index.ts` only.
- [ ] **The two battle values are never shown side by side.** The foot always carries the committed
      line; with the advisory on, a **visually subordinate second line** appears beneath it —
      `expected to reach 24 · creature expected 21`. The word *expected* and the subordinate position
      are the entire distinction.
- [ ] With the advisory off, only one number exists and the confusion cannot arise.
- [ ] **Win chance is not an advisory** and is unaffected by these toggles.
