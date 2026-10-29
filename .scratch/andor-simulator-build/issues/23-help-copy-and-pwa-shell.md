# 23: Help copy and the PWA shell

Status: resolved
Blocked by: 14

**What to build:** the app becomes installable, works offline, explains itself to someone who has
never played Andor, and asks — never insists — before switching to a new version.

Spec: §15.2, §15.3, §15.4, §13.6, §9.9.

- [ ] **~30 `?` buttons opening a modal explanation**, covering the inventory of §13.6: every item, the
      willpower bands, hours, overtime, retreat, the modifiers, allies, player count, difficulty, the
      dice table, the four thresholds, confidence intervals, knock-out chance, willpower-left's
      condition, aborted fights, the seed, the advisories, the histogram, the round and next-hero
      setters, the auto-run precision, and **each of the policy assumptions of §7.10**.
- [ ] Written **for someone who does not know Andor**. The prototype's `HELP` catalogue is a first draft
      of shippable copy.
- [ ] Help copy lives as **per-topic, per-locale Markdown** — `src/i18n/help/shield.de.md` — loaded with
      `import.meta.glob('./help/*.md', { query: '?raw', eager: true })` and rendered by a **~30-line
      paragraph/bold/list renderer**: no Markdown dependency, no XSS surface. **Not in the Paraglide
      catalogue**; labels and short strings stay there.
- [ ] **A build-time check that every topic has both locales**, replacing the type safety given up.
- [ ] **The help copy is ours** — written from the mechanics, never transcribed from the rulebook. A
      rules check against `GAME_RULES.md` is part of the work, because a modal that misstates a rule is
      worse than no modal. Terminology is checked by someone with the German edition.
- [ ] **`vite-plugin-pwa`, `generateSW`, precaching everything**: JS, CSS, HTML, the two woff2 files and
      the icons, with `navigateFallback: index.html`. **Sourcemaps ship but are not precached.**
- [ ] **`registerType: 'prompt'`** — an auto-update that reloads mid-round is unacceptable at a table.
- [ ] An update surfaces as a **slowly pulsing lamp** beside the history button; tapping it opens a
      modal with *Yes* and *Later*; **dismissing by tapping the background is identical to *Later***, and
      either way **the lamp keeps pulsing**. The reload stays the user's gesture, and the update path
      **flushes the live state before the database closes** (§14.8).
- [ ] **Update checks at startup and on returning to the foreground, throttled to one per 15 minutes.**
      No timer polling.
- [ ] Manifest: `name: "Kaemmelots Andor Kampfsimulator"` — the qualifier is deliberate distance from
      official branding — `short_name: "Andor-Sim"`, `display: 'standalone'`, `orientation: 'any'`,
      `lang: 'de'`, `theme_color` the parchment surface token with `background_color` matching so the
      splash never flashes white. `start_url` and `scope` derive from `import.meta.env.BASE_URL`.
- [ ] Icons from **one SVG source**, script-generated to 192/512 PNG plus a 512 `maskable` and an
      `apple-touch-icon`. A placeholder mark (a `Cinzel` "A" on parchment) ships.

## Outstanding

- German terminology (and the "written from mechanics, not transcribed" check) still needs someone with the German edition. The copy was rules-checked against `GAME_RULES.md` by its author only.
