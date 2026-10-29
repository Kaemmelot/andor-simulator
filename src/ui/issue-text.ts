// Renders a `validate()` `Issue` (spec §6) through the i18n catalogue — "no issue ever carries a
// message" means this is the one place `code` + `params` become the text a field's
// `aria-describedby` points at (spec §13.10).

import type { Issue, IssueCode } from '../engine';
import { m } from '../i18n';

const messageByCode: Record<IssueCode, (issue: Issue) => string> = {
  'no-participating-hero': () => m.issue_no_participating_hero(),
  'creature-already-defeated': (issue) =>
    m.issue_creature_already_defeated({ current: issue.params.current as number }),
  'hero-strength-out-of-range': (issue) =>
    m.issue_hero_strength_out_of_range(issue.params as { value: number; min: number; max: number }),
  'hero-willpower-out-of-range': (issue) =>
    m.issue_hero_willpower_out_of_range(
      issue.params as { value: number; min: number; max: number },
    ),
  'creature-strength-not-on-display': (issue) =>
    m.issue_creature_strength_not_on_display({ value: issue.params.value as number }),
  'creature-willpower-has-no-dice-row': () => m.issue_creature_willpower_has_no_dice_row(),
  'dragon-not-supported-yet': () => m.issue_dragon_not_supported_yet(),
  'duplicate-dragon-card': () => m.issue_duplicate_dragon_card(),
  'too-many-herb-tokens': (issue) =>
    m.issue_too_many_herb_tokens(issue.params as { bonus: number; count: number; allowed: number }),
  'item-has-no-effect-for-this-hero': () => m.issue_item_has_no_effect_for_this_hero(),
};

export function issueText(issue: Issue): string {
  return messageByCode[issue.code](issue);
}

/** The first issue for a given hero field, or `undefined`. Warnings render just as an error would
 *  here — §6's "warnings block nothing" is about the Run button, not about whether the field shows
 *  its own issue. */
export function fieldIssue(issues: readonly Issue[], target: Issue['target']): Issue | undefined {
  return issues.find((issue) => {
    if (issue.target.kind !== target.kind) return false;
    if (issue.target.field !== target.field) return false;
    if (issue.target.kind === 'hero' && target.kind === 'hero') {
      return issue.target.hero === target.hero;
    }
    return true;
  });
}
