# Toolchain, repo structure, i18n and PWA setup

Type: grilling
Status: resolved
Blocked by: 09
Assignee: claude

## Question

How is the project physically laid out, and what does the PWA shell look like?

Settled: Vite + Svelte 5 + TypeScript + pnpm; sourcemaps in production; Vitest, local only, no CI; German and English with German the default and no hard-coded user-facing strings from the first commit; static nginx hosting with its configuration out of scope.

Open:

- **SvelteKit or plain Vite + Svelte?** SvelteKit brings routing, adapter-static and a well-trodden PWA path, at the cost of a framework this app may not need — there is arguably one page. Weigh it honestly.
- **Directory structure and module boundaries** — where the engine lives such that it is testable in isolation with no DOM, where the worker entry point sits, and how the UI depends on the engine's types without depending on its internals.
- **Base path.** nginx will serve this from somewhere; a subpath affects asset URLs and service-worker scope. Decide the assumption and make it a single configuration point.
- **i18n mechanism** — a library (Paraglide, typesafe-i18n, svelte-i18n) or a hand-rolled catalogue. Weigh bundle cost, type safety on message keys, plural and interpolation needs, and whether both languages ship together or lazily.
- **Service worker and update strategy** — precache everything (the app is small and fully offline-capable), and how the user learns a new version is available without losing an in-progress fight.
- **The manifest** — name, icons, display mode, orientation, theme colour, and whether the icons wait on the styling decision.
- **Lint and format** — what, and how strict.
- **Test layout** — where engine fixtures live, and how the seeded golden-fight tests are stored.

---

**Now unblocked.** [*Styling approach*](09-styling-approach.md) settled the styling stack: Tailwind v4 through the `@tailwindcss/vite` plugin with a zeroed `@theme`, `bits-ui` à la carte, self-hosted `Cinzel` + `EB Garamond` (38.1 kB, latin subset). That fixes three things this ticket has to place: where the Vite plugin and the theme stylesheet live, how the self-hosted font files are served and preloaded, and that `@tailwindcss/oxide` brings a platform-specific Rust binary into the install.

## Answer

**No framework, one composition root, and a dependency matrix that is enforced by the test runner as well as the linter.**

### 1. Plain Vite + Svelte 5 + TypeScript — no SvelteKit

SvelteKit's value is routing and the server boundary, and this app has neither: one `index.html`, no router, no route-driven state, everything client-side out of IndexedDB and a worker. Its costs are real here — a prerender step for a single document, `$app/environment` guards around every browser-only call (IndexedDB, the worker, the `Math.random()` seed draw), a Vitest setup that must understand SvelteKit's aliases before the engine — plain TypeScript with no DOM — can be tested at all, and a second config surface for `base`. The four things that actually shape this build (`@tailwindcss/vite`, a module worker, `vite-plugin-pwa`, Paraglide) are Vite-level and behave identically under either choice. The four cards of [*UI layout*](10-ui-layout-prototype.md) are component state, never URLs.

### 2. Directory structure

```
index.html
vite.config.ts
src/
  main.ts            App.svelte
  config.ts          ← all tunables + the four version numbers (per Persistence)
  engine/            rng dice expectations battle policy domain validate
                     index.ts  ← the entire public surface
                     __fixtures__/
  stats/             the Aggregate type, Wilson, Welford, the n<30 rule, histogram bins
  protocol.ts        message types + STREAM_INTERVAL_MS + CANCEL_CHECK_FIGHTS, no logic
  worker/            sim.worker.ts (entry)   client.ts (main-thread wrapper)
  storage/           IndexedDB, the single-writer queue
  state/             Svelte 5 runes — the composition root
  ui/                components
  i18n/              Paraglide output + messages + help/*.{de,en}.md
  styles/app.css     @import "tailwindcss"; @theme { --*: initial } …; @font-face
public/fonts/        the two woff2 files, stable names
```

The worker is instantiated the Vite-native way — `new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' })` — which behaves identically in dev and in the build.

### 3. The dependency matrix

Strictly one-way; a module may import only what its row lists.

