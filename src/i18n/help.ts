/**
 * The help copy (spec §15.2): per-topic, per-locale Markdown under `./help/<topic>.<locale>.md`,
 * deliberately *not* in the Paraglide catalogue. `import.meta.glob` inlines the files as raw
 * strings; they are precached by the service worker but nothing here parses one until a `?` is
 * pressed.
 *
 * The renderer returns plain data, never HTML, so there is no markup path from a file into the
 * page and therefore no XSS surface. Its whole grammar: `# heading`, paragraphs (blank-line
 * separated), `- ` lists and `**bold**`.
 */
import { getLocale } from './paraglide/runtime.js';

/** Every topic a `?` button may name. `help.test.ts` is the build-time check that each one has
 *  both locales on disk and that no file is orphaned. */
export const HELP_TOPICS = [
  'helm',
  'brew',
  'herb',
  'shield',
  'runestones',
  'bands',
  'hours',
  'overtime',
  'retreat',
  'modifiers',
  'allies',
  'players',
  'difficulty',
  'dice',
  'threshold-brew',
  'threshold-shield',
  'threshold-strength',
  'items-policy',
  'confidence',
  'knockout',
  'willpower-left',
  'aborted',
  'histogram',
  'seed',
  'precision',
  'round-setter',
  'next-hero',
  'trace',
  'advisory-flip',
  'advisory-projected',
  'die-train',
  'step-back',
  'example-fights',
  'assume-archer-optimal-stopping-table',
  'assume-archer-does-not-know-about-the-wizard',
  'assume-wizard-flip-threshold-spans-the-round',
  'assume-runestone-always-the-black-die',
  'assume-herb-smallest-sufficient-token',
  'assume-greedy-allocation-in-hero-order',
  'assume-overtime-always-taken-when-legal',
  'assume-card-gains-go-to-the-lowest-willpower-non-wizard',
  'assume-card-exchange-always-declined',
  'assume-card-item-branch-prefers-strength',
  'assume-hero-order-tie-breaks-throughout',
] as const;

export type HelpTopic = (typeof HELP_TOPICS)[number];

export interface InlineRun {
  text: string;
  bold: boolean;
}

export type HelpBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; runs: InlineRun[] }
  | { kind: 'list'; items: InlineRun[][] };

const files: Record<string, string> = import.meta.glob('./help/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Topic names present on disk, per locale — for the completeness test. */
export const helpFileNames: string[] = Object.keys(files).map((path) =>
  path.slice('./help/'.length, -'.md'.length),
);

const runs = (s: string): InlineRun[] =>
  s
    .split('**')
    .map((text, i) => ({ text, bold: i % 2 === 1 }))
    .filter((run) => run.text !== '');

export function renderHelp(markdown: string): HelpBlock[] {
  const blocks: HelpBlock[] = [];
  let paragraph: string[] = [];
  const endParagraph = () => {
    if (paragraph.length > 0) blocks.push({ kind: 'paragraph', runs: runs(paragraph.join(' ')) });
    paragraph = [];
  };
  for (const line of markdown.split('\n').map((l) => l.trim())) {
    const heading = /^#{1,3} (.*)/.exec(line)?.[1];
    const item = /^- (.*)/.exec(line)?.[1];
    if (heading !== undefined) {
      endParagraph();
      blocks.push({ kind: 'heading', text: heading });
    } else if (item !== undefined) {
      endParagraph();
      const last = blocks.at(-1);
      if (last?.kind === 'list') last.items.push(runs(item));
      else blocks.push({ kind: 'list', items: [runs(item)] });
    } else if (line === '') {
      endParagraph();
    } else {
      paragraph.push(line);
    }
  }
  endParagraph();
  return blocks;
}

/** The topic's copy in the active locale; German (the base locale) if that file is missing. */
export function helpBlocks(topic: HelpTopic, locale: string = getLocale()): HelpBlock[] {
  return renderHelp(files[`./help/${topic}.${locale}.md`] ?? files[`./help/${topic}.de.md`] ?? '');
}
