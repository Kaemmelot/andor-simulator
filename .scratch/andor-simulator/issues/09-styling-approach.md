# Styling approach: CSS framework or bespoke theme

Type: research
Status: resolved
Blocked by: —

## Question

What do we style this with, given Svelte 5, a mobile-first responsive brief, and a medieval / *Lord of the Rings* flavour?

Evaluate the realistic candidates against explicit criteria and recommend one. Candidates to cover at minimum: Tailwind, DaisyUI (as a Tailwind theme layer), Open Props (tokens only), Pico.css, Skeleton (Svelte-native), Bits UI / Melt UI (headless, Svelte-native), and bespoke CSS on a token layer.

Criteria:

- **Svelte 5 compatibility** — first-class, or bolted on.
- **Mobile-first responsiveness**, given that the layout genuinely differs per breakpoint (hero panels become a stack or accordion on narrow screens).
- **Form-control quality** — this app is mostly forms: number inputs, toggles, selects, drag-reorderable lists.
- **Bundle size**, since the PWA should install and open instantly.
- **How far the theming hooks bend toward parchment and ink** — no maintained framework is medieval-themed, so the theme is ours either way; what matters is how much fighting it takes.
- **Dark mode** support (optional but wanted).
- **Custom widgets** — nothing ships a willpower track; how well does each host a hand-built one.

Also cover the type face and texture layer: candidate Google Fonts (Cinzel, EB Garamond, IM Fell, Uncial-adjacent faces) and whether textures are worth their weight on mobile.

Deliver a written comparison and a clear recommendation with its reasoning. **The recommendation is then decided with the user** — this ticket resolves only when a choice is made, not when the research is filed.

Output: a Markdown findings file in the repo, linked from the answer.

## Answer

**Tailwind CSS v4 via `@tailwindcss/vite`, configured with `@theme { --*: initial; … }` as a bespoke parchment token layer. No component CSS library.** Decided with the user 2026-08-28.

Full comparison, measurements and sourcing: [`research/styling-approach.md`](../research/styling-approach.md).

### What this commits us to

| | |
|---|---|
| **Framework** | Tailwind v4 (`4.3.3`) via `@tailwindcss/vite`. The theme is **zeroed** (`--*: initial`) and re-declared as parchment tokens, so no default aesthetic ships. |
| **Component libraries** | None wholesale. `bits-ui` **à la carte** for `select` (and `switch` if hand-rolling grates); `svelte-dnd-action` for hero reorder — both pulled per-component, never as a design system. |
| **Written by hand** | Every form control's skin, the `NumberField`, and the willpower/strength track, in Svelte scoped `<style>` reading the `@theme` variables via `var()`. |
| **Fonts** | Self-hosted `Cinzel:wght@600` (15.2 kB) + `EB Garamond:wght@400` (23.8 kB) = **38.1 kB**, `latin` subset only, `font-display: swap`, serif fallbacks. Never request discrete weights with `;` — that downloads the variable file twice; use `..` or a single weight. |
| **Texture** | ~600 B of CSS gradients plus one `feTurbulence` data URI on a **fixed** backdrop. No raster tiles: noise is incompressible, and a 512² PNG costs 147–190 kB. |
| **Accepted cost** | `@tailwindcss/oxide` resolves a platform-specific Rust build binary. Deliberately accepted — no CI, static nginx target. |

### Rejected, with the reason

- **DaisyUI** — killed, not deferred. The user ruled that parchment is a **visual language**, not a skin: panels, headings and the track are each visually bespoke, so a component-theme layer would be dragged out of the way everywhere it applied.
- **Bespoke CSS on a hand-written token layer** — the genuine runner-up, and close. Lost on breakpoint ergonomics and enforced discipline, not capability. Note that a zeroed Tailwind theme *is* a bespoke token layer, expressed as real custom properties; the choice was never "framework vs. tokens".
- **Skeleton 5** — 31 separate `@zag-js/*` packages against an instant-open PWA brief. Ruled out on weight, **not** on i18n: neither Skeleton nor Bits UI carries baked-in English strings (both tarballs were grepped).
- **Melt UI** — stalled, in both halves. Legacy `@melt-ui/svelte` last released 2025-03-28; the Svelte 5 rewrite is a *different* package (`melt`) last released 2026-01-04.
- **Pico.css** — global element rules fight a bespoke widget; weak per-breakpoint story.
- **Open Props** — 500 tokens to use about 25.

### What the research settled as a non-issue

**Form-control quality is not a discriminator.** Nothing in the field ships a usable number input — MDN itself advises against `type="number"` — and Bits UI has neither a number field nor a sortable. Both of this app's hard controls are outside every candidate's scope, so every control is hand-skinned whichever way the choice went. The criterion collapsed to "which framework gets out of the way".

### Carried forward, not resolved here

- **Emitted CSS size was never measured.** No Node existed in the research environment, so all Tailwind figures are compiler *inputs* and all JS figures are uncompiled tarball sources — treat them as ordering, not magnitude. A one-hour build experiment once real markup exists is the honest number; it belongs with the map's performance-budget item.
- **Residual open questions routed to [`10`](10-ui-layout-prototype.md)**: how many genuinely distinct breakpoint layouts there are; whether the willpower track is interactive or a readout; what dark mode *means* under a parchment theme; whether `input type="number"` is acceptable anywhere; and which drag-reorder mechanism to use.
- **Verify ß and the umlauts render** in the chosen faces before committing — Google *declares* `U+0000–00FF`, which covers them, but the `cmap` was not read.
