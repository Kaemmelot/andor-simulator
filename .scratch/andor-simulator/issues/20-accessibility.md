# Accessibility: keyboard models, roles, and the non-visual reading

Type: grilling
Status: resolved
Assignee: Sebastian
Blocked by: —

## Question

Graduated from the map's fog, and the **last hole in the destination**. [`14`](14-assemble-spec.md)
assembled a spec that is executable as it stands with exactly one exception, which the spec itself
names out loud:

> `spec.md` §13.2 — *"Because it takes input it needs a real keyboard model and an ARIA role — a
> headless `slider` primitive earns its place; it is not a `meter`. (The keyboard model itself is
> map-level fog, not this spec's.)"*

That deferral is a **design decision a build session would otherwise have to invent**, which is
precisely what the destination forbids. Every other accessibility surface the map accumulated hangs
off the same question, so they are settled together here rather than one at a time.

Settle:

- **The track widget.** [`10`](10-ui-layout-prototype.md) ruled it **interactive and the only control**
  for strength and willpower — the steppers are gone — laid out seven cells per row so the rows break
  at the 7 and 14 die breakpoints. What is its keyboard model: arrows only, `Home`/`End`, `PageUp`/
  `PageDown` by seven (a row, and a breakpoint), typing a number outright? What is its role — a
  headless `slider` is the spec's lean, but a slider whose visual grouping *encodes rules meaning*
  needs an accessible name and value text that carry the breakpoint, not just "9". `aria-valuetext`?
- **The roster reorder.** [`10`](10-ui-layout-prototype.md) took `svelte-dnd-action` because touch drag
  is mandatory. It supplies a keyboard reorder path; is that path good enough as shipped, does it need
  announcement wiring, and what is the non-drag fallback if it is not?
- **The die train.** [`11`](11-mode-c-ux.md) gave it chips for legal faces (six for a d6, four for the
  black die) with **number keys mapped to chip position** and a skip key. That is a keyboard model
  already — but it was designed as a *speed* affordance for a sighted user at a table, not as the
  accessible path. Does it survive as both, and what announces that the train is waiting?
- **The `NumberField`.** [`10`](10-ui-layout-prototype.md) banned `input type="number"` app-wide and
  hand-built a field that sizes to its content. Hand-built means the browser's own affordances are
  gone; what does it owe back?
- **The sparkline.** [`19`](19-play-win-chance-trace.md) ruled that each point **encodes its precision
  by dot weight**. A screen reader that reports only the values drops half of what the chart says. Is
  there a table fallback, a summary sentence, or is the `?` modal §8.7 already budgets the place this
  is answered?
- **The battle log and the round sheet.** [`11`](11-mode-c-ux.md) made the sheet the whole of `play`,
  with every die and item editable until Apply and the step unit **one participant row**. How does a
  non-visual user know which row is live, what changed when a row resolves, and that Apply is now the
  only remaining act? Live regions, or focus management?
- **Contrast, under both palettes.** [`09`](09-styling-approach.md) built parchment tokens and
  [`10`](10-ui-layout-prototype.md) added a hand-authored aged-leather dark palette plus a **user text-size
  setting**. Parchment is a *low-contrast* language by nature. What target do the two palettes meet, and
  what gives when a token fails it — the token, or the language?
- **Scope and enforcement.** [`12`](12-toolchain-and-pwa.md) settled that the UI is *barely* tested. Is
  any of this enforced (`eslint-plugin-svelte`'s a11y rules are on by default in Svelte 5 and will
  already be firing), or is it a spec section a build session follows by hand?

## Why now, and why one ticket

Every ticket above is closed, so nothing blocks this. It is deliberately **one** ticket rather than
six: the answers are interlocked — the track, the die train and the `NumberField` are all
hand-built controls that gave up native affordances for the same reason, and a keyboard model chosen
for one of them sets the idiom for the others.

The output is a **new `spec.md` section** (or an amendment threaded through §13) that replaces the
§13.2 deferral, plus whatever `CONTEXT.md` terms the discussion invents. With it, the spec has no
holes and the map is done.

## Answer

**Eight surfaces, one idiom, and a rule about attention.** The §13.2 deferral is replaced by a new
**`spec.md` §13.10**, with amendments threaded through §2.6, §8.7, §10.5, §10.7, §13.2, §13.3, §13.9
and §16.1. The spec has no holes left.

### 1. The posture — keyboard-complete, coherent but not narrated

**Keyboard completeness is a hard requirement; screen-reader support is coherent, not narrated.** Every
control has a name, a role and a value, and state that changes without focus is announced — but no
bespoke non-visual reading of a six-row round sheet with a live win chance is built. **Low-vision
support is the primary investment**, because it serves the user this app actually has: a phone at arm's
length in whatever light the table has. The honest question underneath was whether a blind user is a
target persona for a tool adjudicating a *printed* board game whose dice and cards are physical objects
on the table; the answer is that a low-vision user plainly is (§13.8 already bought a text-size setting
for them) and that a full non-visual narration is a large, untestable investment for someone who cannot
read the dragon card the app is asking about.

An unqualified **WCAG 2.2 AA claim across the app was rejected** — a claim we do not test is a claim we
break — while **contrast and text scaling meet AA as hard numbers**. "Best effort" was rejected for
re-opening the decision in every build session, which is what the map exists to prevent. The scope line
is stated out loud in the spec rather than left as an implicit gap, the same posture §16.1 already takes
on testing the UI at all.

### 2. The control idiom — a scale, a set, a bounded value

Three hand-built controls gave up native affordances for the same reason, and one rule assigns each its
role:

| the thing | what it is | role |
| --- | --- | --- |
| the **track** (§13.2) | a position on a scale | `slider` |
| the **die train's chips** (§10.7) | a closed set of alternatives | `radiogroup` |
| the **`NumberField`** (§13.3) | a bounded typed value | `spinbutton` |

The track and the chips are the instructive pair, and they were deliberately given **opposite** roles.
Both are a row of tappable cells; 1…20 is a scale, while the black die's `6, 8, 10, 12` is not. A
`radiogroup` for the track would enumerate twenty options to set one number and would model cells as
alternatives when they are positions; a `slider` for the black die would imply values between its faces.

### 3. The track — `slider`, and `aria-valuetext` carries the band

One tab stop. `←`/`↓` −1, `→`/`↑` +1, `Home`/`End` to the bounds, **`PageUp`/`PageDown` ±7** — the one
place the widget's geometry *is* the keyboard model, since seven is simultaneously a row and a band
boundary — and **digits type a value outright** (~300 ms accumulation buffer, `Escape` clears), because
with the steppers gone 1 → 17 is otherwise sixteen presses.

**`aria-valuetext` carries the band, not the bare number**: *"17 von 20 — 4 Würfel"*. A track that
reports "17" has thrown away the entire reason the widget is shaped like the printed board.

### 4. The `NumberField` — it owes back all four

Banning `input type="number"` (§13.3) cost the numeric keypad, arrow stepping, the bounds and the
role. All four come back: `<input type="text" inputmode="numeric">` restores the touch keypad — half of
why `type="number"` is ever wanted — carrying `role="spinbutton"`, the three `aria-value*` attributes,
`↑`/`↓` stepping and `Home`/`End`. **The `−`/`+` stay real focusable buttons with real names**,
redundantly with the arrows on purpose: two extra tab stops is a small price, and a switch- or
voice-control user has no arrow keys.

**The field is also where validation lands** — `aria-invalid` plus `aria-describedby` — which gives
§6's *structured target* a rendering contract rather than only a data shape. A **rules remark** (§10.3)
attaches identically but is **`role="note"`, never an alert**: a remark that interrupts is an error by
another name, and assisting rather than enforcing is the whole point of the third category.

### 5. Focus versus live regions — the rule that made the round sheet easy

**A blocking moment moves focus; everything else is a polite announcement.** §10.5 already enumerated
the blocking moments exhaustively — the row boundary, the archer's stop, a waiting die, Apply — which is
what lets this be a *total rule* rather than a heuristic, and it turns the accessible reading of `play`
into the structure of the sheet rather than a narration of it. The live row carries
`aria-current="step"`; `Next` moves focus to the newly-live row's heading; a resolved row announces
politely; and **when the last row resolves focus lands on Apply**, so the ticket's third question —
"how does a non-visual user know Apply is the only remaining act?" — answers itself and needs no
announcement. §10.12 makes the log the frozen sheets, so it inherits all of this and gets nothing
bespoke.

The die train falls out of the same rule: the train stopping on a die moves focus into that die's chip
group, and **with the train off nothing blocks and nothing steals focus**, so the non-visual reading of
the per-battle toggle matches the visual one exactly.

### 6. The die train survives as both

The number keys were designed as a *speed* affordance for a sighted user and turn out to be the
accessible path unchanged, because `radiogroup` makes them **self-describing**: a screen reader already
announces "6, 3 von 4", which *is* the position mapping. `Enter`/`Space` on the pre-filled chip **is**
the skip.

### 7. The roster reorder — a configuration question, not a design one

Checked rather than decided: **`svelte-dnd-action` ships the keyboard path** (Tab to an item,
`Space`/`Enter` to lift, arrows to move, `Escape` to cancel) with automatic live-region announcements.
It is taken **as shipped**; no fallback is built. The one obligation is that **its announcements default
to English**, so `setAriaStrings()` must be routed into the Paraglide catalogue or a German-default app
reorders its roster in English. That is a build-time wiring note, now in §13.3.

### 8. The sparkline — `role="img"`, and precision by exception

Not a table and not a bespoke chart description: **one `role="img"` with a generated label** —
*"Gewinnchance über 4 Runden: 62 %, 55 %, 41 %, aktuell 38 %."* Ten dots of supporting detail sitting
under a win chance that is already text immediately above them do not earn a data table. **Precision
enters the label only by exception**, appended when some point's half-width exceeds the auto-run's
target precision, because on an ordinary run every dot has near enough the same weight and saying so ten
times is noise; §8.7's already-budgeted `?` modal carries the *why*. The label is an interpolated
Paraglide message, not a string in the chart component.

### 9. Contrast — the token yields, never the language

Parchment survives as the visual language ([`09`](09-styling-approach.md)); the **token values yield**
until body text clears **4.5:1** and large text and UI boundaries clear **3:1** against their real
backdrop. Two riders: **the `feTurbulence` opacity is capped by the measurement and not by taste** —
texture over text is precisely where this idiom fails — and **colour is never the only channel**, which
the track's written key `1–7: 2 Würfel …` already satisfies, now stated as the general rule rather than
left as a coincidence of one widget. §13.8's lightening of wax red for the dark palette was the
precedent. The single carve-out is genuinely non-informational pixels. **A third "high contrast" palette
is refused**: a third hand-authored theme to keep in sync, and if parchment cannot be made legible then
parchment is the wrong language and an escape hatch does not fix that.

### 10. Enforcement — three tiers, no a11y test suite

1. `eslint-plugin-svelte`'s a11y rules are **errors, never disabled inline** (they are on by default in
   Svelte 5 and already firing); a disable comment is the signal a control has gone wrong. Now in §2.6.
