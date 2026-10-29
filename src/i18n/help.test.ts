import { describe, expect, it } from 'vitest';
import { HELP_TOPICS, helpBlocks, helpFileNames, renderHelp } from './help';
import { locales } from './paraglide/runtime.js';

describe('renderHelp', () => {
  it('renders headings, joined paragraphs, bold runs and lists', () => {
    expect(renderHelp('# T\n\none\ntwo **b** c\n\n- x\n- **y**')).toEqual([
      { kind: 'heading', text: 'T' },
      {
        kind: 'paragraph',
        runs: [
          { text: 'one two ', bold: false },
          { text: 'b', bold: true },
          { text: ' c', bold: false },
        ],
      },
      {
        kind: 'list',
        items: [[{ text: 'x', bold: false }], [{ text: 'y', bold: true }]],
      },
    ]);
  });

  it('keeps markup characters as text — nothing is ever interpreted as HTML', () => {
    expect(renderHelp('<img src=x onerror=alert(1)>')).toEqual([
      { kind: 'paragraph', runs: [{ text: '<img src=x onerror=alert(1)>', bold: false }] },
    ]);
  });
});

// The build-time check that replaces the type safety given up by leaving the catalogue (§15.2).
describe('help topics', () => {
  it.each(HELP_TOPICS.flatMap((topic) => locales.map((locale) => [topic, locale] as const)))(
    '%s exists in %s, titled and non-trivial',
    (topic, locale) => {
      expect(helpFileNames).toContain(`${topic}.${locale}`);
      const blocks = helpBlocks(topic, locale);
      expect(blocks[0]?.kind).toBe('heading');
      expect(blocks.length).toBeGreaterThan(1);
    },
  );

  it('has no file that no topic names', () => {
    const expected = HELP_TOPICS.flatMap((topic) => locales.map((locale) => `${topic}.${locale}`));
    expect([...helpFileNames].sort()).toEqual([...expected].sort());
  });
});
