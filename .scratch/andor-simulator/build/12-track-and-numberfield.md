# 12: The track widget and the `NumberField`

**What to build:** the two hand-built controls every panel in the app is made of. The track is the
printed board's willpower and strength strips, tappable and fully keyboard-operable; the
`NumberField` replaces the native number input everywhere and owes back everything that ban took
away.

Spec: §13.2, §13.3, §13.10's control idiom.

**Blocked by:** 11.

**Status:** ready-for-agent

- [ ] The track is **interactive and the only control** for willpower and strength — no −/+ steppers
      beside it, no `meter`-plus-number-field variant.
- [ ] **Seven cells per row**, so rows break after 7 and 14 exactly like the printed board: willpower
      1–7 / 8–14 / 15–20, strength 1–7 / 8–14. Band colours plus a **written key**
      (`1–7: 2 Würfel  8–14: 3  15–20: 4`) — colour is never the only channel.
- [ ] **No "already passed" treatment**; only the current cell is marked. No confirmation, no undo, no
      long-press.
- [ ] The track is a **`slider`**, not a `meter` and not a `radiogroup`: one tab stop,
      `aria-valuemin`/`valuemax`/`valuenow`, `←`/`↓` −1, `→`/`↑` +1, `Home`/`End` to the bounds,
      **`PageUp`/`PageDown` ±7**, and digits type a value outright (a ~300 ms buffer, `Escape` clears).
- [ ] **`aria-valuetext` carries the band** — *"17 von 20 — 4 Würfel"* — never the bare number.
      Accessible name from the field label.
- [ ] **`input type="number"` appears nowhere in the app.** The `NumberField` is `(− value +)`, **sizes
      to its content** so `10 000` cannot clip.
- [ ] It owes back all four native affordances: `<input type="text" inputmode="numeric">` for the touch
      keypad, `role="spinbutton"` with the three `aria-value*` attributes, `↑`/`↓` stepping, and
      `Home`/`End` to the bounds.
- [ ] **The `−`/`+` stay real focusable buttons with real names** (*"Stunden verringern"*), redundant
      with the arrows on purpose — a switch- or voice-control user has no arrow keys.
- [ ] **The field is where validation lands**: an issue sets `aria-invalid` and points
      `aria-describedby` at its text. A **rules remark** attaches the same way but is `role="note"`,
      never an alert.
- [ ] Both controls are screenshotted through the render harness and pass the contrast pass.
