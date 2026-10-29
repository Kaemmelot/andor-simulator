/// <reference types="vitest/config" />
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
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
    // Spec §15.3/§15.4. The app makes no request after load, so there is no runtime caching to
    // design: precache everything and fall back to index.html. The glob names no `.map`, so
    // sourcemaps ship but are never precached. `prompt`: an update that reloads mid-round is
    // unacceptable at a table, so the worker waits until the user says so (UpdateLamp).
    VitePWA({
      registerType: 'prompt',
      injectRegister: false, // src/pwa.ts registers, so the update can be throttled and prompted
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
        navigateFallback: 'index.html',
      },
      manifest: {
        name: 'Kaemmelots Andor Kampfsimulator', // the qualifier is deliberate distance from official branding
        short_name: 'Andor-Sim',
        display: 'standalone',
        orientation: 'any',
        lang: 'de',
        start_url: basePath,
        scope: basePath,
        // The parchment surface token (`--color-parchment` in styles/app.css), so the splash
        // screen never flashes white.
        theme_color: '#f3e7cf',
        background_color: '#f3e7cf',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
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
