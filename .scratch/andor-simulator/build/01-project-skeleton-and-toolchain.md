# 01: Project skeleton and toolchain

**What to build:** a fresh repository that builds, lints, type-checks and tests an empty app in one
command. Someone clones it, runs install, runs `pnpm check`, and everything is green; `pnpm dev`
serves a page. Nothing about the simulator exists yet except the file that holds every tunable it
will ever have.

Spec: §2 (toolchain, directory structure, dependency matrix, base path, lint/format/types) and §3
(`config.ts`).

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Plain Vite + Svelte 5 + TypeScript + pnpm. **No SvelteKit.** Sourcemaps ship in production.
- [ ] `packageManager: "pnpm@<x.y.z>"`, `engines.node: ">=22"` and
      `onlyBuiltDependencies: ["@tailwindcss/oxide", "esbuild"]` committed. No `.nvmrc`.
- [ ] The directory structure of §2.2 exists, with each seam's directory present (empty or stubbed).
- [ ] `config.ts` holds every constant listed in §3, split into the fixed block and the `DEFAULT_*`
      block, with the file stating that rule. It imports nothing.
- [ ] `APP_VERSION` is injected as a Vite `define` from `package.json`, with `+dev` appended in
      development. No git SHA.
- [ ] The three declared version numbers (`SCHEMA_VERSION`, `DB_VERSION`, `BROADCAST_VERSION`) sit
      together with a comment that they are independent axes.
- [ ] `BASE_PATH` (default `/`) feeds Vite's `base`; a lint rule or documented convention forbids a
      leading-slash URL anywhere else. `BASE_PATH=/andor/ pnpm build` works with no code change.
- [ ] ESLint 9 flat config carries §2.3's dependency matrix as `no-restricted-imports` zones, one per
      row. `engine/` additionally bans `svelte`.
- [ ] `src/engine/**` runs as its own Vitest project under `environment: 'node'`, so a DOM or Svelte
      import there fails a test as well as a lint.
- [ ] TypeScript `strict` **plus `noUncheckedIndexedAccess`**.
- [ ] `eslint-plugin-svelte` a11y rules are errors.
- [ ] Prettier with `prettier-plugin-svelte` and `prettier-plugin-tailwindcss`.
- [ ] `pnpm check` = `svelte-check && eslint . && prettier --check . && vitest run`; `pnpm format`
      writes. Vitest is local only, no CI.
- [ ] Runtime dependencies are `svelte-dnd-action` and nothing else.
