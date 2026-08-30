import { describe, expect, it } from 'vitest';
import de from './de.json';
import en from './en.json';

// The printed game's canonical German terms (spec §15.1) must fit the latin subset the app ships
// one font file for — a term needing a character outside it would force a second woff2 (§13.8).
const LATIN_SUBSET_MAX_CODE_POINT = 0x00ff;

function charactersOutsideLatinSubset(value: string): string[] {
  return [...value].filter((char) => (char.codePointAt(0) ?? 0) > LATIN_SUBSET_MAX_CODE_POINT);
}

function messageEntries(catalogue: Record<string, string>): [string, string][] {
  return Object.entries(catalogue).filter(([key]) => key !== '$schema');
}

describe('message catalogue stays within the latin subset (U+0000–00FF)', () => {
  it.each(messageEntries(de))('de.%s has no character outside the latin subset', (_key, value) => {
    expect(charactersOutsideLatinSubset(value)).toEqual([]);
  });

  it.each(messageEntries(en))('en.%s has no character outside the latin subset', (_key, value) => {
    expect(charactersOutsideLatinSubset(value)).toEqual([]);
  });
});
