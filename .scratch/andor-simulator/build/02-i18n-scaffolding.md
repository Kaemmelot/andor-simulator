# 02: i18n scaffolding

**What to build:** the message layer, in place before any user-facing string is written, so that "no
hard-coded user-facing strings" is enforced by the type system from the first UI commit rather than
retrofitted. A developer adding a label has exactly one place to put it and gets a typed key back;
switching locale at runtime changes what renders.

Spec: §15.1.

**Blocked by:** 01.

**Status:** ready-for-agent

- [ ] Paraglide JS 2 via its Vite plugin, compiled messages, typed keys, tree-shaken.
- [ ] Both locales ship together in the bundle; nothing about locale is lazy-loaded.
- [ ] Locale strategy: `localStorage` → `preferredLanguage` → `baseLocale: 'de'`. **No locale in the
      URL.**
- [ ] A runtime locale switch exists as an API (its Settings UI arrives with the config cards).
- [ ] The three mode names are i18n keys off the persisted values — *Chancen* / *Autopilot* /
      *Spielen* — so `odds`/`autopilot`/`play` never reach the screen.
- [ ] German terms follow the printed game's canonical vocabulary (*Willenskraft*, *Stärke*,
      *Hexenbräu*, the hero names). Terms are checked against the latin subset `U+0000–00FF`; a term
      needing a character outside it is reported, because it would force a second font file (§13.8).
- [ ] Help copy is explicitly **not** in this catalogue (see ticket 23).
