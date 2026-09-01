// Pure logic behind the hero panel's herb-token assignment (spec §13.4, ticket 14): "there are
// exactly three medicinal herb tokens in the game" (GAME_RULES.md §7), one +3 and two +4, and any
// of them is assignable from any hero's panel regardless of who currently holds it.
//
// `HeroState.items.herbs` carries no token identity of its own, only `{ bonus, locked }` per hero
// — so "the +3 token" and "the first +4 token" are positional conventions defined here: the first
// `bonus === 3` token found walking the heroes in order is `herb3`, and so on. That is enough to
// give the three canonical tokens a stable identity across renders without changing the state
// shape, and it is exactly what `validate`'s `too-many-herb-tokens` warning is for when a hand-
// edited state holds more than three.

import type { HeroKind, HeroState } from '../engine';

export type HerbSlotId = 'herb3' | 'herb4a' | 'herb4b';

export const HERB_SLOTS: readonly { id: HerbSlotId; bonus: 3 | 4 }[] = [
  { id: 'herb3', bonus: 3 },
  { id: 'herb4a', bonus: 4 },
  { id: 'herb4b', bonus: 4 },
];

export interface HerbSlotState {
  id: HerbSlotId;
  bonus: 3 | 4;
  /** `null` if this token has never been assigned to anyone yet. */
  holder: HeroKind | null;
  locked: boolean;
}

function slotOrdinal(slot: HerbSlotId): { bonus: 3 | 4; ordinal: number } {
  const bonus = HERB_SLOTS.find((s) => s.id === slot)!.bonus;
  const ordinal = HERB_SLOTS.filter((s) => s.bonus === bonus).findIndex((s) => s.id === slot);
  return { bonus, ordinal };
}

/** The physical `(heroIndex, herbIndex)` a slot currently occupies, or `null` if it does not exist
 *  in any hero's `items.herbs` yet. */
function locateSlot(
  heroes: readonly HeroState[],
  slot: HerbSlotId,
): { heroIndex: number; herbIndex: number } | null {
  const { bonus, ordinal } = slotOrdinal(slot);
  let seen = 0;
  for (let heroIndex = 0; heroIndex < heroes.length; heroIndex++) {
    const herbs = heroes[heroIndex]!.items.herbs;
    for (let herbIndex = 0; herbIndex < herbs.length; herbIndex++) {
      if (herbs[herbIndex]!.bonus !== bonus) continue;
      if (seen === ordinal) return { heroIndex, herbIndex };
      seen += 1;
    }
  }
  return null;
}

/** Every canonical slot's current holder and lock state, for rendering. */
export function herbSlotStates(heroes: readonly HeroState[]): HerbSlotState[] {
  return HERB_SLOTS.map(({ id, bonus }) => {
    const at = locateSlot(heroes, id);
    if (at === null) return { id, bonus, holder: null, locked: false };
    const hero = heroes[at.heroIndex]!;
    return { id, bonus, holder: hero.kind, locked: hero.items.herbs[at.herbIndex]!.locked };
  });
}

/** Gives `slot` to `target`, taking it away from wherever it sat before (a no-op if it was already
 *  there). Creates the token fresh, unlocked, if it had never been assigned. */
export function assignHerbSlot(
  heroes: readonly HeroState[],
  slot: HerbSlotId,
  target: HeroKind,
): HeroState[] {
  const { bonus } = slotOrdinal(slot);
  const at = locateSlot(heroes, slot);
  const locked = at === null ? false : heroes[at.heroIndex]!.items.herbs[at.herbIndex]!.locked;

  return heroes.map((hero, index) => {
    const isSource = at !== null && index === at.heroIndex;
    const isTarget = hero.kind === target;
    if (isSource && isTarget) return hero;

    if (isSource) {
      const herbs = hero.items.herbs.filter((_, i) => i !== at!.herbIndex);
      return { ...hero, items: { ...hero.items, herbs } };
    }
    if (isTarget) {
      return { ...hero, items: { ...hero.items, herbs: [...hero.items.herbs, { bonus, locked }] } };
    }
    return hero;
  });
}

/** Toggles `slot`'s lock; a no-op if the token has not been assigned to anyone yet. */
export function setHerbSlotLocked(
  heroes: readonly HeroState[],
  slot: HerbSlotId,
  locked: boolean,
): HeroState[] {
  const at = locateSlot(heroes, slot);
  if (at === null) return heroes.slice();

  return heroes.map((hero, index) => {
    if (index !== at.heroIndex) return hero;
    const herbs = hero.items.herbs.map((token, i) =>
      i === at.herbIndex ? { ...token, locked } : token,
    );
    return { ...hero, items: { ...hero.items, herbs } };
  });
}

/** Puts `slot` down: the token leaves whoever held it and belongs to nobody again. The inverse of
 *  `assignHerbSlot`, and the reason an item chip can be pressed *off* as well as on — a herb given
 *  to the wrong hero was otherwise only ever movable to a different one (spec §13.4). */
export function releaseHerbSlot(heroes: readonly HeroState[], slot: HerbSlotId): HeroState[] {
  const at = locateSlot(heroes, slot);
  if (at === null) return heroes.slice();

  return heroes.map((hero, index) => {
    if (index !== at.heroIndex) return hero;
    const herbs = hero.items.herbs.filter((_, i) => i !== at.herbIndex);
    return { ...hero, items: { ...hero.items, herbs } };
  });
}
