# UI layout and the willpower/strength track widget

Type: prototype
Status: resolved
Blocked by: 07

## Question

What does this thing actually look like, at 390 px and at 1440 px?

Build a throwaway prototype — real HTML and CSS, no engine behind it — to react to. It must answer:

- **The track widget.** Willpower 1–20 and strength 1–14 as clickable track rows in the spirit of the hero board, because the tracks visually encode the die-count breakpoints at 7 and 14. How does that work under a thumb on a phone without becoming a 20-tap target strip? Compare against a plain number input plus a track *display*.
- **The hero panel.** Board values, items with their remaining uses, allies, participation toggle, hours, overtime and retreat — all always visible per the settled config surface — without the panel becoming a wall. Four of them at once on desktop; a stack or accordion on narrow screens.
- **The creature panel**, including the custom-creature editor and the legend-card strength selector for the tower skral.
- **Hero order**, drag-reorderable on desktop and workable by touch.
- **The mode switcher** and what visibly changes between modes A, B and C.
- **The results panel** — win chance foremost, with confidence intervals present but not shouting.
- **The history drawer**, with the live state pinned as its special newest entry and the mode filter.
- **The rolling-dice loading indicator**, if it turns out to be cheap.

Deliver the prototype as files in the repo, linked from the answer, plus the layout decisions it settled.

## Prototype

[`prototype/ui-layout/index.html`](../prototype/ui-layout/index.html) — one file, three variants at
`?variant=A|B|C`, width simulation via container queries at 390 / 768 / 1440, and a parchment /
aged-leather theme toggle. What each revision changed is in
[`prototype/ui-layout/README.md`](../prototype/ui-layout/README.md); rendered evidence is in
`prototype/ui-layout/shots/`, captured by
[`render.sh`](../prototype/ui-layout/render.sh) (see §9 of the answer).

## Routed here from *Styling approach*

The styling decision is made — Tailwind v4 with a zeroed theme, parchment as a **visual language** rather than a skin (see [`09`](09-styling-approach.md)). It left five questions that only a prototype can answer, and they are part of this ticket now:

