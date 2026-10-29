# A one-way import matrix, enforced by both the linter and the test runner

Modules may import only what their row of a strictly one-way dependency matrix allows. `config` and `i18n` import nothing, the engine imports only `config`, and the UI reaches the engine only through `engine/index.ts`. Each row is an ESLint `no-restricted-imports` zone. On top of that, `src/engine/**` runs as its own Vitest project under `environment: 'node'`, so a stray DOM or Svelte import fails a *test*, not merely a lint. The redundancy is deliberate: the engine must stay pure so that both the worker and the main thread can run it.

Source: [Toolchain, repo structure, i18n and PWA setup](../../.scratch/andor-simulator/issues/12-toolchain-and-pwa.md)
