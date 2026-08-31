import { beforeEach, describe, expect, it } from 'vitest';
import { heroLabel, locales, modeLabel, setLocale, stopReasonLabel } from './index';

describe('modeLabel', () => {
  beforeEach(() => {
    setLocale('de');
  });

  it('never leaks the persisted mode value itself', () => {
    expect(modeLabel('odds')).not.toBe('odds');
    expect(modeLabel('autopilot')).not.toBe('autopilot');
    expect(modeLabel('play')).not.toBe('play');
  });

  it('renders the German mode names by default', () => {
    expect(modeLabel('odds')).toBe('Chancen');
    expect(modeLabel('autopilot')).toBe('Autopilot');
    expect(modeLabel('play')).toBe('Spielen');
  });

  it('renders the English mode names after a runtime locale switch', () => {
    setLocale('en');

    expect(modeLabel('odds')).toBe('Odds');
    expect(modeLabel('autopilot')).toBe('Autopilot');
    expect(modeLabel('play')).toBe('Play');
  });
});

describe('heroLabel', () => {
  beforeEach(() => {
    setLocale('de');
  });

  it('never leaks the persisted hero kind itself', () => {
    expect(heroLabel('warrior')).not.toBe('warrior');
    expect(heroLabel('archer')).not.toBe('archer');
    expect(heroLabel('dwarf')).not.toBe('dwarf');
    expect(heroLabel('wizard')).not.toBe('wizard');
  });

  it('renders the German hero names by default', () => {
    expect(heroLabel('warrior')).toBe('Krieger');
    expect(heroLabel('dwarf')).toBe('Zwerg');
  });
});

describe('stopReasonLabel', () => {
  beforeEach(() => {
    setLocale('en');
  });

  it('carries the fight count into every one of the five labels', () => {
    expect(stopReasonLabel('cap', 10_000)).toContain('10000');
    expect(stopReasonLabel('precision', 3_600)).toContain('3600');
    expect(stopReasonLabel('budget', 4_200)).toContain('4200');
    expect(stopReasonLabel('ceiling', 100_000)).toContain('100000');
    expect(stopReasonLabel('user-stopped', 512)).toContain('512');
  });

  it('only budget and ceiling admit a shortfall (spec §12.4)', () => {
    expect(stopReasonLabel('precision', 1).toLowerCase()).not.toContain('not');
    expect(stopReasonLabel('budget', 1).toLowerCase()).not.toContain('target precision reached');
    expect(stopReasonLabel('ceiling', 1)).toContain('not reached');
  });
});

describe('locales', () => {
  it('ships both locales together (spec §15.1: nothing is lazy-loaded)', () => {
    expect(locales).toEqual(['de', 'en']);
  });
});
