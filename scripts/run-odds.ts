// The entry point `pnpm odds:run` invokes. Split from the implementation for the same reason as
// scripts/record-fixtures.ts: config.ts reads `__APP_VERSION__` at module-eval time, which Vite
// normally injects via `define`. Under plain `tsx` that identifier does not exist, so this file
// sets it on `globalThis` first and only *then* dynamically imports the implementation.
(globalThis as { __APP_VERSION__?: string }).__APP_VERSION__ = 'odds-tooling';

await import('./run-odds-impl.js');
