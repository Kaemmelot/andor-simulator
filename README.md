# Kaemmelots Andor Simulator

A battle simulator for the board game *Legends of Andor*.

This project had multiple purposes:
- In some cases I want to know my odds before starting a battle in Legends of Andor ;)
- I wanted to see what would happen if I don't write any code myself in a more complex business domain than the typical "hello world" cases online
- I wanted to test the skills from Matt Pocock and try out tools like tokensave
- I want to see what AI cannot do, needs help with or gets wrong to identify better AI guard rails for real projects
- I want to see if the more expensive AI models produce any kind of meaningful architecture on their own
- I'm interested to see what Svelte is capable of

This project might not be updated in the future.

## Game rules

The rules this simulator implements are documented in [`GAME_RULES.md`](GAME_RULES.md). It is the
authority on how a battle plays out and is treated as an internal design document, not shipped
with the app.

## Domain glossary

[`CONTEXT.md`](CONTEXT.md) is the project's domain glossary: the canonical terms for the concepts
this codebase works with and how they relate. It's built and kept sharp using the `domain-modeling`
skill from [`Matt Pocock`](https://github.com/mattpocock/skills), and is deliberately free of
implementation detail — no architecture, no code, just the vocabulary.

## Decisions

[`docs/adr/`](docs/adr/) records the architectural decisions: what was decided, why, and what was
rejected. Each one links to the planning ticket it came from.

## Planning

[`.scratch/andor-simulator/`](.scratch/andor-simulator/README.md) holds the planning work for this
project: a wayfinder map and its tickets. See the README there for what each file and folder is.
[`.scratch/andor-simulator-build/`](.scratch/andor-simulator-build/spec.md) holds the implementation
spec and its build tickets.

## Development

Requires Node >=22 and pnpm (see `packageManager` in `package.json`; run via `corepack enable`).

```sh
pnpm install
pnpm dev     # serves the app
pnpm check   # svelte-check + eslint + prettier --check + vitest run
pnpm format  # prettier --write
```

A subpath deployment needs no code change: `BASE_PATH=/andor/ pnpm build`.

### No leading-slash URLs

`BASE_PATH` (default `/`) is the one build-time variable a subpath deployment needs. No code under
`src/` may hardcode a leading-slash URL (`/fonts/...`, `/manifest.json`, ...) — derive it from
`import.meta.env.BASE_URL` instead, so a subpath deployment needs no code change. ESLint flags
string literals that look like absolute paths under `src/` (see `eslint.config.js`). The one
exception is `index.html`'s own `<script src="/src/main.ts">`, which is Vite's own convention and
gets rewritten for `BASE_PATH` at build time — see the comment there.
