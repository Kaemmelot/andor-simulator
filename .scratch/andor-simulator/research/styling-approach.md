# Styling approach: CSS framework or bespoke theme

Research findings for ticket `09-styling-approach`.

**Method.** Every version number, file size and capability claim below was checked against a
primary source on **2026-08-28**: the npm registry, the packages' own published tarballs, the
projects' own documentation sites, the GitHub REST API, and `fonts.googleapis.com` /
`fonts.google.com/metadata/fonts`. No blog round-ups were consulted. Where a number is
*measured by me* rather than quoted, the method is stated so it can be re-run. Where something
could **not** be established from a primary source it is listed in §11, not guessed.

**Constraints this recommendation is written against** (from [`map.md`](../map.md)): Vite +
Svelte 5 + TypeScript + pnpm; installable PWA that should open instantly; German **and**
English with no hard-coded user-facing strings; layout genuinely different per breakpoint (hero
panels become a stack/accordion on narrow screens); one bespoke widget (a willpower/strength
**track** encoding the 7/14 die breakpoints); drag-reorderable hero order; Vitest, no CI; dark
mode optional but wanted; parchment-and-ink flavour.

---

## 1. Version snapshot as of 2026-08-28

All rows read from the npm registry (`https://registry.npmjs.org/<pkg>`) and the GitHub REST
API on 2026-08-28. "Repo pushed" is `pushed_at` from the API — a liveness signal, not a release.

