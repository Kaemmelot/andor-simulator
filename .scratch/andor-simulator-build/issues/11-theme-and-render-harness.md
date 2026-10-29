# 11: The parchment theme and the render harness

Status: resolved
Blocked by: 02

**What to build:** the app's visual language, and the machinery that proves it is legible. A page
renders in parchment or aged leather, at any of four text sizes, with the two self-hosted fonts; and
a script screenshots it headlessly in both palettes while measuring the contrast of every text node.

Spec: §13.8, §13.9, §13.10's contrast rule.

- [x] Tailwind v4 via `@tailwindcss/vite`, **theme zeroed** (`@theme { --*: initial }`) and re-declared
      as parchment tokens, so no default aesthetic ships. **No component CSS library** — every control
      skin is hand-written Svelte scoped `<style>` reading the tokens via `var()`.
- [x] Dark mode is one hand-authored "aged leather" palette of ~16 tokens swapped on `data-theme` —
      **not inverted parchment**: ground `#221a13`, ink `#f6ecd6`, wax red lightened to `#e07253`,
      noise overlay flipped to `screen` at lower opacity.
- [x] Text size is a user setting: 16 / 18 / 21 / 24 px. (Wired up on the ticket's own demo page,
      `src/App.svelte`; real Settings-store wiring is ticket 13's job, not this one's.)
- [x] Fonts self-hosted in `public/fonts/` with **stable filenames**, preloaded from `index.html` via
      `%BASE_URL%`: `Cinzel:wght@600` + `EB Garamond:wght@400`, latin subset only, `font-display: swap`,
      explicit `unicode-range`, serif fallbacks. **Never request discrete weights with `;`.** ß and the
      umlauts verified in the screenshots.
- [x] Texture is ~600 B of CSS gradients plus one `feTurbulence` data URI on a **fixed** backdrop.
      **Never a raster tile.**
- [x] A render harness script: node syntax check, headless Chromium screenshots into `shots/`,
      console-error grep. **Any session that touches UI asks the user to run it rather than handing
      over unrendered markup** — Claude Code runs here as a strictly-confined snap and cannot execute
      the host's node or chromium. Lives at `scripts/render.sh`, run via `pnpm render`.
- [x] The harness runs the **contrast pass** over both palettes: body text ≥ **4.5:1**, large text and
      UI boundaries ≥ **3:1**, measured against the real backdrop **including the noise overlay**. The
      `feTurbulence` opacity is capped by the measurement, not by taste. **All 10 combos report
      `contrast pass clean` (10 text nodes each), with no load failures.**
- [x] **The token yields, never the language** — ink darkens and ground lightens until the numbers
      clear. No third "high contrast" palette. One real instance was needed and applied: see below.

---

## What the harness is, and the one real token fix it forced

`scripts/render.sh` + `scripts/contrast.mjs` + `scripts/contrast-harness.html` build the app,
screenshot it in both palettes at 16/18/21/24 px and two widths (390, 1440), and score every text
node's foreground against the real screenshot pixels — texture overlay included, which is the whole
point of measuring pixels rather than tokens.

**The token fix.** Pressed/active buttons originally used `color: var(--color-white)`. White-on-wax
is 8.25:1 in parchment (fine) but only 3.13:1 against leather's lightened wax `#e07253` — an AA
failure. Now `color: var(--color-parchment)`: 6.74:1 light, 5.47:1 dark. This is a genuine "token
yields" fix and the reason the pass exists; keep it.

## The two harness bugs that were fixed (both were "a guess standing in for a condition")

The previous session left the contrast pass reporting FAILs at 390px and a hard error on
`parchment-16`. These looked like one bug and were two, with unrelated causes.

**1. The app was laid out against a viewport the screenshot did not have.** The harness sized its
iframe `width: 100%`, making the app's layout a function of the outer Chromium window — the one
asynchronous, unobservable thing in the pipeline. Chromium's `--window-size` lands on the JS-visible
viewport *late*: at `load`, and even after `fonts.ready`, `window.innerWidth` still reported 500
against a requested 390, while the compositor painting `--screenshot` already had the real size. So
the rects described a single unwrapped flex row while the screenshot showed the correctly wrapped
two-row layout, and sample points landed beside buttons instead of on them.

The previous session tried to *wait out* the resize (polling `innerWidth === expectW`). That chases
the symptom. **Fix: pin the iframe to exact CSS pixels** passed as `w`/`h` query params. A nested
browsing context is sized by its element box, not the OS window, so the layout is deterministic
regardless of what the window settles at; the iframe sits at the origin, so rects map 1:1 onto
screenshot pixels either way. The poll is gone — there is nothing left to wait for.

