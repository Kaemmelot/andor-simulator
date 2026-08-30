# 14: The four config cards — `odds` end to end

**What to build:** the whole configuration surface, and with it the first complete mode. A user opens
the app, sets up four heroes and a creature, watches warnings appear beside fields as they type,
presses Run, and reads the odds. This is the app doing its primary job.

Spec: §13.3–§13.5, §6's rendering contract, §7.7's disclosure obligation, §14.1.

**Blocked by:** 05, 13.

**Status:** ready-for-agent

- [ ] **The hero panel**: strength renders **above** willpower; hours / overtime / retreat sit above
      both. Items are **emoji + name, never emoji alone** — ⛑️ Helm · 🔮 Rune stones · 🧪 Brew ●● ·
      🛡️ Shield ●○ · 🌿 Herb — with a **legend line** explaining `●○`, `🔒/🔓` and dimming.
- [ ] A **notes row** carries what tooltips used to hide: the inert-helm warning, "this herb is
      locked", "rolls one large black die instead of 3". **Tooltips do not exist and are used nowhere.**
- [ ] **No abbreviations reach the user** — a per-round modifier renders as a bold `+2` beside the
      value, with one help icon covering both, and the control reads "this round only".
- [ ] The three herb tokens are assignable **from any hero's panel**, each chip naming the hero who
      holds it otherwise; holding two is representable with a note that only one may be eaten per round.
- [ ] **Item locks sit beside each depletable item**, not behind a disclosure — per hero for brew and
      shield, **per token** for herbs.
- [ ] **Creature card**: presets, name, note, strength, health, the dice table, the temporary modifiers.
      Choosing a preset or changing difficulty / player count **re-fills the fields**; editing a field
      afterwards simply wins. The dragon stack editor is deferred to ticket 21.
- [ ] **Group card**: allies and player count only. **Settings card**: difficulty; fights per manual
      run; auto-run precision; auto-run delay; time budget; the seed as an editable text field with a
      *New seed* button; the auto-policy knobs; the two `play` advisories each with its own help icon;
      the locale switch; theme and text size. **The seed appears only in Settings.**
- [ ] `<select>` is **native, skinned**. Every numeric field is the `NumberField`.
- [ ] **Hero order is drag-reordered** via `svelte-dnd-action` on the roster chips, touch mandatory,
      `.roster { touch-action: none }`. Its keyboard path is taken as shipped, but **`setAriaStrings()`
      must be wired to the Paraglide catalogue** or a German app reorders in English.
- [ ] **The hero-order consumable bias (§7.7) is stated where the order is set**, not buried.
- [ ] Validation issues render at the field: errors block the Run button, **warnings block nothing**.
- [ ] In `play` every configurable policy knob is **inert and hidden**.
- [ ] Verified through the render harness; `eslint-plugin-svelte`'s a11y rules pass with **no inline
      disables**.
