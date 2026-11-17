/**
 * The message layer's public surface (spec §15.1). Everything a caller needs — the typed message
 * functions, the runtime locale switch, and the mode-name lookup — comes through here rather than
 * from the generated `./paraglide/*` output directly.
 */
import {
  hero_archer,
  hero_dwarf,
  hero_warrior,
  hero_wizard,
  mode_autopilot,
  mode_odds,
  mode_play,
  rail_outcome_aborted,
  rail_outcome_creature_defeated,
  rail_outcome_heroes_defeated,
  rail_outcome_withdrawal,
  run_stop_budget,
  run_stop_cap,
  run_stop_ceiling,
  run_stop_precision,
  run_stop_user_stopped,
} from './paraglide/messages.js';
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

// Not `HeroKind` — `engine` already owns that name, and `i18n` imports nothing (spec §2.3), so
// this is a structurally-identical alias rather than a second definition callers could conflate.
type HeroKindLike = 'warrior' | 'archer' | 'dwarf' | 'wizard';

const heroMessage: Record<HeroKindLike, () => string> = {
  warrior: hero_warrior,
  archer: hero_archer,
  dwarf: hero_dwarf,
  wizard: hero_wizard,
};

/** The only place a hero kind may be read as a display name. */
export function heroLabel(kind: HeroKindLike): string {
  return heroMessage[kind]();
}

/** §12.4's five stop-reason labels, plus the fight count that is "the explanation, not the
 *  evidence" for every one of them. */
export type StopReason = 'cap' | 'precision' | 'budget' | 'ceiling' | 'user-stopped';

const stopReasonMessage: Record<StopReason, (params: { fights: number }) => string> = {
  cap: run_stop_cap,
  precision: run_stop_precision,
  budget: run_stop_budget,
  ceiling: run_stop_ceiling,
  'user-stopped': run_stop_user_stopped,
};

export function stopReasonLabel(reason: StopReason, fights: number): string {
  return stopReasonMessage[reason]({ fights });
}

type BattleOutcomeLike = 'creature-defeated' | 'heroes-defeated' | 'withdrawal' | 'aborted';

const outcomeMessage: Record<BattleOutcomeLike, () => string> = {
  'creature-defeated': rail_outcome_creature_defeated,
  'heroes-defeated': rail_outcome_heroes_defeated,
  withdrawal: rail_outcome_withdrawal,
  aborted: rail_outcome_aborted,
};

/** How a battle ended, as a display name. */
export function outcomeLabel(outcome: BattleOutcomeLike): string {
  return outcomeMessage[outcome]();
}

export { HELP_TOPICS, helpBlocks } from './help';
export type { HelpBlock, HelpTopic, InlineRun } from './help';
