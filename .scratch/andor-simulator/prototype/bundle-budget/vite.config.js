/* THROWAWAY — the toolchain 12 settled, so the emitted weight is the real one:
   plain Vite (no SvelteKit), Tailwind v4 through @tailwindcss/vite,
   vite-plugin-pwa precaching everything with registerType 'prompt',
   and sourcemaps in production so the deployed app stays inspectable. */
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const BASE_PATH = process.env.BASE_PATH || '/';

export default defineConfig({
  base: BASE_PATH,
  plugins: [
    svelte(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,svg,png,webmanifest}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024
      },
      manifest: {
        name: 'Kaemmelots Andor Kampfsimulator',
        short_name: 'Andor-Sim',
        lang: 'de',
        display: 'standalone',
        background_color: '#f3e7cf',
        theme_color: '#f3e7cf'
      }
    })
  ],
  build: {
    sourcemap: true,
    target: 'es2022',
    reportCompressedSize: true,
    /* SPLIT=1 forces a chunk per dependency. It is NOT how the app should
       ship — one entry chunk is smaller — but it attributes the entry
       chunk's weight, which is the only way to price `bits-ui` and
       `svelte-dnd-action` against the ruling that admitted them. */
    rollupOptions: process.env.SPLIT
      ? {
          output: {
            manualChunks(id) {
              if (id.includes('node_modules/svelte-dnd-action')) return 'vendor-dnd';
              if (
                id.includes('node_modules/bits-ui') ||
                id.includes('node_modules/@floating-ui') ||
                id.includes('node_modules/runed') ||
                id.includes('node_modules/esm-env')
              ) return 'vendor-bits-ui';
              if (id.includes('node_modules/svelte/')) return 'vendor-svelte';
              if (id.includes('node_modules')) return 'vendor-other';
              if (id.includes('/src/engine/')) return 'engine';
            }
          }
        }
      : {}
  },
  worker: { format: 'es' }
});
