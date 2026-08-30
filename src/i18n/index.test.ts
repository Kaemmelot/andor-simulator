import { beforeEach, describe, expect, it } from 'vitest';
import { locales, modeLabel, setLocale } from './index';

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

describe('locales', () => {
  it('ships both locales together (spec §15.1: nothing is lazy-loaded)', () => {
    expect(locales).toEqual(['de', 'en']);
  });
});