| Package | `latest` | Published | Repo pushed | Stars | Notes |
|---|---|---|---|---|---|
| [`svelte`](https://www.npmjs.com/package/svelte) | 5.56.10 | 2026-08-20 | — | — | baseline |
| [`tailwindcss`](https://www.npmjs.com/package/tailwindcss) | 4.3.3 | 2026-07-16 | — | — | also `v3-lts: 3.4.19` |
| [`@tailwindcss/vite`](https://www.npmjs.com/package/@tailwindcss/vite) | 4.3.3 | 2026-07-16 | — | — | peer `vite: ^5.2.0 \|\| ^6 \|\| ^7 \|\| ^8` |
| [`daisyui`](https://www.npmjs.com/package/daisyui) | 5.7.22 | 2026-08-24 | 2026-08-24 | 42 222 | zero runtime deps |
| [`open-props`](https://www.npmjs.com/package/open-props) | 1.7.23 | 2026-01-31 | 2026-08-11 | 5 502 | `beta` tag at `2.0.0-beta.5` |
| [`@picocss/pico`](https://www.npmjs.com/package/@picocss/pico) | 2.1.1 | **2025-03-15** | 2026-05-09 | 16 823 | no release in ~17 months |
| [`@skeletonlabs/skeleton`](https://www.npmjs.com/package/@skeletonlabs/skeleton) | 5.0.1 | 2026-08-19 | 2026-08-27 | 6 047 | peer `tailwindcss: ^4.0.0` |
| [`@skeletonlabs/skeleton-svelte`](https://www.npmjs.com/package/@skeletonlabs/skeleton-svelte) | 5.0.1 | 2026-08-19 | ″ | ″ | peer `svelte: ^5.40.0`; 31 `@zag-js/*` deps |
| [`bits-ui`](https://www.npmjs.com/package/bits-ui) | 2.19.0 | 2026-08-20 | 2026-08-20 | 3 510 | peer `svelte: ^5.33.0` |
| [`@melt-ui/svelte`](https://www.npmjs.com/package/@melt-ui/svelte) (legacy) | 0.86.6 | **2025-03-28** | 2025-09-30 | 4 182 | peer allows Svelte 3/4/5 |
| [`melt`](https://www.npmjs.com/package/melt) (next-gen) | 0.44.0 | **2026-01-04** | 2026-03-04 | 328 | peer `svelte: ^5.30.1`; repo [`melt-ui/next-gen`](https://github.com/melt-ui/next-gen) |
| [`svelte-dnd-action`](https://www.npmjs.com/package/svelte-dnd-action) | 0.9.79 | 2026-08-21 | 2026-08-21 | 2 123 | peer `svelte: >=3.23.0 \|\| ^5.0.0-next.0` |
| [`@thisux/sveltednd`](https://www.npmjs.com/package/@thisux/sveltednd) | 0.7.0 | 2026-07-31 | — | — | peer `svelte: ^5.0.0` |

**The one thing that most contradicts stale intuition:** *Melt UI split in two.* The original
[`melt-ui/melt-ui`](https://github.com/melt-ui/melt-ui) (the "builders" API, 4 182 stars) last
**released** 2025-03-28 and last saw a repo push 2025-09-30. The Svelte-5 rewrite is a
different package, [`melt`](https://www.npmjs.com/package/melt), in a different repo
([`melt-ui/next-gen`](https://github.com/melt-ui/next-gen), 328 stars), last released
2026-01-04 and last pushed 2026-03-04. Neither half looks actively developed today. Anyone
reasoning from "Melt UI is the Svelte headless library" is reasoning from 2024.

---

## 2. Measured sizes

### 2.1 Stylesheets (downloaded and gzipped locally, `gzip -9`)

| File | raw | gzip |
|---|---:|---:|
| [`@picocss/pico@2.1.1/css/pico.min.css`](https://unpkg.com/@picocss/pico@2.1.1/css/pico.min.css) | 83 319 B | 11 640 B |
| [`pico.classless.min.css`](https://unpkg.com/@picocss/pico@2.1.1/css/pico.classless.min.css) | 71 040 B | 10 315 B |
| [`open-props@1.7.23/open-props.min.css`](https://unpkg.com/open-props@1.7.23/open-props.min.css) | 29 566 B | 7 667 B |
| [`open-props@1.7.23/normalize.min.css`](https://unpkg.com/open-props@1.7.23/normalize.min.css) | 9 041 B | — |
| `tailwindcss@4.3.3/preflight.css` (source) | 8 489 B | 2 920 B |
| `tailwindcss@4.3.3/theme.css` (source) | 19 586 B | 4 938 B |
| [`daisyui@5.7.22/daisyui.css`](https://unpkg.com/daisyui@5.7.22/daisyui.css) (**plugin source**) | 1 124 692 B | 95 867 B |
| [`daisyui@5.7.22/themes.css`](https://unpkg.com/daisyui@5.7.22/themes.css) (**plugin source**) | 38 347 B | 6 433 B |

Two caveats that matter more than the numbers:

- Pico's figures are **the whole framework, always shipped**. Nothing tree-shakes it. Its npm
  tarball is 19.5 MB unpacked because it ships ~20 pre-built colour variants; you pick one file.
- The Tailwind and daisyUI figures are **inputs to a compiler, not shipped bytes**. Tailwind v4
  emits only the utilities your source actually uses, plus preflight, plus the theme variables in
  use ([theme docs](https://tailwindcss.com/docs/theme)). daisyUI is `@plugin "daisyui"` inside
  Tailwind ([install docs](https://daisyui.com/docs/install/)), so its 1.1 MB source is
  irrelevant — but I could **not** measure the emitted CSS for this app (§11).
- Open Props' own site claims **4.0 kB brotli for 500+ props**
  ([open-props.style](https://open-props.style/)); my gzip figure of 7 667 B is consistent with a
  brotli figure roughly that size. It also documents `postcss-jit-props` to emit only used props.

### 2.2 JavaScript (from the published tarballs; concatenated ESM/`.svelte` sources, gzip -9)

These are **pre-compile, pre-bundle, pre-tree-shake source sizes**. They are an ordering signal,
not a shipped-bytes prediction. I could not run a real bundler here (§11).

| Unit | raw | gzip |
|---|---:|---:|
| `bits-ui@2.19.0` — entire `dist/` | 1 131 353 B | 181 417 B |
| `bits-ui` — `switch` only | 5 693 B | 1 468 B |
| `bits-ui` — `accordion` only | 16 095 B | 3 263 B |
| `bits-ui` — `slider` only | 45 492 B | 7 313 B |
| `bits-ui` — `select` only | 65 757 B | 10 768 B |
| `melt@0.44.0` — entire `dist/` | 219 974 B | 42 545 B |
| `@skeletonlabs/skeleton-svelte@5.0.1` — `dist/` (`.svelte` sources) | 317 497 B | 20 609 B |
| `@zag-js/dom-query@1.43.0` (Skeleton's shared runtime) | 61 067 B | 14 795 B |
| `@zag-js/select@1.43.0` | 43 502 B | 7 566 B |
| `@zag-js/slider@1.43.0` | 38 950 B | 8 218 B |
| `svelte-dnd-action@0.9.79` — `dist/` | 130 278 B | 30 174 B |
| `@thisux/sveltednd@0.7.0` — `dist/` | 80 987 B | 20 816 B |

Read the two headless libraries the right way: **per-primitive** they are cheap (a switch is
~1.5 kB gzipped of source). The 181 kB figure is only what you'd pay if you imported all 44.

---

## 3. Comparison table

Legend: ●●● strong / ●● workable / ● weak / — not applicable.

| | Svelte 5 | Per-breakpoint layout | Form controls | Size | Parchment theming | Dark mode | Hosts a bespoke widget | i18n safety |
|---|---|---|---|---|---|---|---|---|
| **Tailwind v4** (tokens + utilities) | ●●● framework-agnostic; no Svelte coupling at all | ●●● `sm:`/`md:`, `max-*`, `min-[…]`, `@container` | ● styles nothing; you write every control | ●●● emits only used utilities | ●●● `@theme` *is* a token layer; `--*: initial` wipes defaults | ●●● `dark:` on `prefers-color-scheme`, or `@custom-variant` | ●●● no opinions to fight | ●●● pure CSS, zero strings |
| **DaisyUI 5** (on Tailwind) | ●●● CSS-only, no JS, no framework binding | ●●● inherits Tailwind | ●● real `input`/`select`/`toggle`/`range` classes; still no number widget | ●● adds semantic classes + a theme block | ●● 21 colour slots + `--radius-*`, `--depth`, `--noise`; but it is a *Material-ish* look you'd be overriding | ●●● `prefersdark` flag per theme | ●● fine, but its aesthetic bleeds into the widget | ●●● CSS-only |
| **Open Props 1.7.23** | ●●● plain CSS variables | ● tokens only; you write the media queries | — styles nothing (optional `normalize`/`buttons` submodules) | ●●● ~7.7 kB gzip whole, less with JIT | ●● gives you a *vocabulary*, not a palette; the parchment values are still yours | ●● `prefers-color-scheme` handled in its normalize module | ●●● | ●●● |
| **Pico 2.1.1** | ●●● global CSS, framework-agnostic | ● one fixed container ladder; hard to express "accordion below 768 px" | ●●● best out-of-box native-element forms of the lot | ●● ~11.6 kB gzip, all-or-nothing | ●● 130+ `--pico-*` variables, but the *shape* (rounded, airy, modern) resists parchment | ●●● `data-theme` + `prefers-color-scheme` | ● its classless global rules reach into your widget's markup | ●●● |
| **Skeleton 5.0.1** | ●●● peer `svelte: ^5.40.0`, runes-native | ●●● inherits Tailwind 4 | ●●● broadest component set (accordion, switch, slider, select, tabs, steps…) | ● 31 `@zag-js/*` deps; heaviest runtime here | ●● theme = CSS custom properties, generator at [themes.skeleton.dev](https://themes.skeleton.dev/) | ●●● `data-theme` | ●● usable, but you inherit its token names | ●●● no English literals found (§6) |
| **Bits UI 2.19.0** | ●●● peer `svelte: ^5.33.0`, runes-native | — orthogonal | ●●● behaviour+a11y for select/switch/slider/accordion; **no number field**, **no sortable** | ●●● per-primitive, tree-shakes | ●●● ships no styles at all | — you own it | ●●● explicitly "completely unstyled" | ●●● no English literals found (§6) |
| **Melt (`melt` 0.44.0)** | ●● runes-native but ~18 builders and stalled since 2026-01 | — | ●● has Slider/Select/Toggle/Accordion; **no number field**, **no switch**, **no sortable** | ●●● small | ●●● unstyled | — | ●●● | ●●● |
| **Bespoke CSS on a token layer** | ●●● Svelte scopes component CSS natively | ●●● plain `@media` inside each `<style>` | ● you write everything | ●●● only what you author | ●●● total control | ●● you write the two palettes | ●●● | ●●● |

---

## 4. Per-candidate assessment

### 4.1 Tailwind CSS v4

**What it actually is now.** v4 is configured *in CSS*. `@theme { --color-…: …; --font-…: …;
--breakpoint-…: … }` declares design tokens **and** generates the matching utilities; `--*:
initial` inside `@theme` deletes the entire stock theme so only your parchment palette survives
([Theme variables](https://tailwindcss.com/docs/theme)). Breakpoints are mobile-first —
`sm` 40rem, `md` 48rem, `lg` 64rem, `xl` 80rem, `2xl` 96rem — with `max-md:` for
below-a-breakpoint rules, `min-[600px]:` for one-offs, and `@container`/`@md:` for
container queries ([Responsive design](https://tailwindcss.com/docs/responsive-design)). Dark
mode is `dark:` on `prefers-color-scheme` by default, switchable to a data attribute with
`@custom-variant dark (&:where([data-theme=dark], [data-theme=dark] *))`
([Dark mode](https://tailwindcss.com/docs/dark-mode)).

**Real trade-off.** Two things, and neither is the one people complain about.

1. Tailwind styles **nothing**. Preflight strips the browser's default form styling and hands
   back naked elements. For an app that is *mostly forms*, you are writing every input, select
   and toggle yourself either way — Tailwind neither helps nor hinders that; it just refuses to
   pretend otherwise.
2. It is a **native-binary build dependency**. `@tailwindcss/oxide@4.3.3` resolves one of 12
   platform packages (`linux-x64-gnu`, `darwin-arm64`, `wasm32-wasi`, …). On a
   no-CI, single-developer, pnpm project that is a small but real supply-chain and
   reproducibility cost that a stylesheet of hand-written custom properties does not have.

The thing it is unambiguously best at here is the **per-breakpoint layout** requirement.
"Hero panels are a grid at `md` and an accordion below" is one line of variants next to the
markup, and the `max-*` variants mean you never have to invert the whole design to express a
narrow-only rule.

### 4.2 DaisyUI 5

**What it is.** A `@plugin "daisyui"` for Tailwind that adds semantic class names (`btn`,
`input`, `select`, `toggle`) and a theme system: `@plugin "daisyui/theme" { … }` sets
`--color-base-100/200/300`, `--color-base-content`, eight semantic colour pairs, plus
`--radius-selector/field/box`, `--size-selector/field`, `--border`, `--depth`, `--noise`, with a
`prefersdark` flag that binds a theme to `prefers-color-scheme: dark`
([Themes](https://daisyui.com/docs/themes/)). It ships **no JavaScript** — `daisyui@5.7.22` has
no `dependencies` at all — so there are no baked-in English strings anywhere.

**Real trade-off.** DaisyUI's token surface is genuinely well-shaped for re-skinning: parchment
becomes `--color-base-100`, ink becomes `--color-base-content`, and `--noise` is even a
built-in paper-grain hook (see §9). But the *geometry and idiom* stay DaisyUI's — a modern,
soft-cornered, componentised look. You would be spending the theme budget dragging it away from
its defaults rather than starting where you want to be. And for this app the component
inventory buys little: there is no number-track, no willpower widget, no drag-reorder list in
it. You'd take on a class vocabulary to get buttons and toggles you'd restyle anyway.

Where it *would* pay for itself: if you decide the parchment theme should be a light coat over
a conventional UI rather than the point of the design.

### 4.3 Open Props 1.7.23

**What it is.** 500+ CSS custom properties — colours, sizes, shadows, easings, durations,
radii, a `--gradient-*` set, custom media queries — importable whole or per-module, with
`postcss-jit-props` to emit only what you reference ([open-props.style](https://open-props.style/)).
It styles nothing.

**Real trade-off.** The honest question is whether you want *someone else's* token values.
Open Props' contribution is a well-reasoned scale (fluid sizes, perceptually spaced colour
ramps). But the parchment palette, the ink colour, the two or three radii and the one or two
shadows this app needs are perhaps 25 custom properties you can write in fifteen minutes and
will tune by eye anyway. Importing 500 to use 25 is not a *size* problem after JIT — it's a
*conceptual* one: the token layer stops being a document of your decisions and becomes a
dependency you grep.

Also worth flagging: `latest` is 1.7.23 from **2026-01-31**, with a `2.0.0-beta.5` sitting on
the `beta` tag. A long-running beta on the `beta` dist-tag is not a red flag for a
variables-only package, but it does mean "which version" is a live question you'd inherit.

### 4.4 Pico.css 2.1.1

**What it is.** Classless-first semantic CSS: write `<input>`, `<select>`, `<fieldset>` and get
good-looking, responsive, accessible controls with no classes. 130+ `--pico-*` variables for
customisation; `data-theme="light|dark"` plus a `prefers-color-scheme` block
([CSS variables](https://picocss.com/docs/css-variables)). Form coverage includes inputs,
textarea, select, checkbox, radio, **switch** and **range**
([Forms](https://picocss.com/docs/forms)).

**Real trade-off.** Pico is the best of the lot at exactly the thing this app does most (native
form controls) and the worst at two things this app also needs.

1. **Per-breakpoint layout.** Pico gives you a responsive `container` and typography scale, not
   a layout system. "Hero panels stack below 768 px, sit in a 2-up grid at 768, and a 4-up grid
   at 1200" is CSS you write regardless — so the framework's contribution shrinks to the form
   controls only.
2. **Hosting a bespoke widget.** Pico's rules are *global and element-targeted*. A hand-built
   willpower track full of `<button>`/`<div>` elements gets styled by Pico whether you want it
   or not, and un-styling it means fighting a stylesheet you can't tree-shake. Pico ships a
   `pico.conditional.css` build that scopes its rules under a class, which mitigates this — but
   at that point you have adopted a framework in order to opt out of it.

Add the release cadence: 2.1.1 is from **2025-03-15**, ~17 months old, though the repo was
pushed 2026-05-09. Not abandoned, but not moving.

### 4.5 Skeleton 5.0.1

**What it is.** Now an "adaptive design system powered by Tailwind CSS" spanning React, Svelte
and Astro, not a Svelte-only toolkit. Install is `@skeletonlabs/skeleton` (the Tailwind layer,
peer `tailwindcss: ^4.0.0`) plus `@skeletonlabs/skeleton-svelte` (the components, peer
`svelte: ^5.40.0`), Tailwind 4 via `@tailwindcss/vite`, and a theme activated by
`data-theme` on `<html>`
([Vite + Svelte install](https://www.skeleton.dev/docs/svelte/get-started/installation/vite-svelte)).
Themes are CSS custom property files — colours, `--spacing`, `--radius-container`, heading and
body font families — overriding Tailwind's `@theme`, with a generator at
[themes.skeleton.dev](https://themes.skeleton.dev/); custom themes can be used with no preset
imported ([Themes](https://www.skeleton.dev/docs/design/themes)).

**Real trade-off.** The component behaviour is not Skeleton's — it is
[Zag.js](https://zagjs.com/), imported as **31 separate `@zag-js/*` packages** pinned to
1.43.0. That is excellent engineering (framework-agnostic state machines, serious a11y) and it
is also the heaviest runtime among the candidates: `@zag-js/dom-query` alone is 61 kB of source
(14.8 kB gzipped) before any component. For an app whose PWA brief is *open instantly*, taking
a full design system to get an accordion and a switch is the wrong trade — especially since the
accordion here is a *layout* behaviour at one breakpoint, not a general-purpose disclosure
component.

Skeleton is a good answer to "I need thirty consistent components across three frameworks." It
is an oversized answer to "I need six controls and one custom widget in one Svelte app."

### 4.6 Bits UI 2.19.0 and Melt

**Bits UI.** Headless, "completely unstyled, with the exception of those required for core
functionality," no CSS reset, no design-system assumptions; you style via `class` props and
`data-*` attributes ([Introduction](https://bits-ui.com/docs/introduction)). Peer
`svelte: ^5.33.0`. I enumerated the published tarball: **44 component directories** —
`accordion`, `alert-dialog`, `aspect-ratio`, `avatar`, `button`, `calendar`, `checkbox`,
`collapsible`, `combobox`, `command`, `context-menu`, `date-field`, `date-picker`,
`date-range-field`, `date-range-picker`, `dialog`, `dropdown-menu`, `label`, `link-preview`,
`menu`, `menubar`, `meter`, `navigation-menu`, `pagination`, `pin-input`, `popover`, `progress`,
`radio-group`, `range-calendar`, `rating-group`, `scroll-area`, `select`, `separator`, `slider`,
`switch`, `tabs`, `time-field`, `time-range-field`, `toggle`, `toggle-group`, `toolbar`,
`tooltip`, `utilities`.

Note what is **not** there: no **number field**, and no **sortable/drag-reorder** primitive.
Both of this app's genuinely hard controls are outside its scope.

**Real trade-off.** Bits UI costs you nothing aesthetically and solves the two problems that
are actually expensive to get right by hand: a `select` that behaves correctly on touch and with
a keyboard, and focus/ARIA management for anything that pops over. It is also a *dependency with
a version treadmill* for value you may only draw on two or three times. The right posture is
à-la-carte, not adoption.

**Melt.** As established in §1, the ecosystem's centre of gravity has moved off it. The
next-gen `melt` package has ~18 builders (Accordion, Avatar, Collapsible, Combobox, FileUpload,
PinInput, Popover, Progress, RadioGroup, Select, Slider, SpatialMenu, Tabs, Toaster, Toggle,
Tooltip, Tree, Dialog — enumerated from the 0.44.0 tarball), no switch, no number field, no
sortable, 328 stars, and no release since 2026-01-04. **Do not adopt it.** If you want headless
in Svelte 5, Bits UI is the maintained choice.

### 4.7 Bespoke CSS on a token layer

**What it is.** A `tokens.css` of ~25–40 custom properties on `:root`, a light element reset,
and per-component `<style>` blocks. Svelte scopes component CSS automatically by hashing a class
onto affected elements, with a +0-1-0 specificity boost and `:where(.svelte-…)` for repeat
applications, so component styles win over global sheets without `!important`
([Scoped styles](https://svelte.dev/docs/svelte/scoped-styles)). Component-level theming has a
first-class syntax: `<Track --ink-color="…" />` desugars to a `display: contents` wrapper that
sets the properties inline ([Custom properties](https://svelte.dev/docs/svelte/custom-properties)).

**Real trade-off.** This is the strongest option for the willpower track and the weakest for
everything repetitive. What you lose is not "utility classes" — it is *enforcement*. Nothing
stops the fifth form section from inventing a sixth padding value or a fourth border colour.
On a solo project with no CI and no linting story, drift is the realistic failure mode, and it
compounds exactly where this app is densest (form layout). You also hand-write both palettes and
every media query. That is not much code, but it is code you maintain forever.

---

## 5. Recommendation

> **Tailwind CSS v4 as a token-and-layout layer, with no component library, plus Svelte scoped
> `<style>` for the bespoke widget, plus Bits UI à la carte for at most two or three controls,
> plus `svelte-dnd-action` for the hero reorder.**

Concretely:

```
tailwindcss@^4.3.3 + @tailwindcss/vite@^4.3.3     — tokens, breakpoints, dark variant, layout
bits-ui@^2.19.0                                   — select (and switch, if hand-rolling annoys)
svelte-dnd-action@^0.9.79                         — hero order
(no daisyui, no skeleton, no pico, no open-props, no melt)
```

with `app.css` roughly:

```css
@import "tailwindcss";
@custom-variant dark (&:where([data-theme=dark], [data-theme=dark] *));
@theme {
  --color-*: initial;              /* delete the stock palette entirely */
  --color-parchment: …; --color-ink: …; --color-ink-faded: …;
  --color-wax: …; --color-verdigris: …;
  --font-display: "Cinzel", Georgia, serif;
  --font-body: "EB Garamond", Georgia, serif;
  --breakpoint-*: initial; --breakpoint-md: 48rem; --breakpoint-lg: 72rem;
}
```

**Why.**

1. **The per-breakpoint requirement is the discriminator.** Of the seven criteria, six can be
   met adequately by three or four candidates. "Genuinely different layouts per breakpoint,
   hero panels becoming a stack/accordion" is where they separate. Tailwind's mobile-first
   variants plus `max-*` plus `min-[…]` plus `@container` are the cleanest expression of that
   in this list, and the only one where the narrow-screen and wide-screen rules sit adjacent in
   the markup instead of in a distant stylesheet.
2. **`@theme` *is* the token layer the ticket is asking for.** The choice is not
   "framework vs. bespoke tokens" — Tailwind v4 configured with `--color-*: initial` **is**
   bespoke tokens, expressed as real CSS custom properties that Svelte `<style>` blocks can
   `var()` freely. You get the token layer, and you get utility generation and a dark variant
   for free on top. Nothing here has to be dragged toward parchment; there is no default
   aesthetic to fight, because Preflight has an opinion about *resets*, not about *looks*.
3. **The i18n constraint eliminates the component libraries less than expected, but the size
   constraint doesn't.** I grepped `@skeletonlabs/skeleton-svelte@5.0.1` and `bits-ui@2.19.0`
   for literal English `aria-label`/`title`/`placeholder`/`alt` values and common UI words in
   default props: **zero hits in both**. Both are i18n-clean. So Skeleton is ruled out on
   weight (31 `@zag-js/*` packages against a PWA-opens-instantly brief) and on fit, not on
   strings.
4. **The bespoke widget is bespoke either way.** Nothing ships a willpower track. Svelte's
   scoped styles plus the `--prop` component syntax are already a first-class answer, and the
   less global CSS exists, the less the track has to defend itself. That argues *against*
   Pico (global element rules) and *against* DaisyUI (an idiom to override), and it is neutral
   toward Tailwind.
5. **Form-control quality is not purchasable here.** No candidate solves the number input. MDN
   is blunt about `<input type="number">`: its implicit role is `spinbutton`, "if spinbutton is
   not an important feature for your form control, consider *not* using `type="number"`",
   there is "a risk of users accidentally incrementing a number when they're trying to do
   something else", and it recommends `<input type="text" inputmode="numeric" pattern="\d*">`
   instead ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/number)).
   For board values, item counts and hours you will write a small `NumberField` component
   regardless of framework. Since that's true, "which framework has the nicest number input" is
   a non-criterion, and the criterion collapses to "which framework gets out of the way."

**What this costs you honestly:** a native build dependency (`@tailwindcss/oxide` resolves one
of 12 platform binaries), utility-dense markup in the form-heavy screens, and one more thing
that can break on a major version bump in a project with no CI to catch it.

---

## 6. Runner-up, and what would flip the choice

**Runner-up: bespoke CSS on a hand-written token layer** (§4.7), *not* Open Props — the token
values are 25 lines you'd tune by eye anyway.

It is genuinely close. Svelte 5 already gives you the two things Tailwind exists to provide in
React (scoped styles, component-level theming), the app has a single visual idiom rather than a
component zoo, and the parchment theme is yours in every scenario. The gap is discipline and
per-breakpoint ergonomics, not capability.

**What would flip it to bespoke:**

- If you decide the willpower track, the battle log and the hero panels are each visually
  bespoke enough that most CSS ends up in `<style>` blocks anyway — at which point Tailwind is
  paying rent on a small fraction of the app.
- If the native `@tailwindcss/oxide` binary becomes an actual friction point (offline installs,
  an unusual target, or a pnpm/platform mismatch on the deploy box).
- If the number of distinct breakpoint-dependent layouts turns out to be two, not five. Two
  `@media` blocks is not a framework-shaped problem.

**What would flip it to DaisyUI (on the same Tailwind base):** if, when the parchment theme is
actually drawn, it turns out to be a *colour and typography* treatment over conventional
controls rather than a bespoke visual language. DaisyUI is a cheap add and a cheap removal — it
is a Tailwind plugin with zero runtime dependencies — so this decision can be deferred past the
Tailwind one. That is a real argument for choosing Tailwind now even if you're unsure.

**What would flip it to Pico:** if the brief were "get a usable German/English form app in front
of players this week and worry about parchment later." Pico's form output is the best here by a
clear margin, and this is the only scenario where its all-or-nothing global CSS is a feature.

**Nothing would flip it to Skeleton or Melt** on the stated constraints — Skeleton is too heavy
for the brief, Melt is too stalled.

---

## 7. Typeface proposal

### 7.1 What is actually on Google Fonts

Read from [`fonts.google.com/metadata/fonts`](https://fonts.google.com/metadata/fonts)
(1 946 families total) on 2026-08-28. Byte sizes are the **`latin` subset woff2 files**,
downloaded from `fonts.gstatic.com` via the `css2` API with a modern Chrome UA.

| Family | Axes / weights | Subsets | `latin` woff2 |
|---|---|---|---:|
| **Cinzel** | variable `wght 400–900` | latin, latin-ext | 25 904 B (full range) / **15 204 B** (single weight 600) |
| Cinzel Decorative | static 400, 700, 900 | latin, latin-ext | not measured |
| **EB Garamond** | variable `wght 400–800`, upright + italic | latin, latin-ext, greek, cyrillic, vietnamese | **44 336 B** (`wght@400..700`) / **23 820 B** (single weight 400) / +25 388 B (italic 400) |
| **IM Fell English** | static 400, 400i | **latin only** | **59 880 B** |
| IM Fell English SC | static 400 | latin only | 56 956 B |
| IM Fell DW Pica / Double Pica / French Canon / Great Primer | static 400, 400i | latin only | not measured |
| **Uncial Antiqua** | static 400 | latin, latin-ext | **19 896 B** |
| MedievalSharp | static 400 | latin, latin-ext | 38 788 B |
| Grenze Gotisch | variable `wght 100–900` | latin, latin-ext, vietnamese | 42 328 B |
| Marcellus | static 400 | latin, latin-ext | 14 552 B |
| Cormorant Garamond | variable `wght 300–700` | latin, latin-ext, cyrillic, vietnamese | 37 640 B |
| Alegreya | variable `wght 400–900` | latin, latin-ext, greek, cyrillic, vietnamese | 43 476 B |

"IM Fell" is **not** a single family: Google Fonts hosts six separate IM Fell families. There is
no variable version and no weight above 400 for any of them.

All families checked report `isOpenSource: true` in the metadata.

### 7.2 Two measured facts worth acting on

**(a) German is covered by the `latin` subset.** The `unicode-range` Google declares for the
`latin` slice of every family above is
`U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329,
U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD`. `U+0000–00FF`
contains Ä Ö Ü ä ö ü ß, and `U+2000–206F` contains the German quotation marks „ “ ‚ ‘. **You do
not need `latin-ext` for German**, which is what makes IM Fell (latin-only) usable at all.

**(b) Requesting two discrete weights of a variable family downloads the variable file twice.**
Measured against the `css2` API:

| Request | `latin` files served | Total |
|---|---|---:|
| `EB+Garamond:wght@400` | one static instance | 23 820 B |
| `EB+Garamond:wght@400..700` | **one** variable file | 44 336 B |
| `EB+Garamond:wght@400;600` | **two** variable files, 44 336 B each | **88 672 B** |
| `Cinzel:wght@600` | one static instance | 15 204 B |
| `Cinzel:wght@400;700` | two files, 25 904 B each | 51 808 B |

Use the `..` range syntax or a single weight. Never a semicolon list.

### 7.3 The proposal

| Role | Face | Request | `latin` woff2 |
|---|---|---|---:|
| Display — headings, hero names, the track's numerals | **Cinzel**, one weight | `Cinzel:wght@600` | 15 204 B |
| Body / UI / forms / battle log | **EB Garamond**, one weight | `EB+Garamond:wght@400` | 23 820 B |
| **Total** | | | **39 024 B (38.1 kB), 2 files** |

If a second body weight proves necessary for form labels or emphasis, switch body to
`EB+Garamond:wght@400..700` — a single variable file, **44 336 B**, total **59 540 B (58.1 kB)**.
That is the ceiling I'd accept.

**Reasoning, and where I'm overriding the ticket's shortlist.**

- **Cinzel** is the right display face: it is a Trajan-derived Roman capital, which reads
  "carved inscription" rather than "fantasy novel", and it is *variable*, so the display weight
  is one small file. At 15.2 kB for a headings-only role it is the cheapest strong choice here.
- **EB Garamond** as the body face is doing the real work. It is a genuine old-style face with
  proper German diacritics and a full weight axis, and — crucially for an app that is *mostly
  forms* — it is readable at 14–16 px in a dense table. IM Fell is not.
- **IM Fell English is the trap in the shortlist.** It costs **59 880 B for one weight** — more
  than Cinzel and EB Garamond *combined* — has no bold, has no latin-ext, and its deliberately
  ink-bled 17th-century texture is actively hostile at UI sizes. If you want its flavour, spend
  it on *one* element (a page title, the battle-log header) and accept the 60 kB, or skip it.
  My recommendation: skip it.
- **Uncial-adjacent faces: don't.** The only true Uncial on Google Fonts is **Uncial Antiqua**
  (19 896 B, one weight). It is Irish-manuscript, not Middle-European; it has no lowercase
  distinction to speak of at UI sizes; and it collides with the Tolkien-adjacent register the
  brief is aiming at more than it supports it. **MedievalSharp** (38 788 B) and **Grenze
  Gotisch** (42 328 B) are the same problem with more bytes. Marcellus (14 552 B) is a viable
  cheaper substitute for Cinzel if a second opinion is wanted, but not an addition.
- **Ship a fallback stack anyway**: `--font-body: "EB Garamond", Georgia, "Times New Roman",
  serif`. The PWA's first paint should not wait on a font.

**Self-host, do not link `fonts.googleapis.com`.** For an installable PWA that must open
instantly and work offline, a third-party font request is a hard dependency on the network at
first paint and a cache the service worker doesn't control. Both families are open-source per
the Google Fonts metadata; download the woff2 files, put them in the bundle, and declare
`@font-face` with `font-display: swap` locally. Subsetting further with `fonttools`/`pyftsubset`
to the characters actually used would shrink both files substantially — but I could not measure
by how much (§11).

---

## 8. Texture: measured, and the verdict

**Measured, `gzip -9`, on 2026-08-28:**

| Approach | raw | gzip |
|---|---:|---:|
| Inline SVG `feTurbulence` noise as a `data:` URI — daisyUI's own `--fx-noise`, verbatim from [`daisyui@5.7.22/daisyui.css`](https://unpkg.com/daisyui@5.7.22/daisyui.css) | **327 B** | 237 B |
| A three-layer CSS parchment stack (2 × `radial-gradient` + 1 × `repeating-linear-gradient`) | **255 B** | 168 B |
| 128×128 8-bit greyscale PNG of random grain (generated locally, zlib level 9) | 9 695–12 264 B | — |
| 256×256 same | 38 197–48 702 B | — |
| 512×512 same | **150 556–194 159 B** | — |

The PNG figures are mine: I synthesised greyscale noise tiles and DEFLATE-compressed them at
level 9. They are a **worst case** — real photographic parchment is smoother and compresses
better, and WebP/AVIF would beat PNG — but they demonstrate the governing fact: *noise is
incompressible*, so a paper-grain raster tile's cost scales with its area, and a tile small
enough to be cheap (128²) is small enough to visibly repeat.

For reference, daisyUI's noise is exactly this, in 327 bytes:

```
data:image/svg+xml,<svg xmlns='…' viewBox='0 0 200 200'><filter id='a'>
<feTurbulence type='fractalNoise' baseFrequency='1.34' numOctaves='4' stitchTiles='stitch'/>
</filter><rect width='200' height='200' filter='url(#a)' opacity='0.2'/></svg>
```

**Verdict: yes, texture is worth it — as CSS and SVG, never as a raster image.**

1. **Base parchment tone: gradients.** Two or three large soft `radial-gradient`s at ~0.06–0.10
   alpha on the page background. ~250 bytes. This does 80 % of the perceived work: a flat
   `#f0e6d2` reads as "beige web page", the same colour with two subtle warm blooms reads as
   "a sheet of something".
2. **Grain: one `feTurbulence` data URI, on the page background only.** 327 bytes, one
   declaration, `stitchTiles='stitch'` so it tiles seamlessly, `opacity` around 0.15–0.2.
3. **Edges/ink: `box-shadow` insets and a slightly irregular `border-color`,** not images.
4. **Do not put a filter or grain layer on scrolling or animating elements.** The grain belongs
   on a fixed backdrop. A per-panel grain layer multiplies paint area across the hero panels and
   the battle log — the two things that resize and scroll most.
5. **Budget: ~600 bytes total for the entire texture layer**, versus 38.1 kB of fonts. The
   texture is free; the fonts are the whole typographic budget. Spend accordingly.

---

## 9. The two controls no candidate supplies

**The willpower/strength track.** Hand-built in every scenario. Svelte's model fits it well:
scope its CSS in the component, and expose its knobs as CSS custom properties so the 7/14
breakpoint markers are themeable from outside
([custom properties](https://svelte.dev/docs/svelte/custom-properties)). Bits UI's `slider`
would give you keyboard/ARIA behaviour if the track is *interactive* rather than a display, and
its `meter` primitive if it is a display — both are ~7 kB and ~small of source respectively — but
the visual encoding of the 7/14 breakpoints is yours regardless. Keyboard operation of these
widgets is already an open item on the map; that is where the Bits-UI-vs-hand-rolled question
should actually be settled.

**Drag-reorderable hero list.** Nothing in Bits UI, Melt, Skeleton, DaisyUI or Pico offers a
sortable list. The maintained Svelte option is
[`svelte-dnd-action@0.9.79`](https://github.com/isaacHagoel/svelte-dnd-action) (pushed
2026-08-21, 2 123 stars, peer `svelte: >=3.23.0 || ^5.0.0-next.0`, 30.2 kB gzipped source). Its
README documents Svelte 5 event syntax (`onconsider`/`onfinalize` preferred, `on:` still works),
built-in touch support, and a `delayTouchStart` option specifically because "quick swipes on
touch devices sometimes start a drag instead of scrolling" — directly relevant to a mobile-first
PWA. It does **not** mention runes. The lighter alternative is
[`@thisux/sveltednd@0.7.0`](https://www.npmjs.com/package/@thisux/sveltednd) (peer
`svelte: ^5.0.0`, 20.8 kB gzipped source), which is Svelte-5-only by design but far less
established. This choice is independent of the styling decision and could be its own ticket.

---

## 10. Recommendation summary

| | |
|---|---|
| **Choose** | Tailwind CSS v4 (`4.3.3`) via `@tailwindcss/vite`, configured with `@theme { --*: initial; … }` as a bespoke parchment token layer. No component CSS library. |
| **Add à la carte** | `bits-ui@2.19.0` for `select` (and `switch` if hand-rolling grates); `svelte-dnd-action@0.9.79` for hero order. |
| **Write by hand** | Every form control's skin, the `NumberField`, and the willpower/strength track, in Svelte scoped `<style>` reading Tailwind's `@theme` variables via `var()`. |
| **Fonts** | Self-hosted `Cinzel:wght@600` (15.2 kB) + `EB Garamond:wght@400` (23.8 kB) = **38.1 kB**, `latin` subset only, `font-display: swap`, serif fallbacks. |
| **Texture** | ~600 B of CSS gradients + one `feTurbulence` data URI on the page backdrop. No raster tiles. |
| **Reject** | Skeleton (31 `@zag-js` packages vs. an instant-open PWA), Melt (stalled, `melt` last released 2026-01-04), Pico (global rules fight the bespoke widget; weak per-breakpoint story), Open Props (500 tokens to use ~25). |
| **Defer** | DaisyUI — it is a zero-dependency Tailwind plugin, so it can be added or dropped after the visual language is drawn, without revisiting this decision. |

---

## 11. What I could **not** verify from a primary source

Listed rather than filled in.

1. **The emitted CSS size for this app** under Tailwind, with or without DaisyUI. No Node,
   npm or pnpm is available in this environment, so no build could be run. All Tailwind and
   DaisyUI figures in §2.1 are *compiler inputs*. The real answer is a one-hour experiment once
   a page of real markup exists, and it is the single number most likely to change the DaisyUI
   call.
2. **Post-bundle JavaScript weight** for Bits UI, Skeleton or `svelte-dnd-action`. §2.2 measures
   uncompiled tarball sources; the Svelte compiler, Rollup tree-shaking and minification will all
   move those numbers, plausibly by a large factor. Treat them as *ordering*, not *magnitude*.
3. **Brotli sizes.** No brotli module was available; all compression figures are gzip -9. Static
   nginx will most likely serve brotli, so real transfer sizes will be ~15–20 % below the gzip
   figures quoted. That percentage is my expectation, not a measurement.
4. **Whether IM Fell English and Uncial Antiqua actually contain ß and the umlauts.** Google
   *declares* `U+0000–00FF` in their `unicode-range`, which is strong evidence, but I could not
   decompress the woff2 and read the `cmap` (no `fonttools`). Verify visually before committing
   to any face for German text.
5. **How much `pyftsubset` would save** on Cinzel and EB Garamond. No font tooling available.
6. **Real-world parchment raster sizes** in WebP/AVIF. No image encoder available; the PNG
   figures in §8 are synthetic worst-case noise I generated, not a photograph of parchment.
7. **Actual paint/scroll cost of an `feTurbulence` backdrop on a mid-range phone.** The
   architectural reasoning in §8 (rasterise once on a fixed backdrop, never on scrolling
   elements) is sound but untested here. It should be checked on a real device alongside the
   already-open performance-budget item on the map.
8. **DaisyUI's `--noise` token semantics** — I read the `--fx-noise` data URI directly out of
   `daisyui.css` and the `--noise` variable out of `themes.css`, but did not find documentation
   spelling out how the two connect.
9. **Skeleton's exact per-component runtime cost.** The `@zag-js/*` figures in §2.2 are
   individual packages; how much of `@zag-js/dom-query` and `@zag-js/core` is shared and how
   much survives tree-shaking is unmeasured.
10. **Pico's `pico.conditional.css` scoping behaviour in practice** — the file exists (86 985 B
    minified) and the docs describe class-scoping, but I did not test whether it fully contains
    Pico's element rules.

---

## 12. Open questions for the decision session

1. **Is the parchment treatment a skin or a language?** If headings, panels and the track are
   each visually bespoke, the bespoke-CSS runner-up gets much stronger and DaisyUI dies. If it's
   a warm palette plus Cinzel over conventional controls, DaisyUI becomes cheap and useful.
   *This is the question that decides the runner-up.*
2. **How many genuinely distinct breakpoint layouts are there?** The map says hero panels stack
   or accordion on narrow screens. If that plus a two-column split at wide is the whole story,
   Tailwind's strongest argument weakens considerably.
3. **Is the willpower track interactive or a readout?** It changes whether Bits UI's `slider`
   (keyboard + ARIA for free) or `meter` is worth pulling in, and it feeds the map's open
   accessibility item.
4. **Dark mode: parchment-at-night, or ink-on-vellum inverted?** A parchment theme has no
   obvious dark counterpart — "dark parchment" is aged leather, not a dark UI. Deciding what
   dark mode *means* here should precede deciding the token names, because it determines whether
   you need one palette with inverted lightness or two hand-authored palettes.
5. **Does `latin` really suffice, or will German terminology (§map "terminology sourcing") pull
   in anything outside `U+0000–00FF`?** If a canonical German term needs a character outside it,
   IM Fell (latin-only) becomes unusable and EB Garamond gains a second file.
6. **Is a native build binary acceptable?** `@tailwindcss/oxide` resolves a platform-specific
   Rust binary. On a no-CI project with a static nginx target this is almost certainly fine, but
   it is a deliberate acceptance, not a non-issue.
7. **Should the drag-reorder library be its own ticket?** `svelte-dnd-action` vs
   `@thisux/sveltednd` vs the native HTML drag-and-drop API is orthogonal to styling and has its
   own touch/accessibility trade-offs.
8. **Is `input type="number"` acceptable anywhere,** or does MDN's spinbutton warning mean every
   numeric field in the app goes through one hand-built `NumberField`? This determines a
   surprising amount of the form-styling workload.
