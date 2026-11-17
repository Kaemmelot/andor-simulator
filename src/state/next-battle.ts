import type { HeroState } from '../engine';

/**
 * The heroes of the **next battle** (CONTEXT.md): each hero as the last one ended — strength,
 * willpower (a knocked-out hero is already back at 3), hours, overtime and items with what is left
 * of them — taking part exactly as he did at the start, with the temporary modifiers cleared.
 * Order and line-up come from `start`, the fight's starting values.
 */
export function nextBattleHeroes(
  start: readonly HeroState[],
  end: readonly HeroState[],
): HeroState[] {
  return start.map((first) => {
    const last = end.find((h) => h.kind === first.kind) ?? first;
    return { ...last, participating: first.participating, wpModifier: 0, strModifier: 0 };
  });
}