**2. `parchment-16` was a dead socket, not a harness bug at all.** `render.sh` did `sleep 1` after
starting `python3 -m http.server`. That was a guess, and it was wrong: python took longer to bind,
and because a refused navigation returns *instantly*, the first seven chromium invocations tore
through the dead port in ~2 s. The evidence was in the logs the whole time — `ERR_CONNECTION_REFUSED`
in `parchment-16.contrast.log`, and `parchment-16.png`, `parchment-16.contrast.png` and
`parchment-18.png` all exactly 22669 bytes: the same error page. **Fix: poll the socket until it
accepts**, hard-failing if it never does.

**The deeper defect, now closed.** Chromium exits 0 on a failed navigation and writes a perfectly
valid PNG of its own error page. The run therefore reported `parchment-18: contrast pass clean`
while `parchment-18.png` was an error page. Neither the exit code nor the file's existence proves a
screenshot shows the app. Two guards now make that impossible:

- `screenshot()` counts the server's access-log lines either side of each invocation; no new request
  means the page was never fetched, and the run fails loudly.
- `contrast.mjs` refuses to *score* a run it cannot trust: the harness reports the width and height
  it actually laid out at, and any disagreement with what `render.sh` asked for is a hard `exit 2`
  with an explanation, never a contrast verdict.

That principle — **a measurement that cannot be trusted must not produce a verdict** — is what both
original bugs violated, and it is why they cost a session each to find.

**One more measurement fix:** background sampling was one 4×4 patch 3 px inside the box's top-left.
That lands in a button's padding but on a tight `<legend>`'s first glyph stroke. It is now the
*modal* colour over the whole box (bucketed 8-per-channel, averaged within the winner) — glyphs are
a minority of any text box's area, so the most common colour is the paint behind them. The whole PNG
is decoded once via ImageMagick to raw RGB, because per-sample `convert` calls would cost minutes.

## Two things settled along the way (both verified, both in this diff)

**A pre-existing flaky test, fixed.** `pnpm check` was failing on ticket 09's
`src/storage/db.test.ts > "onversionchange flushes, then closes, then notifies"` with
`expected [] to deeply equal [ 'flush-start' ]`. `src/storage/` was untouched by this ticket, so
this was pre-existing — and flaky in the same shape as both harness bugs above: a fixed delay
standing in for a condition.

```ts
await new Promise((resolve) => setTimeout(resolve, 0)); // ← guesses that one macrotask is enough
expect(order).toEqual(['flush-start']);                 //   for fake-indexeddb to fire versionchange
```

It now resolves a promise from inside `flushBeforeClose` and awaits that, so the assertion waits on
the flush actually starting. §14.8's ordering assertion is unchanged — the point is still that the
connection stays open *for* the flush — but it is pinned to the event rather than to scheduling. A
`versionchange` that never fires now fails as a timeout instead of as a diff blaming the ordering.
Verified: 5 consecutive runs of that file green, then `pnpm check` green.

**The `@font-face` base-path question, answered.** `src/styles/app.css` uses `url('/fonts/…')`, a
leading-slash URL, which §2.5 forbids "anywhere else in the codebase". It is the sanctioned
exception: CSS has no `import.meta.env.BASE_URL`, and Vite rewrites `publicDir` URLs with the
configured `base` at build time. **Checked rather than argued** — `BASE_PATH=/andor/ pnpm build`
emits `url(/andor/fonts/cinzel-600-latin.woff2)`, so §2.5's real requirement (subpath deployment,
no code change) holds. The reasoning and the re-check command are in a comment above the
`@font-face` rules.

## Remaining steps

1. Run `/code-review` on the diff.
2. Commit to `master` as one commit describing the whole ticket (theme + harness), not the debugging
   journey. Do not include a `Claude-Session:` trailer in the commit message (repo convention).
   Note the diff also carries the unrelated `db.test.ts` de-flake described above — mention it in
   the commit body rather than letting it look like part of the theme work.

## Files touched

`src/styles/app.css` (new), `public/fonts/*` (new), `index.html` (font preloads), `src/App.svelte`
(new demo page), `eslint.config.js` (node globals for `scripts/**/*.mjs`), `.gitignore`
(`scripts/shots/`), `package.json` (`render` script), `scripts/render.sh` (new),
`scripts/contrast.mjs` (new), `scripts/contrast-harness.html` (new), and — unrelated to the theme —
`src/storage/db.test.ts` (de-flaked; ticket 09's test, see above).

## Comments

Status before migration: complete and verified. `pnpm render` is clean across all 10 combos, `pnpm check` is
green, and the base-path question is settled with evidence. Only `/code-review` and the commit
remain — see "Remaining steps".
