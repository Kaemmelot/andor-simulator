# 15: The round sheet — `play`, minimally

**What to build:** the mode that records a round the table has already played. A row per participating
hero, the creature last, a foot carrying the battle value; `Next` resolves one participant, Apply
ends the round. Every landed die is tap-to-edit and the round recomputes rather than mutating, so the
user can see the dice and *then* decide.

Spec: §10.1–§10.6, §10.8's committed line, §10.9's win-chance rule, §13.1's view switch.

**Blocked by:** 14.

**Status:** ready-for-agent

- [ ] **Play does not drive the round. It records and adjudicates one already played.** Every prompt
      names the hero it belongs to, and the app never insists on being asked first.
- [ ] The sheet of §10.2: a head, one row per participating hero, **the creature as the last row**, a
      foot. The current row is highlighted. Not a strict prompt queue.
- [ ] **The step unit is a participant row.** `Next` resolves one participant; the round ends on
      **Apply**. Tapping a hero's row makes it current — "which hero rolls next" needs no UI.
- [ ] **Blocking moments are exactly**: after every row; the archer's *roll again / stop* inside his
      row; every die when the die train waits (ticket 16); and Apply. **Everything else is a row
      affordance, tappable whenever** — brew, each herb token, shield, wizard flip, rune stone.
- [ ] **Within-round replay**: changing any answer recomputes the round from its round-start snapshot
      plus its ordered answers. A retroactive archer stop makes his later dice cease to exist.
- [ ] **The app remarks and does not enforce.** A **rules remark** on the notes row states e.g. "by the
      rules the brew is drunk before the dice", blocks nothing, needs no dismissal, and **stays out of
      `validate()` entirely**. Not silence, not a confirm dialog.
- [ ] **The head** is a one-line summary that expands on tap and auto-expands only when it has something
      to say: the editable round number, who is taking part with the leave/retreat action per hero,
      hours and overtime paid, each hero's temporary modifier, and the die train's waiting toggle.
- [ ] The foot **always** carries the committed line, counting only what has landed — `heroes 14 ·
      creature —` — updating as you type. The projected line is ticket 20.
- [ ] The rail gains the two-way switch `[ Game values | Next step ]`. **The two views are exclusive**;
      mid-battle edits are made in the hero panel, one tap away. The pending prompt is **not** mirrored
      into the rail.
- [ ] **Win chance is live in `play`**, recomputed on every die entered and every item spent, with no
      special tuning — the same auto-run as every other mode.
- [ ] The focus contract: the live row carries `aria-current="step"`, `Next` moves focus to its heading,
      a resolved row announces **politely**, and the last row resolving puts focus on **Apply**.
