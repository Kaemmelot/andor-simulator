// The entry point `pnpm fixtures:record` invokes. Split from the recorder itself: `config.ts`
// reads `__APP_VERSION__` at module-eval time, a value Vite normally injects via `define` (see
// vite.config.ts). Run outside Vite, under plain `tsx`, that identifier does not exist — so this
// file sets it on `globalThis` first and only *then* dynamically imports the recorder, which is
// what makes the ordering work: a dynamic `import()` is deferred, unlike a static one.
(globalThis as { __APP_VERSION__?: string }).__APP_VERSION__ = 'fixtures-tooling';

await import('./record-fixtures-impl.js');
