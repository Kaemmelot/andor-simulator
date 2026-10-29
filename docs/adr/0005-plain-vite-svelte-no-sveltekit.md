# Plain Vite + Svelte 5, not SvelteKit

SvelteKit's value is routing and the server boundary. This app has neither: one `index.html`, no router, and everything client-side out of IndexedDB and a worker. Its costs would be real: a prerender step for a single document, `$app/environment` guards around every browser-only call (IndexedDB, the worker, the seed draw), and aliases Vitest must learn before the DOM-free engine can be tested. So the app is plain Vite + Svelte 5 + TypeScript with a single composition root.

Source: [Toolchain, repo structure, i18n and PWA setup](../../.scratch/andor-simulator/issues/12-toolchain-and-pwa.md)