| Module | May import |
|---|---|
| `config` | *nothing* — the leaf |
| `engine/*` | `config` |
| `stats` | `config`, `engine` (types) |
| `protocol` | `config`, `engine` (types), `stats` (types) |
| `worker/sim.worker` | `config`, `protocol`, `engine`, `stats` — the only file that may `postMessage` |
| `worker/client` | `config`, `protocol` — it ships messages, it does not simulate |
| `storage` | `config`, `engine` (types), `protocol` (types) |
| `i18n` | *nothing* |
| `state` | `config`, `protocol`, `engine`, `stats`, `worker/client`, `storage`, `i18n` |
| `ui/*` | `config`, `i18n`, `state`, `stats`, `engine` **via `index.ts` only** |

Two enforcements, deliberately redundant: each row is an ESLint `no-restricted-imports` zone, and `src/engine/**` runs as its own Vitest project under `environment: 'node'`, so a stray DOM or Svelte import fails a *test*, not merely a lint. `engine/` additionally bans `svelte` outright.

`ui → engine` is permitted because [*The auto-policy*](04-auto-policy.md)'s projected-battle-value advisory forces `expectations` onto the main thread; restricting it to `engine/index.ts` keeps `battle` and `policy` internals unreachable.

**`aggregate` is corrected out of the worker.** [*Engine architecture*](03-engine-architecture.md) listed the seam as "`aggregate` (worker-side)"; that was wrong. Nothing in Wilson bounds, Welford or outcome counting involves a worker, and three settled decisions need it on the main thread: [*Statistics*](06-statistics-and-reporting.md) stores aggregates in modes B and C, [*Persistence*](08-persistence.md) reads them back with a `staleness` marker, and rendering a stored aggregate's intervals from its counts happens with no run in flight. It becomes the top-level seam **`stats`**, owning the `Aggregate` type that `protocol` ships. This also relocates [*Adaptive simulation count*](18-adaptive-simulation-count.md)'s stopping condition: the worker *consults* `stats` for interval width rather than owning the accumulator's mathematics.

### 4. Base path

**One build-time variable, defaulting to root.** `BASE_PATH` (default `/`) feeds Vite's `base`; everything else — the manifest's `start_url` and `scope`, the service-worker registration, the font preloads — derives from `import.meta.env.BASE_URL`. No leading-slash URL may be written anywhere else in the codebase. A subpath deployment is `BASE_PATH=/andor/ pnpm build`, with no code change.

### 5. i18n

**Paraglide JS 2** via its Vite plugin. Compile-time messages, tree-shaken, typed keys — and the typed keys are the enforcement mechanism for "no hard-coded user-facing strings from the first commit", which a hand-rolled catalogue would not give us. Both locales ship together; lazy-loading two languages to save tens of kB in an offline-first PWA is a bad trade. Locale strategy `localStorage` → `preferredLanguage` → `baseLocale: 'de'`, with no locale in the URL. The switch lives in the Settings card.

**Long-form prose is not in the catalogue.** [*UI layout*](10-ui-layout-prototype.md)'s ~30 `?` help explanations run several paragraphs each and are the bulk of this app's words; as `help_shield_p2`-shaped keys in one-line JSON they are miserable to write and worse to translate. They live instead as per-topic, per-locale Markdown — `src/i18n/help/shield.de.md` — loaded with `import.meta.glob('./help/*.md', { query: '?raw', eager: true })` and rendered by a ~30-line paragraph/bold/list renderer: no Markdown dependency, and no XSS surface because every byte is ours. A build-time check that every topic has both locales replaces the type safety given up. Labels and short strings stay in Paraglide. Per-locale Svelte components were rejected — they put rules copy behind a compiler.

### 6. Service worker and update strategy

**`vite-plugin-pwa`, `generateSW` mode, precaching everything.** The app makes no network request at all after load, so there is no runtime-caching strategy to design: `globPatterns` covers JS, CSS, HTML, the two woff2 files and the icons, with `navigateFallback: index.html`. **`registerType: 'prompt'`** — an auto-update that reloads the page mid-round is unacceptable at a table.

**How an update surfaces** (user ruling): a **slowly pulsing icon button** — a lamp — appears in the header next to the history button. Tapping it opens a modal asking whether to switch to the new version, with two buttons, *Yes* and *Later*; dismissing by tapping the background is identical to *Later*. Either way of declining closes the modal and leaves the lamp pulsing. Reloading is safe by construction (the live state is persisted every step), but an unapplied round sheet is not yet persisted, so the reload stays the user's gesture.

**Update checks**: at startup and whenever the tab returns to the foreground, throttled to at most one check every 15 minutes. No timer polling — the app is backgrounded constantly at a table, and a check firing mid-fight buys nothing.

