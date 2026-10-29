// Validation of a battle setup before a fight can run — see spec §6.
//
// A **separate module**, pure, UI-facing, imported by neither `battle` nor the worker: nothing in
// here can refuse a state the engine would happily play, and nothing in the engine waits on it.
// **Plain `number` everywhere, no branded types** — branding fights two settled rules at once
// (every field is editable mid-battle, and the lenient reader must never fail to load).
//
// It runs on **every** state change rather than on submit, which is what puts a warning beside a
// field as you type (§13.10 hangs `aria-invalid` and `aria-describedby` off exactly these issues).
// So it stays a cheap linear walk with no allocation beyond the issues it returns.
//
// **Errors block the Run button. Warnings block nothing** — not running, not loading a history
// entry. An **inert item is legal** and earns a warning of its own, never a refusal: carrying an
// item that does nothing for its bearer is a rules fact, because items pass between heroes outside
// a fight and someone has to carry them. A **second Prince Thorald** needs no check at all — the
// ally is a boolean, so the token that does not exist stays structurally unrepresentable (§4.5).

import { type BattleState, type CreatureState, type HeroState } from './battle';
import { DRAGON_CARDS, HERO_BOARDS, type HeroKind } from './domain';
import { willpowerBand } from './dice';

export type IssueSeverity = 'error' | 'warning';

/**
 * A **structured target, not a stringly-typed path**: a path is unchecked against the state shape
 * and has to be parsed back apart by the renderer that wants to focus the field.
 */
export type IssueTarget =
  | { kind: 'hero'; hero: HeroKind; field: string }
  | { kind: 'creature'; field: string }
  | { kind: 'group'; field: string };

/**
 * `code` + `params` go through the i18n catalogue: **no issue ever carries a message**, which is
 * what "no hard-coded user-facing strings" means here.
 */
export interface Issue {
  severity: IssueSeverity;
  code: IssueCode;
  params: Record<string, unknown>;
  target: IssueTarget;
}

/** Exactly the errors and warnings §6 enumerates, as the catalogue keys that render them. */
export type IssueCode =
  // Errors
  | 'no-participating-hero'
  | 'creature-already-defeated'
  | 'creature-willpower-has-no-dice-row'
  | 'unknown-dragon-card'
  // Warnings
  | 'hero-strength-out-of-range'
  | 'hero-willpower-out-of-range'
  | 'creature-strength-not-on-display'
  | 'duplicate-dragon-card'
  | 'too-many-herb-tokens'
  | 'item-has-no-effect-for-this-hero';

// The printed tracks (GAME_RULES.md §5). The 1–14 strength track caps a hero's *permanent*
// strength only: a herb's +3/+4 and an ally's +4 are within-round bonuses that do not sit on the
// track at all, which is why this reads `strength` and never `strength + strModifier`.
const HERO_STRENGTH_MIN = 1;
const HERO_STRENGTH_MAX = 14;
const HERO_WILLPOWER_MIN = 1;
const HERO_WILLPOWER_MAX = 20;

/** The strength fields printed on the creature display (GAME_RULES.md §5). */
const CREATURE_STRENGTH_FIELDS = [0, 2, 6, 10, 14, 20, 30, 40, 44, 58];

/** One +3 and two +4 exist in the whole game (spec §4.4). */
const HERB_TOKEN_ALLOWANCE: Record<3 | 4, number> = { 3: 1, 4: 2 };

function heroIssues(hero: HeroState): Issue[] {
  const issues: Issue[] = [];

  if (hero.strength < HERO_STRENGTH_MIN || hero.strength > HERO_STRENGTH_MAX) {
    issues.push({
      severity: 'warning',
      code: 'hero-strength-out-of-range',
      params: { value: hero.strength, min: HERO_STRENGTH_MIN, max: HERO_STRENGTH_MAX },
      target: { kind: 'hero', hero: hero.kind, field: 'strength' },
    });
  }

  if (hero.currentWillpower < HERO_WILLPOWER_MIN || hero.currentWillpower > HERO_WILLPOWER_MAX) {
    issues.push({
      severity: 'warning',
      code: 'hero-willpower-out-of-range',
      params: { value: hero.currentWillpower, min: HERO_WILLPOWER_MIN, max: HERO_WILLPOWER_MAX },
      target: { kind: 'hero', hero: hero.kind, field: 'currentWillpower' },
    });
  }

  // The helm is the one item a board can render inert: the archer keeps a single die and the
  // wizard only ever rolls one, so neither can add identical dice. The engine honours whatever the
  // state says and simply never reads it; this is a distinct code from an invalid value.
  if (hero.items.helm && !HERO_BOARDS[hero.kind].helmEffective) {
    issues.push({
      severity: 'warning',
      code: 'item-has-no-effect-for-this-hero',
      params: { item: 'helm' },
      target: { kind: 'hero', hero: hero.kind, field: 'helm' },
    });
  }

  return issues;
}

