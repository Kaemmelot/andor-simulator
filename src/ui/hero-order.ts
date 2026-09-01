// Pure logic behind the roster's drag reorder (spec §13.3, ticket 14): `HeroState.kind` is
// identity, so reordering is just re-sorting `heroes` to match a list of kinds the drag produced.

import type { HeroKind, HeroState } from '../engine';

/** `heroes` re-sorted to match `order`'s sequence of kinds. Any kind in `heroes` but missing from
 *  `order` keeps its relative position at the end — defensive against a drag event that dropped an
 *  id, never expected to trigger in practice since every hero is always present. */
export function reorderHeroesByKind(
  heroes: readonly HeroState[],
  order: readonly HeroKind[],
): HeroState[] {
  const byKind = new Map(heroes.map((hero) => [hero.kind, hero]));
  const ordered = order.map((kind) => byKind.get(kind)).filter((hero) => hero !== undefined);
  const seen = new Set(order);
  const rest = heroes.filter((hero) => !seen.has(hero.kind));
  return [...ordered, ...rest];
}
