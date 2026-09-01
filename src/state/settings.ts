// Preferences that outlive a battle (spec §14.9): everything in the `settings` store, with the
// defaults ticket 10 needs before ticket 14's Settings card exists to let a user change them.
// Deliberately not `state`'s only defaults module — `bootstrap.ts` covers the battle itself — but
// this one is pure and leniently typed for the same reason `engine/battle.ts`'s reader is: a
// value written by an older or newer build must never throw, only fall back (spec §5.9).

import {
  DEFAULT_AUTO_RUN_DELAY_MS,
  DEFAULT_FIGHT_COUNT,
  DEFAULT_LOCALE,
  DEFAULT_SHOW_PROJECTED_BATTLE_VALUE,
  DEFAULT_SHOW_WIZARD_FLIP_HINT,
  DEFAULT_TARGET_HALF_WIDTH,
  DEFAULT_TEXT_SIZE_PX,
  DEFAULT_THEME,
  DEFAULT_TIME_BUDGET_MS,
} from '../config';
import type { SettingKey } from '../storage';

export type Theme = 'light' | 'dark' | 'system';

export interface Settings {
  locale: string;
  theme: Theme;
  textSizePx: number;
  manualFightCount: number;
  autoRunPrecision: number;
  /** `null` = auto-run off (spec §12.1, §12.5) — the user's escape hatch; every recalculation,
   *  including `play`'s live win chance, becomes manual. */
  autoRunDelayMs: number | null;
  /** Seconds' worth of milliseconds; `0` = no limit (spec §12.2). */
  timeBudgetMs: number;
  advancedDisclosureOpen: boolean;
  /** The two `play` advisories (spec §10.9) — opt-in, off by default. */
  showWizardFlipHint: boolean;
  showProjectedBattleValue: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  locale: DEFAULT_LOCALE,
  theme: DEFAULT_THEME,
  textSizePx: DEFAULT_TEXT_SIZE_PX,
  manualFightCount: DEFAULT_FIGHT_COUNT,
  autoRunPrecision: DEFAULT_TARGET_HALF_WIDTH,
  autoRunDelayMs: DEFAULT_AUTO_RUN_DELAY_MS,
  timeBudgetMs: DEFAULT_TIME_BUDGET_MS,
  advancedDisclosureOpen: false,
  showWizardFlipHint: DEFAULT_SHOW_WIZARD_FLIP_HINT,
  showProjectedBattleValue: DEFAULT_SHOW_PROJECTED_BATTLE_VALUE,
};

const THEMES: readonly Theme[] = ['light', 'dark', 'system'];

/** Overlays whatever `storage.settings.getAll()` returned onto the defaults (spec §14.9) — a
 *  missing or wrong-shaped key falls back rather than propagating a bad value into the app. */
export function hydrateSettings(raw: Partial<Record<SettingKey, unknown>>): Settings {
  const num = (key: SettingKey, fallback: number): number => {
    const value = raw[key];
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  };
  const bool = (key: SettingKey, fallback: boolean): boolean => {
    const value = raw[key];
    return typeof value === 'boolean' ? value : fallback;
  };

  const rawDelay = raw.autoRunDelayMs;
  const autoRunDelayMs =
    rawDelay === null
      ? null
      : typeof rawDelay === 'number' && Number.isFinite(rawDelay)
        ? rawDelay
        : DEFAULT_SETTINGS.autoRunDelayMs;

  const rawTheme = raw.theme;
  const theme: Theme =
    typeof rawTheme === 'string' && (THEMES as readonly string[]).includes(rawTheme)
      ? (rawTheme as Theme)
      : DEFAULT_SETTINGS.theme;

  const rawLocale = raw.locale;

  return {
    locale: typeof rawLocale === 'string' ? rawLocale : DEFAULT_SETTINGS.locale,
    theme,
    textSizePx: num('textSizePx', DEFAULT_SETTINGS.textSizePx),
    manualFightCount: num('manualFightCount', DEFAULT_SETTINGS.manualFightCount),
    autoRunPrecision: num('autoRunPrecision', DEFAULT_SETTINGS.autoRunPrecision),
    autoRunDelayMs,
    timeBudgetMs: num('timeBudgetMs', DEFAULT_SETTINGS.timeBudgetMs),
    advancedDisclosureOpen: bool('advancedDisclosureOpen', DEFAULT_SETTINGS.advancedDisclosureOpen),
    showWizardFlipHint: bool('showWizardFlipHint', DEFAULT_SETTINGS.showWizardFlipHint),
    showProjectedBattleValue: bool(
      'showProjectedBattleValue',
      DEFAULT_SETTINGS.showProjectedBattleValue,
    ),
  };
}
