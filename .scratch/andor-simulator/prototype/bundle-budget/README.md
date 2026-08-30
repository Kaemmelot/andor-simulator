# Bundle budget spike — throwaway

For [`17-performance-budget.md`](../../issues/17-performance-budget.md), second half. **Not the app.**

## The question

[`09`](../../issues/09-styling-approach.md) could run no build, so its figures were compiler inputs
and uncompiled sources: they establish **ordering, not magnitude**. One real build against real
markup settles the *emitted* CSS, the post-bundle JS and the self-hosted fonts.

```bash
bash .scratch/andor-simulator/prototype/bundle-budget/build.sh
```

Paste the whole output back. It prints per-file raw / gzip / brotli, per-kind totals, the shipped
total (what the service worker precaches) and the first-paint payload.

## What is real here

Everything the *weight* depends on:

- **plain Vite + Svelte 5**, no SvelteKit ([`12`](../../issues/12-toolchain-and-pwa.md));
- **Tailwind v4** through `@tailwindcss/vite`, theme **zeroed** with `@theme { --*: initial }` and
  re-declared as parchment tokens ([`09`](../../issues/09-styling-approach.md)) — the emitted CSS is
  measured against the real token set, not Tailwind's default palette;
- **`svelte-dnd-action`** for the roster — after this spike, the only runtime dependency.
  `bits-ui` was measured at **23.1 kB gzip** for one `select` (larger than the Svelte runtime, and
  32 % of the shipped JS) and dropped for a skinned native `<select>`, amending
  [`09`](../../issues/09-styling-approach.md). `git show` the first revision of
  `src/components/SelectField.svelte` for the version that used it;
- **Cinzel 600 + EB Garamond 400, latin only**, self-hosted through `@fontsource`;
- **`vite-plugin-pwa`, precache everything, `registerType: 'prompt'`**, surfaced as the pulsing
  lamp;
- **sourcemaps in production**, so their weight is visible and separable;
- a **module worker** importing the engine, so the engine's bytes land where they will really land;
- **~80 message keys × 2 locales** in Paraglide's shape, both locales shipped together;
- help copy as **per-topic per-locale Markdown, lazily imported**, so it becomes its own chunks and
  is precached but never parsed at start-up;
- the hand-written **`NumberField`**, **track widget**, **die train**, **round sheet**, roster,
  hero / creature / group / settings panels, rail, histogram, history and help modal — that is the
  class surface Tailwind actually scans.

## What is a floor rather than a number

- **the engine** is the perf-budget spike's `engine.js`, which is smaller than the real one will be
  — treat its bytes as a floor;
- **~80 message keys against a likely ~250** — scale the catalogue's bytes by key count;
- **3 help topics × 2 locales against ~30** — the printed per-topic size multiplies out, and they
  are lazy chunks either way, so they move the precache total and not the first paint;
- validation, persistence and the real statistics module are absent.

State is fake throughout; nothing here is a design proposal. The [UI layout
prototype](../ui-layout/) is the design, and it was already ruled on.
