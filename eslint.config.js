// The dependency matrix (spec §2.3), enforced as one no-restricted-imports zone per row.
// Each row lists what a module MAY import; every zone below forbids everything else it could
// otherwise reach inside `src/`.
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import svelteConfig from './svelte.config.js';

const patterns = (globs, message) => ({
  patterns: globs.map((group) => ({ group: [group], message })),
});

export default tseslint.config(
  { ignores: ['dist/**', 'build/**', 'node_modules/**', '.scratch/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  svelte.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.es2022 },
    },
  },
  // No leading-slash URLs (spec §2.5): a subpath deployment must need no code change, so every
  // URL derives from import.meta.env.BASE_URL instead of a hardcoded absolute path.
  {
    files: ['src/**/*.ts', 'src/**/*.svelte'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: String.raw`Literal[value=/^\/[^/]/]`,
          message:
            'No leading-slash URLs — derive the path from import.meta.env.BASE_URL (spec §2.5).',
        },
      ],
    },
  },
  {
    files: ['src/worker/sim.worker.ts'],
    languageOptions: {
      globals: { ...globals.worker },
    },
  },
  // config — may import nothing.
  {
    files: ['src/config.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        patterns(['**'], 'config.ts is the leaf: it imports nothing (spec §2.3).'),
      ],
    },
  },
  // engine/* — may import config. Also bans svelte outright.
  {
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        patterns(
          [
            '**/stats/**',
            '**/protocol',
            '**/protocol.js',
            '**/worker/**',
            '**/storage/**',
            '**/i18n/**',
            '**/state/**',
            '**/ui/**',
            'svelte',
            'svelte/*',
          ],
          'engine may only import config (spec §2.3) and must never import svelte (spec §2.3).',
        ),
      ],
    },
  },
  // stats — may import config, engine (types).
  {
    files: ['src/stats/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        patterns(
          [
            '**/protocol',
            '**/protocol.js',
            '**/worker/**',
            '**/storage/**',
            '**/i18n/**',
            '**/state/**',
            '**/ui/**',
          ],
          'stats may only import config and engine types (spec §2.3).',
        ),
      ],
    },
  },
  // protocol — may import config, engine (types), stats (types).
  {
    files: ['src/protocol.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        patterns(
          ['**/worker/**', '**/storage/**', '**/i18n/**', '**/state/**', '**/ui/**'],
          'protocol may only import config, engine types and stats types (spec §2.3).',
        ),
      ],
    },
  },
  // worker/sim.worker — the only file that may postMessage; may import config, protocol, engine,
  // stats.
  {
    files: ['src/worker/sim.worker.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        patterns(
          ['**/storage/**', '**/i18n/**', '**/state/**', '**/ui/**'],
          'sim.worker may only import config, protocol, engine and stats (spec §2.3).',
        ),
      ],
    },
  },
  // worker/client — ships messages, does not simulate; may import config, protocol.
  {
    files: ['src/worker/client.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        patterns(
          ['**/engine/**', '**/stats/**', '**/storage/**', '**/i18n/**', '**/state/**', '**/ui/**'],
          'worker/client may only import config and protocol (spec §2.3).',
        ),
      ],
    },
  },
  // storage — may import config, engine (types), protocol (types).
  {
    files: ['src/storage/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        patterns(
          ['**/stats/**', '**/worker/**', '**/i18n/**', '**/state/**', '**/ui/**'],
          'storage may only import config, engine types and protocol types (spec §2.3).',
        ),
      ],
    },
  },
  // i18n — may import nothing.
  {
    files: ['src/i18n/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        patterns(['**'], 'i18n is a leaf: it imports nothing (spec §2.3).'),
      ],
    },
  },
  // state — the composition root; may import config, protocol, engine, stats, worker/client,
  // storage, i18n.
  {
    files: ['src/state/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        patterns(
          ['**/worker/sim.worker', '**/worker/sim.worker.js', '**/ui/**'],
          'state may reach the worker only through worker/client, and never imports ui (spec §2.3).',
        ),
      ],
    },
  },
  // ui/* — may import config, i18n, state, stats, and engine only via engine/index.ts.
  {
    files: ['src/ui/**/*.ts', 'src/ui/**/*.svelte', 'src/App.svelte', 'src/main.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        patterns(
          [
            '**/protocol',
            '**/protocol.js',
            '**/worker/**',
            '**/storage/**',
            '**/engine/battle',
            '**/engine/battle.js',
            '**/engine/policy',
            '**/engine/policy.js',
            '**/engine/domain',
            '**/engine/domain.js',
            '**/engine/validate',
            '**/engine/validate.js',
            '**/engine/rng',
            '**/engine/rng.js',
            '**/engine/dice',
            '**/engine/dice.js',
            '**/engine/expectations',
            '**/engine/expectations.js',
          ],
          'ui may reach the engine only through engine/index.ts (spec §2.3).',
        ),
      ],
    },
  },
  {
    files: ['**/*.svelte'],
    languageOptions: {
      parserOptions: { parser: tseslint.parser, svelteConfig },
    },
  },
  {
    // eslint-plugin-svelte no longer ships dedicated svelte/a11y-* rules (v3+): a11y checking is
    // the Svelte 5 compiler's own job, surfaced through `svelte/valid-compile`. This project
    // treats that rule as an error so every a11y warning is one too — never disabled inline
    // (spec §2.6, §13.10).
    files: ['**/*.svelte'],
    rules: {
      'svelte/valid-compile': 'error',
    },
  },
);