2. The **render harness gains a contrast pass** over both palettes. It is already driving headless
   Chromium (§13.9), computing the ratio per text node is nearly free, and it is what turns §9 above
   from a promise into a number. The harness is also the thing that has actually *found* defects — five
   plus a `SyntaxError` on the layout prototype's first render.
3. Everything else is a **spec section followed by hand**, consistent with
   [`12`](12-toolchain-and-pwa.md)'s "the UI is barely tested".

## Consequences

- **`spec.md` §13.2's deferral is gone**, replaced by the model in §13.2 plus the new §13.10. The spec
  has no open decisions and no deferred design work.
- **Amended**: §2.6 (a11y rules are errors), §8.7 (the sparkline's label), §10.5 (the focus contract),
  §10.7 (chips are a `radiogroup`), §13.2, §13.3 (`NumberField` obligations, `setAriaStrings`), §13.9
  (the harness runs the contrast pass), §16.1 (`ui` gains two checks, and no a11y suite).
- **`CONTEXT.md` gains `Blocking moment`** — the term §10.5 has been using without naming, and the one
  the focus rule is stated in. It is defined against **row affordance**, so the pair carries the
  distinction that most decision points do *not* block.
- **No new seam, no new statistic, no new setting.** Text size and the two palettes already existed.
- One build-time obligation handed forward: `setAriaStrings()` into the Paraglide catalogue. It joins
  the German-terminology work the map already ruled out of scope.
