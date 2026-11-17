// Every emoji the UI shows, in one place (spec §13.4's "items are emoji + name, never emoji
// alone", and the same chip vocabulary on the two selector rows).
//
// They live in code and never in the message catalogue on purpose: `messages/latin-subset.test.ts`
// asserts no message carries a code point past U+00FF, because the app ships exactly one latin
// woff2 per family (spec §13.8) — and every emoji here is far past it. They are also identical in
// both locales, so a catalogue entry would be two copies of one glyph. Emoji render from the
// system font either way; none of them is load-bearing (the name beside it always is).

import type { HeroKind } from '../engine';

export const HERO_EMOJI: Record<HeroKind, string> = {
  warrior: '⚔️',
  archer: '🏹',
  dwarf: '⛏️',
  wizard: '✨',
};

/** Row 2 of the selector rows (spec §13.1) — Creature · Group · Settings. */
export const PANEL_EMOJI = {
  creature: '🐗',
  group: '🛡️',
  settings: '⚙️',
} as const;

/** The five item kinds of the hero panel (spec §13.4). */
export const ITEM_EMOJI = {
  helm: '⛑️',
  runeStones: '🔮',
  brew: '🧪',
  shield: '🛡️',
  herb: '🌿',
} as const;

/** The history entry's two actions (rename, delete), beside the entry. */
export const HISTORY_EMOJI = { rename: '✏️', delete: '🗑️', column: '🕘' } as const;

/** The per-item lock (spec §4.4) — 🔒 bound against the auto-policy, 🔓 free. */
export const LOCK_EMOJI = { locked: '🔒', unlocked: '🔓' } as const;

/** A depletable's remaining uses as `●●` / `●○` / `○○` (spec §13.4's `●○` legend). Decorative:
 *  every caller also carries the same count in the control's accessible name. */
export function usePips(used: number, max: number): string {
  return '●'.repeat(Math.max(0, used)) + '○'.repeat(Math.max(0, max - used));
}