### 7. Manifest and icons

`name: "Kaemmelots Andor Kampfsimulator"` — the qualifier is deliberate distance from the official Andor branding — `short_name: "Andor-Sim"` (user ruling, accepting the proximity for the sake of a home-screen label that says what it is). `display: 'standalone'`, `orientation: 'any'` (the ≥1000 px layout is real and tablets are landscape), `lang: 'de'`, `theme_color` the parchment surface token with `background_color` matching so the splash never flashes white.

Icons: **one SVG source**, script-generated to 192/512 PNG plus a 512 `maskable` and an `apple-touch-icon`. A placeholder mark (a `Cinzel` "A" on parchment) ships from the first commit; replacing it is a file swap and needs no decision.

### 8. Fonts

**`public/fonts/` with stable filenames.** Two immutable woff2 files preloaded from `index.html` via `%BASE_URL%` beat a build-time HTML transform that would be needed to name content-hashed files; the service worker's precache manifest revisions them anyway, so the missing hash costs nothing. `@font-face` in `styles/app.css`, `font-display: swap`, explicit `unicode-range` for the latin subset.

### 9. Version stamping

**`APP_VERSION` is the `package.json` version**, injected as a `define` (`__APP_VERSION__`) at build time, with **`<version>+dev` in development** so entries written while developing are recognisably not releases. A git short SHA was considered and rejected as unnecessary in practice (user ruling) — which softens [*Persistence*](08-persistence.md)'s "derived from the build, never declared" to "declared in exactly one place, injected everywhere". It remains independent of `schemaVersion`.

### 10. Lint, format, tests

**ESLint 9 flat config** + `typescript-eslint` at the *recommended* tier (not type-checked — it doubles lint time to catch what `strict` largely already does) + `eslint-plugin-svelte`, carrying the matrix zones of §3. **Prettier** with `prettier-plugin-svelte` and `prettier-plugin-tailwindcss`. TypeScript `strict` plus **`noUncheckedIndexedAccess`** — the engine indexes dice arrays and hero-board rows constantly, and that flag is where those bugs surface.

`pnpm check` = `svelte-check && eslint . && prettier --check . && vitest run`; `pnpm format` writes.

**Test layout**: colocated `*.test.ts` beside each module — a seam and its tests move together. **Golden fights are committed JSON fixtures, never Vitest snapshots**: a golden fight is evidence about the rules, and a file that silently rewrites itself under `-u` has exactly the wrong property for that. `src/engine/__fixtures__/`, each `{ description, state, seed, expectedLog, expectedOutcome }`, produced by `pnpm fixtures:record` and then *read and approved* by a human in the diff. Test values from the `vibe-coded` Python simulator enter only as individually justified fixtures.

**Depth** (settled: "engine tested hard, UI barely"): `engine/*` unit tests plus the golden fixtures; `stats` and `validate` unit-tested as pure functions; **`storage` genuinely tested against `fake-indexeddb`** — the schema upgrade path, the lenient reader dropping unknown fields, the higher-major read-only path, and the autosave-ring pruning inside the write transaction, because those four are where a bug destroys a saved fight without ever throwing. `worker/sim.worker`'s messaging is not tested (its interesting logic is in `stats`); `ui` gets nothing beyond `svelte-check`.

### 11. Toolchain pinning

`packageManager: "pnpm@<x.y.z>"` (Corepack reads it) and `engines.node: ">=22"`. **`onlyBuiltDependencies: ["@tailwindcss/oxide", "esbuild"]` is committed**, because pnpm 10 blocks install scripts by default and without it the first `pnpm install` on a fresh clone produces a Tailwind that does not work. No `.nvmrc` — one machine, no CI, no version manager assumed.

### Consequences for other tickets

- [*Engine architecture*](03-engine-architecture.md)'s seam list is amended: `aggregate` (worker-side) → **`stats`** (top-level, both threads).
- [*Adaptive simulation count*](18-adaptive-simulation-count.md) reads interval width from `stats`; the worker no longer owns that mathematics.
- [*Persistence*](08-persistence.md)'s `APP_VERSION` derivation is softened to the `package.json` version.
- The update lamp, its modal and the locale switch are new Settings/header surfaces for [*Assemble the implementation spec*](14-assemble-spec.md) to carry.
