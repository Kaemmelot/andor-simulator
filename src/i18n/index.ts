/**
 * The message layer's public surface (spec §15.1). Everything a caller needs — the typed message
 * functions, the runtime locale switch, and the mode-name lookup — comes through here rather than
 * from the generated `./paraglide/*` output directly.
 */
import { mode_autopilot, mode_odds, mode_play } from './paraglide/messages.js';
import {
  baseLocale,
  getLocale,
  isLocale,
  locales,
  setLocale as setParaglideLocale,
} from './paraglide/runtime.js';

export type { Locale } from './paraglide/runtime.js';
export { baseLocale, getLocale, isLocale, locales };
export * as m from './paraglide/messages.js';

/**
 * Runtime locale switch (spec §15.1): `localStorage` → `preferredLanguage` → `baseLocale`, wired
 * as the vite plugin's `strategy`. No page reload — the app is a single-page composition root and
 * every message call re-reads the active locale on its own. The Settings-card UI for this arrives
 * with ticket 14.
 */
export function setLocale(locale: (typeof locales)[number]): void {
  setParaglideLocale(locale, { reload: false });
}

/** The three modes, named by their persisted value — never shown to the user directly. */
export type Mode = 'odds' | 'autopilot' | 'play';

const modeMessage: Record<Mode, () => string> = {
  odds: mode_odds,
  autopilot: mode_autopilot,
  play: mode_play,
};

/** *Chancen* / *Autopilot* / *Spielen* — the only place `odds`/`autopilot`/`play` may be read. */
export function modeLabel(mode: Mode): string {
  return modeMessage[mode]();
}
