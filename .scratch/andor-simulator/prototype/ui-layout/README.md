# UI layout prototype — throwaway (rev 3)

For [`10-ui-layout-prototype.md`](../../issues/10-ui-layout-prototype.md). **Not production code**;
no engine behind it, every number is fake, all variants live in one file.

```
xdg-open .scratch/andor-simulator/prototype/ui-layout/index.html
```

`?variant=C` opens by default. **C is the design now**; A and B are kept only as the comparison that
produced the decisions. Black pill: `◀ ▶` cycles, `390 / 768 / 1440` simulates device width via
container queries, `☾ leather` toggles the dark palette.

**Never rendered by the authoring sessions** — no browser in that sandbox. A blank variant is a typo,
not a design statement.

## Settled by rev 1 (user's reaction)

1. **The track is interactive and it is the only control** for willpower and strength. The −/+
   steppers next to them are gone. Both tracks now render as a **grid** — willpower 2 rows of 10,
   strength 2 rows of 7 — which is also the fix for "all printed in one line" (rev 1 relied on
   flex-wrap; rev 2 uses `grid-template-columns`, which cannot silently not-wrap).
2. **One thing at a time (C's shape) wins** over four panels at once.
3. **Dark mode is aged leather, one hand-authored palette**, and it stays.
4. **`input type="number"` is used nowhere.** With the steppers gone from the tracks, the
   `NumberField` survives only for hours, overtime, retreat, temp modifiers, creature strength/health,
   player count and the thresholds.
5. Base type is **18 px** with every "small" size raised, and the leather palette's ink lightened.

## Changed in rev 2

**Structure**

- **Two selector rows.** Row 1: the four heroes, drag-reorderable (native HTML5 drag, as in A). Row 2,
  on its own line: **Creature** and **Group**. Exactly one panel is open at a time — hero, creature or
  group, never two.
- **Mode switcher moved into the left rail** (vertical, as in B).
- **The rail is the left sidebar at ≥1000 px** — mode, run controls, seed, History button, then win
  chance, outcome shares, the per-hero table and the round histogram, all always visible. Below
  1000 px the same rail is a sticky top bar and the `▲ / ▼` arrow (top right, as A's hero cards)
  collapses the detail. **The arrow is hidden entirely at ≥1000 px**, where detail never collapses.
- **Round-count histogram is always visible**, no longer inside a `<details>`, and now has x-axis
  labels (1, 5, 10, 15, 20+) with the median bar picked out.
- **Player count moved from the creature panel into Group**, beside difficulty.
- **The creature note has its own row.**
- **Advanced policies is a full-width block** below the group fields, so the summary no longer jumps
  sideways when it closes (rev 1 had it as the last item of a `flex` row after a spacer).
- **The two Play advisories** (wizard-flip hint, projected battle value) are now checkboxes inside
  Group → advanced. The Play overview box at the top of the column stays.
- **App version is shown above the history list**, and an entry computed by an older version still
  says so on the entry.

**Items and explanation** — the mobile-legibility problem

- Every item carries an **emoji plus its name**: ⛑️ Helm · 🔮 Runes · 🧪 Brew ●● · 🛡️ Shield ●○ ·
  🌿 Herb +4. Nothing is emoji-only, so nothing depends on a hover tooltip.
- A **legend line** under the items row explains `●○`, `🔒/🔓` and dimming.
- A **notes row** under that carries the things previously hidden in `title=` attributes: the inert
  helm warning, "this herb is locked", "rolls one large black die instead of 3".
- **`?` help buttons** throughout — items, willpower bands, hours, overtime, retreat, temp modifiers,
  allies, player count, difficulty, dice table, the three policy thresholds, confidence intervals,
  knock-out chance, willpower-left's condition, aborted fights, the seed, advisories, the histogram.
  Each opens a modal with a plain-language explanation aimed at someone who does not know Andor.
  The catalogue is `HELP` at the top of the script — read it, it is a first draft of real copy and
  the place rules mistakes would hide.

## Changed in rev 3

- **Reorder works by touch.** The roster row was rebuilt on **Pointer Events**, one code path for
  mouse, pen and finger; drag past 8 px, the chip dims, the target outlines, drop reorders, and a tap
  still selects. This settles the routed question: the real build takes **`svelte-dnd-action`**, which
  is this plus keyboard operation, screen-reader announcements and animated reflow. Variant A keeps
  the native HTML5 drag for comparison — it is the thing that does *not* work under a thumb.
- **The tracks break after 7 and after 14**, like the printed board: seven cells per row, so
  willpower runs 1–7 / 8–14 / 15–20 and strength 1–7 / 8–14.
- **A fourth card, ⚙️ Settings**, beside Creature and Group: fights per run (ladder plus a free
  field), the **seed as an editable text field** with a *New seed* button, auto-run delay, difficulty,
  the auto-policy (items policy and both thresholds), the two advisories — each with its own help
  icon — and **appearance: theme and four text sizes**. Group keeps only allies and player count.
- **Confidence intervals now sit on every number** — each outcome share, each per-hero figure,
  strength lost included. The verbose "95 % CI 61.4–63.4" line under the win chance is gone; the
  headline carries a compact `±1.0`.
- **The win chance is always on screen**, at every width. Only the detail below it collapses under
  the ▲ arrow, and that arrow is still hidden at ≥1000 px.
- **Histogram shows 7 bins** (1…6 and `7+`) with a *Show all 20* toggle.
- **Herbs get their own row** with the three real tokens — `+3`, `+4 (first)`, `+4 (second)` — each
  assignable to a hero, showing who holds it otherwise. A hero holding two is now representable, and
  a note says he may still eat only one per round.
- **Hours, overtime and retreat moved above the tracks**; the two per-round modifiers stay below.
- **No abbreviations in the UI.** "temp / str / wp" are gone. A modifier shows as a bold `+2` beside
  the value with a help icon; the fields read "Willpower this round" / "Strength this round"; the
  results columns read "Knocked out", "Willpower left", "Strength lost".
- Difficulty reads **brown (normal)** beside green (easy); `NumberField`s and selects no longer
  stretch to fill their row.

## Changed in rev 4

- Creature / Group / Settings chips use the **hero chip's shape** — emoji, name, details on their own
  lines — so nothing depends on the row being wide.
- **One help icon per track**, covering the value and its `+2` modifier together.
- **Every herb token has its own lock**, and still shows which hero holds it.
- The band-break bars on the tracks are gone (the row break already says it).
- **The seed is only in Settings** now, not in the rail.
- **The dice re-roll at the bottom of each bounce** (staggered, one face change per landing) and
  disappear entirely when no run is in flight.
- **One trailing button in the run row, right-aligned**: Stop while running, History otherwise.
- Play mode can be **pointed at the current round and the hero rolling next**, for when the table has
  run ahead of the app.
- **Strength sits above willpower.**
- The history panel is **its own scroll container** — a third sticky column at ≥1000 px, a fixed
  full-screen sheet below that. It no longer rides the page.
- **Difficulty is the first field of Settings → Simulation**; player count stays in Group.

## Still open

- ~~Mis-tapping a track~~ — tested by the user, not a problem. No guard needed.
- ~~Player count vs. difficulty~~ — ruled: they stay in separate cards.
- The dragon's card stack and the custom-creature editor are still stubs.
- Variants A and B no longer show the policy fields (those moved into C's Settings card); they are
  reference-only now.
- The `NumberField` inputs are `readonly`; only −/+ work. Presets do not really re-fill anything.