- **How many genuinely distinct breakpoint layouts are there?** The brief says hero panels stack or accordion on narrow screens. If that plus a two-column split at wide is the whole story, the layout system is doing less work than assumed.
- **Is the willpower track interactive, or a readout?** It decides whether a headless `slider` (keyboard and ARIA for free) earns its place, or whether the widget is a `meter` that never takes input — and it feeds the map's open accessibility item.
- **What does dark mode *mean* under parchment?** There is no obvious dark counterpart; "dark parchment" is aged leather, not a dark UI. Decide this before naming tokens: it determines whether one palette with inverted lightness suffices or two must be hand-authored.
- **Is `input type="number"` acceptable anywhere,** or does every numeric field go through one hand-built `NumberField`? MDN advises against the native spinbutton. This determines a surprising amount of the form-styling workload.
- **Which drag-reorder mechanism** for hero order: `svelte-dnd-action` (the research's provisional pick), `@thisux/sveltednd`, or the native HTML drag-and-drop API. The trade-off is touch behaviour and keyboard accessibility, and it is best judged with a real panel under a real thumb.

## Routed here from *Adjudicate the round mechanics*

Two controls the hero panel did not previously have to carry. Both are always-visible config surface,
so they affect the "without becoming a wall" problem directly:

- **Three distinct herb tokens** (one +3, two +4, each single-use, at most one held per hero) instead of
  a herb with two uses. The items row now has to show *which* herb a hero carries, not just a count —
  and the same row still shows the shield's remaining uses and the brew's half-portions, which are three
  different shapes of "how much is left".
- **A temporary strength and willpower modifier** per hero: two small signed integer fields, cleared
  after every battle round. They are an escape hatch for unmodelled items, so they should be reachable
  but must not compete with the board values for attention — a candidate for the advanced disclosure,
  except that in mode C they are needed *mid-battle*, which the disclosure pattern may not suit.
- **A lock on depletable items** for modes A and B (do not spend brew, herb or shield). Whether this
  reads as a per-item toggle in the hero panel or a single global switch beside the other policies is
  partly a layout question — decide it here alongside [`04`](04-auto-policy.md).

## From the domain model

[`07`](07-domain-model-and-config.md) settled what the config surface actually holds:

- **Allies are a group-level control**, not a hero one — two checkboxes for the group (Prince
  Thorald, the shield dwarves), each adding +4 to the collective battle value regardless of who
  "carries" them.
- **Presets, difficulty and player count are form fillers.** Choosing a creature preset or changing
  either input **re-fills** strength, health and dice; editing a field afterwards wins. The UI owns
  this — the engine never reads difficulty or player count.
- **Validation renders inline.** `validate(state)` returns issues of `{ severity, code, params,
  target }` with a *structured* target (hero + field / creature + field / group + field), rendered
  through the i18n catalogue on every state change. **Errors** disable the Run button; **warnings**
  block nothing. This absorbs the map's "Validation and error UX" fog: only the presentation is left.
- **Inert items are offered, not hidden** — an archer may be given a helm, with a "no effect for this
  hero" warning beside it. Needs a visual treatment distinct from an invalid value.
- **Item locks sit beside each depletable item** on the hero panel, not behind the advanced
  disclosure.
- Die-count rows are **not** editable; the track widgets are the only thing that moves a hero between
  bands.

## From the auto-policy

[`04`](04-auto-policy.md) made **hero order** load-bearing for more than the wizard: item allocation is
greedy in hero order, so heroes early in the order burn the group's consumables first. The prototype must
make that visible where the order is set, not bury it in the spec.

Also: mode C's two opt-in **advisories** (the wizard-flip hint and the live projected battle value) need a
home in the layout — routed in detail to [`11`](11-mode-c-ux.md).

## Answer

Four revisions with the user at the screen, 2026-08-28. Prototype and its render harness:
[`prototype/ui-layout/`](../prototype/ui-layout/) — `index.html` (variants A, B and C in one file,
`?variant=`), `README.md` (what each revision changed), `render.sh` (headless capture), `shots/`.
Variant **C, "at the table"** won outright and is the design; A and B survive only as the comparison
that produced these rulings.

### 1. One thing at a time — the layout

- **Two selector rows and exactly one open panel.** Row 1 is the four heroes; row 2 is
  **Creature · Group · Settings**, styled identically. You never see a hero and the creature at once.
  This replaced four simultaneous hero panels (variant A) and a 2×2 card grid (variant B): both put
  the whole config surface on screen and both became the wall the ticket warned about.
- **Two breakpoint layouts, not three.** One centred column at every width; at **≥1000 px** the run
  rail becomes a permanent **left sidebar** and history a **third column**. The map assumed hero
  panels would stack or accordion per breakpoint — with one panel open at a time there is nothing to
  restack, so the responsive system does far less work than charting expected.
- **The rail** holds mode, the Run button, the win chance, and — unfolded — the outcome shares,
  the per-hero table and the histogram. Below 1000 px it is a sticky top bar whose detail is
  **folded by default**, with the fold arrow on the win block's bottom-right corner; at ≥1000 px
  nothing folds and the arrow is gone.
- **History is its own scroll container** — a sticky third column at ≥1000 px, a full-screen sheet
  below it. It never rides the page.

### 2. The track widget — the ticket's opening question

- **Interactive, and the only control.** Willpower and strength are set by tapping the track;
  the −/+ steppers beside them were removed as redundant. A `meter` readout plus a number field
  (variant B) was tried and rejected — it turns the board's shape into decoration.
- **Seven cells per row**, so the rows break after 7 and after 14 exactly like the printed board:
  willpower 1–7 / 8–14 / 15–20, strength 1–7 / 8–14. A 20-cell strip (variant A) is unusable under a
  thumb at 390 px; a 10-per-row grid works but says nothing about the bands.
- **No "already passed" treatment.** Cells below the current value were dimmed, then dimmed only in
  the ground, then — by the user's own reversal — not at all. Only the current cell is marked.
- Band colours (green / parchment / red) plus a written key (`1–7: 2 dice  8–14: 3  15–20: 4`) carry
  the die-count breakpoints. **Mis-tapping was tested and is not a problem**, so no confirmation, no
  undo, no long-press: the map's guard question is closed.
- Consequence for [`09`](09-styling-approach.md): the track takes input, so a headless `slider`
  primitive is worth its place for keyboard and ARIA; it is not a `meter`.

### 3. Drag and drop — `svelte-dnd-action` confirmed

Hero order is reordered by dragging the roster chips. The prototype implements this on **Pointer
Events** (one path for mouse, pen and touch: 8 px threshold, the chip dims, the target outlines, a
tap still selects) precisely to prove the requirement: **touch support is mandatory**, and the native
HTML5 drag API (variant A) has none. The build therefore takes **`svelte-dnd-action`**, confirming
[`09`](09-styling-approach.md)'s provisional pick — for keyboard operation and announcements on top
of what the prototype does by hand. `.roster { touch-action: none }` is the cost: a drag that starts
on a chip does not scroll the page.

### 4. `input type="number"` — nowhere

Every numeric field is one hand-built **`NumberField`** (− value +), and the tracks removed the two
most-used instances of it outright. What remains: hours, overtime, retreat, the two per-round
modifiers, creature strength and health, player count, the thresholds, the free fight count, the
round number and the die override. The field **sizes to its content** (`10 000` must not clip).

### 5. Dark mode under parchment

**One hand-authored "aged leather" palette**, ~16 tokens, swapped on `data-theme`. Not inverted
parchment — the ground goes to `#221a13`, ink to `#f6ecd6`, wax red lightens to `#e07253` so it stays
legible, and the noise overlay flips to `screen` at lower opacity. Verified in both themes on every
screen. **Text size is a user setting** beside it (16 / 18 / 21 / 24 px), because a parchment serif
at a table needs to grow.

### 6. The fourth card: Settings

Charting never anticipated this one. It holds **difficulty, fights per run (ladder + free field),
the seed as an editable text field with a *New seed* button, the auto-run delay, the auto-policy
(items policy and both thresholds), the two Play advisories each with its own help icon, and
appearance (theme, text size)**. Group keeps allies and player count only. **Difficulty and player
count deliberately live in different cards** despite both filling the legend-card strength — ruled by
the user. The seed appears **only** here; it was in the rail and was unusable there because it could
not be typed into.

### 7. Items, and the mobile-legibility failure

The first revision leaned on `title=` tooltips, which **do not exist for a touch user**. The fix is
three-layered and applies to the whole app:

- Every item is **emoji + name** (⛑️ Helm · 🔮 Rune stones · 🧪 Brew ●● · 🛡️ Shield ●○ · 🌿 Herb),
  never emoji alone.
- A **legend line** under the row explains `●○`, `🔒/🔓` and dimming.
- A **notes row** carries what tooltips used to hide: the inert-helm warning, "this herb is locked",
  "rolls one large black die instead of 3". This is where
  [`07`](07-domain-model-and-config.md)'s "inert items are offered, not hidden" actually lands.
- **`?` help buttons** open a modal explanation, on ~30 subjects — every item, the willpower bands,
  hours, overtime, retreat, the modifiers, allies, player count, difficulty, the dice table, the
  three thresholds, confidence intervals, knock-out chance, willpower-left's condition, aborted
  fights, the seed, the advisories, the histogram, the round and next-hero setters. The catalogue is
  `HELP` in `index.html` and is a **first draft of shippable copy**, aimed at someone who does not
  know Andor.

### 8. Rulings that change earlier tickets

- **Herb locks are per token, not per hero.** [`07`](07-domain-model-and-config.md) ruling 18 gives
  each hero three lock booleans (`brew`, `herb`, `shield`); the user ruled that **each of the three
  herb tokens locks separately**, because they are distinguishable tokens of different worth — you
  save the +4 and spend the +3. Since a token is held by at most one hero, a per-token lock is
  equivalent to per-hero-per-token. `herb: boolean` becomes a lock on the token record. Noted on
  [`07`](07-domain-model-and-config.md).
- **The three herb tokens are assigned from any hero's panel**, each chip naming the hero who holds
  it otherwise. Holding two is representable, with a note that only one may be eaten per round.
- **Play gains two setters** — the current **round number** and **which hero rolls next** — so the app
  can be pointed at a fight the table has already run ahead of, without replaying it. New scope,
  routed to [`11`](11-mode-c-ux.md).
- **Strength is displayed above willpower** on the hero card, and hours / overtime / retreat sit
  above both.
- **Confidence intervals appear on every reported number**, not only the headline — each outcome
  share and each per-hero figure. Confirms [`06`](06-statistics-and-reporting.md)'s rule at the
  level of pixels.
- **The round histogram shows 7 bins** (1…6, `7+`) with a *Show all 20* toggle;
  [`06`](06-statistics-and-reporting.md)'s 20-bin default is the expanded state.
- **No abbreviations reach the user.** "temp / str / wp" are gone; a per-round modifier renders as a
  bold `+2` beside the value with one help icon covering both.

### 9. What this cost to find out, and the harness

The authoring sessions had **no browser and no JS runtime**: Claude Code runs here as a
**strictly-confined snap**, so the host's `node` and `chromium` are visible under
`/var/lib/snapd/hostfs` but cannot be executed. Four revisions were written blind, and the first
render found five defects no amount of reading had caught — a `−0`, two clipped fields, a mode
switcher eating a third of the phone, and a rail that pushed every control below the fold. It also
caught a `SyntaxError` that a balanced-backtick check had passed, because the two offending backticks
sat inside a CSS comment **inside a template literal** and cancelled out.

**`prototype/ui-layout/render.sh`** is the answer: the user runs it, `node` parses the script,
Chromium writes eleven screenshots into `shots/`, and the console is grepped for runtime errors. The
prototype reads `?variant=&sel=&mode=&theme=&text=&drawer=&running=&frame=` so any state can be
captured without clicking. **Any later session that touches UI should ask the user to run it rather
than hand over unrendered markup.**

### Still open, routed elsewhere

- **Keyboard and screen-reader operation** of the track and the roster — the map's accessibility fog,
  now sharper: the track takes input, so it needs a real keyboard model.
- **The help catalogue needs a rules check and a German translation**, which is the same sourcing
  question as the terminology fog.
- The dragon's card stack and the custom-creature editor are stubs — [`13`](13-dragon.md).
