/// <reference types="vitest/config" />
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import packageJson from './package.json' with { type: 'json' };

// BASE_PATH is the one build-time variable a subpath deployment needs — no code elsewhere may
// hardcode a leading-slash URL; everything derives from import.meta.env.BASE_URL instead.
const basePath = process.env.BASE_PATH ?? '/';

export default defineConfig(({ command }) => ({
  base: basePath,
  build: {
    sourcemap: true,
  },
  define: {
    __APP_VERSION__: JSON.stringify(
      command === 'serve' ? `${packageJson.version}+dev` : packageJson.version,
    ),
  },
  plugins: [
    tailwindcss(),
    // Locale strategy (spec §15.1): localStorage → preferredLanguage → baseLocale, no locale in
    // the URL. Both locales compile into the bundle together — nothing here is lazy-loaded.
    paraglideVitePlugin({
      project: './project.inlang',
      outdir: './src/i18n/paraglide',
      strategy: ['localStorage', 'preferredLanguage', 'baseLocale'],
    }),
    svelte(),
  ],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'engine',
          environment: 'node',
          include: ['src/engine/**/*.{test,spec}.ts'],
        },
      },
      {
        extends: true,
        // Svelte resolves its server build under Node; component tests need the client one.
        resolve: { conditions: ['browser'] },
        test: {
          name: 'app',
          environment: 'jsdom',
          include: ['src/**/*.{test,spec}.ts'],
          exclude: ['src/engine/**'],
          setupFiles: ['./src/vitest.setup.ts'],
        },
      },
    ],
  },
}));
