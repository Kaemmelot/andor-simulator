import { describe, expect, it } from 'vitest';
import type { Issue } from '../engine';
import { fieldIssue, issueText } from './issue-text';

const strengthIssue: Issue = {
  severity: 'warning',
  code: 'hero-strength-out-of-range',
  params: { value: 20, min: 1, max: 14 },
  target: { kind: 'hero', hero: 'warrior', field: 'strength' },
};
const willpowerIssue: Issue = {
  severity: 'warning',
  code: 'hero-willpower-out-of-range',
  params: { value: 30, min: 1, max: 20 },
  target: { kind: 'hero', hero: 'archer', field: 'currentWillpower' },
};

describe('issueText', () => {
  it('renders every issue code to non-empty text', () => {
    expect(issueText(strengthIssue)).toMatch(/20/);
    expect(issueText(willpowerIssue)).toMatch(/30/);
  });
});

describe('fieldIssue', () => {
  it('matches on hero + field, not just field', () => {
    const issues = [strengthIssue, willpowerIssue];
    expect(fieldIssue(issues, { kind: 'hero', hero: 'warrior', field: 'strength' })).toBe(
      strengthIssue,
    );
    expect(fieldIssue(issues, { kind: 'hero', hero: 'archer', field: 'strength' })).toBeUndefined();
  });

  it('is undefined when nothing matches', () => {
    expect(fieldIssue([], { kind: 'group', field: 'heroes' })).toBeUndefined();
  });
});