function creatureIssues(creature: CreatureState, round: number): Issue[] {
  const issues: Issue[] = [];

  if (round === 0 && creature.health.unit === 'willpower' && creature.health.current <= 0) {
    issues.push({
      severity: 'error',
      code: 'creature-already-defeated',
      params: { current: creature.health.current },
      target: { kind: 'creature', field: 'health' },
    });
  }

  if (!CREATURE_STRENGTH_FIELDS.includes(creature.strength)) {
    // A refusal would be wrong: custom creatures and unmodelled legend variants are real, and a
    // simulator that refuses them is refusing questions its user legitimately has.
    issues.push({
      severity: 'warning',
      code: 'creature-strength-not-on-display',
      params: { value: creature.strength, fields: CREATURE_STRENGTH_FIELDS },
      target: { kind: 'creature', field: 'strength' },
    });
  }

  // No creature with black dice ever reaches the top willpower row, so that field does not exist
  // on the display (GAME_RULES.md §9). `dice` deliberately throws rather than papering over it, so
  // this is an error: every fight from this state would throw.
  if (creature.health.unit === 'willpower') {
    const band = willpowerBand(creature.health.current + creature.wpModifier);
    if (creature.dice.counts[band] === null) {
      issues.push({
        severity: 'error',
        code: 'creature-willpower-has-no-dice-row',
        params: { value: creature.health.current + creature.wpModifier, die: creature.dice.die },
        target: { kind: 'creature', field: 'health' },
      });
    }
  } else if (round === 0 && creature.dragonCards.length === 0) {
    // A dragon's remaining lives *are* its stack (spec §9.2): no cards is a dragon already dead.
    issues.push({
      severity: 'error',
      code: 'creature-already-defeated',
      params: { current: 0 },
      target: { kind: 'creature', field: 'dragonCards' },
    });
  }

  // Tolerated for the reader's sake, never generated: a stack that has been hand-edited or comes
  // from a build whose card set differed still loads and still plays.
  const seen = new Set<string>();
  for (const cardId of creature.dragonCards) {
    // A card this build has no row for would make `step` throw mid-fight, so it blocks Run.
    if (!DRAGON_CARDS.some((card) => card.id === cardId)) {
      issues.push({
        severity: 'error',
        code: 'unknown-dragon-card',
        params: { cardId },
        target: { kind: 'creature', field: 'dragonCards' },
      });
    }
    if (seen.has(cardId)) {
      issues.push({
        severity: 'warning',
        code: 'duplicate-dragon-card',
        params: { cardId },
        target: { kind: 'creature', field: 'dragonCards' },
      });
    }
    seen.add(cardId);
  }

  return issues;
}

function herbTokenIssues(heroes: readonly HeroState[]): Issue[] {
  const counts: Record<3 | 4, number> = { 3: 0, 4: 0 };
  for (const hero of heroes) {
    for (const token of hero.items.herbs) {
      counts[token.bonus] += 1;
    }
  }
  return ([3, 4] as const)
    .filter((bonus) => counts[bonus] > HERB_TOKEN_ALLOWANCE[bonus])
    .map((bonus) => ({
      severity: 'warning' as const,
      code: 'too-many-herb-tokens' as const,
      params: { bonus, count: counts[bonus], allowed: HERB_TOKEN_ALLOWANCE[bonus] },
      target: { kind: 'group' as const, field: 'herbs' },
    }));
}

/**
 * Every issue this state carries, in a stable order: the group, then the heroes in hero order,
 * then the creature. Deriving the list is the whole contract — the caller decides that any
 * `severity: 'error'` disables Run and that warnings disable nothing.
 */
export function validate(state: BattleState): Issue[] {
  const issues: Issue[] = [];

  if (!state.heroes.some((hero) => hero.participating)) {
    issues.push({
      severity: 'error',
      code: 'no-participating-hero',
      params: { heroCount: state.heroes.length },
      target: { kind: 'group', field: 'heroes' },
    });
  }

  for (const hero of state.heroes) issues.push(...heroIssues(hero));
  issues.push(...herbTokenIssues(state.heroes));
  issues.push(...creatureIssues(state.creature, state.round));

  return issues;
}

/** Errors block the Run button; warnings block nothing at all (spec §6). */
export function hasBlockingError(issues: readonly Issue[]): boolean {
  return issues.some((issue) => issue.severity === 'error');
}
