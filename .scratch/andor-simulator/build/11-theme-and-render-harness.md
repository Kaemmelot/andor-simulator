# 11: The parchment theme and the render harness

**What to build:** the app's visual language, and the machinery that proves it is legible. A page
renders in parchment or aged leather, at any of four text sizes, with the two self-hosted fonts; and
a script screenshots it headlessly in both palettes while measuring the contrast of every text node.

Spec: §13.8, §13.9, §13.10's contrast rule.

**Blocked by:** 02.

**Status:** ready-for-agent

- [ ] Tailwind v4 via `@tailwindcss/vite`, **theme zeroed** (`@theme { --*: initial }`) and re-declared
      as parchment tokens, so no default aesthetic ships. **No component CSS library** — every control
      skin is hand-written Svelte scoped `<style>` reading the tokens via `var()`.
- [ ] Dark mode is one hand-authored "aged leather" palette of ~16 tokens swapped on `data-theme` —
      **not inverted parchment**: ground `#221a13`, ink `#f6ecd6`, wax red lightened to `#e07253`,
      noise overlay flipped to `screen` at lower opacity.
- [ ] Text size is a user setting: 16 / 18 / 21 / 24 px.
- [ ] Fonts self-hosted in `public/fonts/` with **stable filenames**, preloaded from `index.html` via
      `%BASE_URL%`: `Cinzel:wght@600` + `EB Garamond:wght@400`, latin subset only, `font-display: swap`,
      explicit `unicode-range`, serif fallbacks. **Never request discrete weights with `;`.** Verify ß
      and the umlauts render before committing.
- [ ] Texture is ~600 B of CSS gradients plus one `feTurbulence` data URI on a **fixed** backdrop.
      **Never a raster tile.**
- [ ] A render harness script (the working example is `prototype/ui-layout/render.sh`): node syntax
      check, headless Chromium screenshots into `shots/`, console-error grep. **Any session that
      touches UI asks the user to run it rather than handing over unrendered markup** — Claude Code runs
      here as a strictly-confined snap and cannot execute the host's node or chromium.
- [ ] The harness runs the **contrast pass** over both palettes: body text ≥ **4.5:1**, large text and
      UI boundaries ≥ **3:1**, measured against the real backdrop **including the noise overlay**. The
      `feTurbulence` opacity is capped by the measurement, not by taste.
- [ ] **The token yields, never the language** — ink darkens and ground lightens until the numbers
      clear. No third "high contrast" palette.
