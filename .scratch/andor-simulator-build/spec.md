# Implementation spec — Kaemmelots Andor Kampfsimulator

Assembled from the resolved tickets of [`map.md`](../andor-simulator/map.md) by
[Assemble the implementation spec](../andor-simulator/issues/14-assemble-spec.md). Every ruling here traces to a
ticket; the ticket is the detail, this document is the executable form of it.

**How to read this.** `GAME_RULES.md` is the rules authority and is **not** restated here — where a
rule is needed, this spec cites its section. `CONTEXT.md` is the glossary and its terms are used
verbatim. Where this document had to reconcile two tickets, §17 says so explicitly and names the
losing reading.

**Status**: complete. Every design decision this map was chartered to make is made; the last one,
[Does `play` keep a win-chance trace](../andor-simulator/issues/19-play-win-chance-trace.md), is ruled in §8.7. Nothing
in this document is left open for a build session to decide.

---

## 1. What is being built

A no-backend, installable PWA that simulates *Legends of Andor* battles and can execute one step by
step at the table. Three modes over **one** engine and **one** live battle:

| Mode | Who decides | What it does |
| --- | --- | --- |
| `odds` | auto-policy | runs many independent **fights** from the live battle's round-0 snapshot and reports the odds |
| `autopilot` | auto-policy | advances the live battle a round at a time, re-reporting the odds from here |
| `play` | the human | records and adjudicates a round the table has already played |

`autopilot` and `play` differ **only in the decision provider**. `odds` differs only in that it runs
the same engine N times from the round-0 snapshot. The letters `A`/`B`/`C` appear nowhere in code,
storage or copy.

Hosting is static nginx; its configuration is out of scope. No production code existed before this
spec; the `vibe-coded` branch is neither reference nor port source.

---

## 2. Toolchain and repository

### 2.1 Stack

Plain **Vite + Svelte 5 + TypeScript + pnpm**. **SvelteKit is rejected** — its value is routing and
a server boundary, and this app has one `index.html`, no router and no server, while its costs
(a prerender step, `$app/environment` guards around every IndexedDB/worker/`Math.random()` call, and
a Vitest setup that must learn SvelteKit's aliases before the DOM-free engine can be tested) are
real. Sourcemaps ship in production.

Runtime dependencies: **`svelte-dnd-action`, and nothing else.** `bits-ui` was evaluated and dropped
(§12.6). Build-time: `@tailwindcss/vite`, `vite-plugin-pwa`, Paraglide JS 2, Vitest, ESLint 9,
Prettier.

Pinning: `packageManager: "pnpm@<x.y.z>"`, `engines.node: ">=22"`, and
`onlyBuiltDependencies: ["@tailwindcss/oxide", "esbuild"]` **committed** — pnpm 10 blocks install
scripts by default and without it a fresh clone's Tailwind does not work. No `.nvmrc`.

### 2.2 Directory structure

```
index.html
vite.config.ts
src/
  main.ts            App.svelte
  config.ts          ← all tunables + the four version numbers (§3)
  engine/            rng dice expectations battle policy domain validate
                     index.ts  ← the entire public surface
                     __fixtures__/
  stats/             the Aggregate type, Wilson, Welford, the n<30 rule, histogram bins
  protocol.ts        message types + STREAM_INTERVAL_MS + CANCEL_CHECK_FIGHTS, no logic
  worker/            sim.worker.ts (entry)   client.ts (main-thread wrapper)
  storage/           IndexedDB, the single-writer queue
  state/             Svelte 5 runes — the composition root
  ui/                components
  i18n/              Paraglide output + messages + help/*.{de,en}.md
  styles/app.css     @import "tailwindcss"; @theme { --*: initial } …; @font-face
public/fonts/        the two woff2 files, stable names
```

The worker is instantiated the Vite-native way:
`new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' })`.

### 2.3 The dependency matrix

Strictly one-way. A module may import only what its row lists.

| Module | May import |
|---|---|
| `config` | *nothing* — the leaf |
| `engine/*` | `config` |
| `stats` | `config`, `engine` (types) |
| `protocol` | `config`, `engine` (types), `stats` (types) |
| `worker/sim.worker` | `config`, `protocol`, `engine`, `stats` — the only file that may `postMessage` |
| `worker/client` | `config`, `protocol` — it ships messages, it does not simulate |
| `storage` | `config`, `engine` (types), `protocol` (types) |
| `i18n` | *nothing* |
| `state` | `config`, `protocol`, `engine`, `stats`, `worker/client`, `storage`, `i18n` |
| `ui/*` | `config`, `i18n`, `state`, `stats`, `engine` **via `index.ts` only** |

**Enforced twice, deliberately redundantly**: each row is an ESLint `no-restricted-imports` zone,
*and* `src/engine/**` runs as its own Vitest project under `environment: 'node'`, so a stray DOM or
Svelte import fails a **test**, not merely a lint. `engine/` additionally bans `svelte` outright.

`ui → engine` is permitted because the projected-battle-value advisory (§8.9) puts `expectations` on
the main thread; restricting it to `engine/index.ts` keeps `battle` and `policy` internals
unreachable.

### 2.4 The eleven seams

`config`, `rng`, `dice`, `expectations`, `battle`, `policy`, `domain`, `validate`, `stats`,
`protocol`, `storage`. Each is a deep module behind a narrow interface.

Note: [Engine architecture](../andor-simulator/issues/03-engine-architecture.md) named a worker-side `aggregate` seam.
That was **corrected** by [Toolchain](../andor-simulator/issues/12-toolchain-and-pwa.md) to the top-level **`stats`** —
nothing in Wilson, Welford or outcome counting involves a worker, and three settled decisions need
it main-thread. The dragon adds **no** seam: it is a branch in the round loop, not a subsystem.

### 2.5 Base path

**One build-time variable, defaulting to root.** `BASE_PATH` (default `/`) feeds Vite's `base`;
the manifest's `start_url` and `scope`, the service-worker registration and the font preloads all
derive from `import.meta.env.BASE_URL`. **No leading-slash URL may be written anywhere else in the
codebase.** A subpath deployment is `BASE_PATH=/andor/ pnpm build`, with no code change.

### 2.6 Lint, format, types

ESLint 9 flat config + `typescript-eslint` *recommended* (not type-checked — it doubles lint time to
catch what `strict` largely already does) + `eslint-plugin-svelte`, carrying §2.3's zones. Prettier
with `prettier-plugin-svelte` and `prettier-plugin-tailwindcss`. TypeScript `strict` **plus
`noUncheckedIndexedAccess`** — the engine indexes dice arrays and hero-board rows constantly.

`eslint-plugin-svelte`'s **a11y rules are errors and are never disabled inline** (§13.10) — they are on
by default in Svelte 5, and a disable comment is the signal that a control has gone wrong.

`pnpm check` = `svelte-check && eslint . && prettier --check . && vitest run`; `pnpm format` writes.

---

## 3. `config.ts` — every tunable in one file

A single module of exported constants, **imported directly**. Not settings records, not environment
variables, not runtime-overridable. The file states its own rule: the **fixed** block is read by
code and no user can change it; the **`DEFAULT_*`** block supplies only the *initial* value of
something the user then owns (a settings record, or a field in the battle state), so changing one
never alters an existing battle or an existing preference.

```ts
// Persistence
AUTOSAVE_KEEP = 100
STORAGE_WARN_FRACTION = 0.8
// Worker protocol
STREAM_INTERVAL_MS = 100
CANCEL_CHECK_FIGHTS = 64
// Domain
SAFETY_ROUND_LIMIT = 20
// Statistics
CONFIDENCE_LEVEL = 0.95
MIN_SAMPLES_FOR_MEAN = 30        // below this the conditional mean renders '—'
ROUND_HISTOGRAM_BINS = 20        // bins 1…20; see §17.2 — there is no overflow bin
// Adaptive stopping
AUTO_RUN_FLOOR_FIGHTS = 1_000
AUTO_RUN_MAX_FIGHTS = 100_000    // unexposed ceiling

// Versions — declared, bumped deliberately, independent axes
SCHEMA_VERSION = '1.0.0'         // shape of a BattleState
DB_VERSION = 1                   // IndexedDB stores and indexes only
BROADCAST_VERSION = 1            // the `v` on every BroadcastChannel message
// Version — injected at build time from package.json, never edited by hand
APP_VERSION = __APP_VERSION__

// Initial values the user then owns
DEFAULT_FIGHT_COUNT = 10_000     // manual runs only
FIGHT_COUNT_LADDER = [1_000, 10_000, 100_000]
DEFAULT_DEBOUNCE_MS = 400
DEFAULT_TARGET_HALF_WIDTH = 0.02 // auto-run precision, ±2 %
TARGET_PRECISION_LADDER = [0.05, 0.02, 0.01, 0.005]
DEFAULT_TIME_BUDGET_MS = 2_000   // exposed in seconds; 0 = no limit
DEFAULT_SHIELD_THRESHOLD = 5
DEFAULT_BREW_THRESHOLD = 3
DEFAULT_STRENGTH_THRESHOLD = 1
DEFAULT_ITEMS_POLICY = 'auto'
DEFAULT_LOCALE = 'de'
DEFAULT_TEXT_SIZE_PX = 16
```

**The three declared version numbers sit together to make visible that they are independent axes.**
`DB_VERSION` changes only when a store or index does; `SCHEMA_VERSION` only when the shape of a
battle state does; one bump does not reflexively drag the others along.

`APP_VERSION` is the **`package.json` version**, injected as a Vite `define` (`__APP_VERSION__`),
with **`<version>+dev` in development** so entries written while developing are recognisably not
releases. No git SHA.

The archer's stopping table and the rune-stone comparison **stay in `expectations`**: they are
arithmetic, not tuning.

---

## 4. The domain model (`domain`)

### 4.1 Static tables, never serialised

```ts
type HeroKind = 'warrior' | 'archer' | 'dwarf' | 'wizard'

interface HeroBoard {                  // HERO_BOARDS: Record<HeroKind, HeroBoard>
  dieCounts: [number, number, number]  // willpower bands 1–6, 7–13, 14–20
  rollsOneAtATime: boolean             // archer
  mayFlipOneDie: boolean               // wizard
  helmEffective: boolean               // false for archer and wizard — a warning, not a ban
}

interface DiceTable {
  die: 'd6' | 'black'
  counts: [number, number | null, number | null]   // null = no field on the display
}
```

Die counts per `GAME_RULES.md` §6: warrior 2/3/4, archer 3/4/5, dwarf 1/2/3, wizard a constant 1.

**The engine branches on capability predicates, never on `kind`.** `board.rollsOneAtATime`,
`board.mayFlipOneDie`, `board.helmEffective` — so the two dozen `if (kind === 'archer')` sites never
appear. Die-count rows are board facts and are **not user-editable**; a hero's dice change only by
moving him between willpower bands, which the willpower temporary modifier already does.

`kind` **is** the hero's identity; array position **is** the order. Each base hero appears at most
once, so a generated id would be a second identity to keep in sync for nothing. The index is
explicitly *not* identity — reordering must never repoint a decision-log entry. Consequence: per-hero
statistics are keyed by `kind` and are therefore **directly comparable across runs**, and the
drag-reorder list has a stable key for free.

`domain` also owns the creature presets, the legend-card strength tables (tower skral and dragon, by
difficulty × player count), and `DRAGON_CARDS` (§9.1).

### 4.2 Creatures — one shape, gor through dragon

No discriminated union: the union tempts a `kind: 'custom-boss'` widening, which is the boss
framework the map ruled out of scope. Two things carry the dragon:

- **The dice table dissolves "always 3 black dice".** Every creature has
  `dice: { die, counts: [n, n | null, n | null] }` — wardrak `black [1, 2, null]`, troll
  `d6 [2, 3, 3]`, dragon `black [3, 3, 3]`. The `null` **is** §9's "no field on the display".
- **`health.unit: 'willpower' | 'lives'`** is the whole of the dragon's difference. A separate
  `lossRule` field was drafted and dropped — derivable from `unit`.

A **custom creature is a creature with no preset behind it**: `presetKind: null`, plus a name and a
free-text note that every creature has. No second type.

**Presets are form fillers, not resolutions.** The state stores `strength`, `health` and `dice` as
plain resolved numbers; `presetKind` survives only as a **label** (the i18n name, and the dragon's
cards). Choosing a preset, or changing `difficulty` or the player count, **re-fills the fields**;
editing a field afterwards simply wins. This kills any `strengthOverride` layer — the number is the
field — and it resolves the collision between "if it can be computed it is not stored" and "the
engine holds no invariants": deriving would silently restring the dragon's strength mid-fight when
the hero list is edited.

### 4.3 The serialised battle state

**Configuration *is* a battle state with no holes.** A configuration draws its seed and PRNG state on
creation and shuffles the dragon stack immediately; it sits at `round: 0`, and `step()` on a round-0
state runs round 1. **`start(config)` does not exist.** `odds` calls `reseed(state, seed)` — a pure
function replacing seed and PRNG state and, iff `dragonCardsPinned` is false, re-drawing the card
order. Cost: configuring a battle you never run burns a seed, which is free.

```ts
type BattleMode = 'odds' | 'autopilot' | 'play'

interface BattleState {
  schemaVersion: string                // semver, one number
  seed: number                         // uint32, displayed base 36
  prngState: PrngState
  round: number                        // 0 = configured, never stepped
  outcome: 'creature-defeated' | 'heroes-defeated' | 'withdrawal' | 'aborted' | null
  dieTrainWaits: boolean               // play only; see §17.4
  heroes: HeroState[]                  // array order = rolling order; kind is identity
  allies: { thorald: boolean; dwarves: boolean }
  creature: CreatureState
  setup: SetupInputs                   // persisted; the engine never reads it
  policy: PolicySettings
}

interface HeroState {
  kind: HeroKind
  participating: boolean
  currentWillpower: number             // the persistent pool; effective WP is derived
  strength: number
  wpModifier: number                   // remaining buffer, cleared at the close of the round
  strModifier: number
  hours: number
  overtime: number
  retreatThreshold: number             // 0 = fight until knocked out
  items: {
    helm: boolean
    runeStones: boolean
    brewPortions: 0 | 1 | 2
    shieldUses: 0 | 1 | 2
    herbs: HerbToken[]
  }
  locks: { brew: boolean; shield: boolean }   // herb locks live on the token
}

interface HerbToken { bonus: 3 | 4; locked: boolean }

interface CreatureState {
  presetKind: CreaturePreset | null    // label only: i18n name + the dragon's cards
  name: string | null                  // custom name; null = the preset's translated name
  note: string
  strength: number
  health: { unit: 'willpower'; current: number } | { unit: 'lives' }   // see §17.3
  dice: DiceTable
  wpModifier: number
  strModifier: number
  dragonCards: CardId[]                // [] for a willpower creature; top of stack first
  dragonCardsPinned: boolean           // reseed reshuffles iff false
  cardWillpowerGain: number            // card 1's 4/3/2, preset-filled from player count
}

interface SetupInputs {                // inputs to form-filling, never to arithmetic
  difficulty: 'easy' | 'normal'
  playerCountOverride: number | null
}

interface PolicySettings {
  itemsPolicy: 'auto' | 'always' | 'never'
  shieldThreshold: number              // default 5
  brewThreshold: number                // default 3
  strengthThreshold: number            // default 1 — see §17.6
}
```

**The rule: if it can be computed from these fields, it is not stored.** Derived and therefore
absent: die-count rows, effective willpower and strength, the collective battle value, every
expectation, the effective player count, whether a creature is a dragon (`health.unit === 'lives'`),
the loss rule, and a `'lives'` creature's remaining lives (= `dragonCards.length`).

The battle **mode** is likewise not in the state — it is a property of the driver, and the live
record and history entries carry it separately.

### 4.4 Items

**The three depletables keep three different shapes** — `brewPortions: 0 | 1 | 2`,
`shieldUses: 0 | 1 | 2`, `herbs: HerbToken[]`. Brew and shield look alike and were deliberately
**not** unified into a `uses` counter: a brew portion is spent per doubling, a shield use does one
job per round. Unifying invites code that treats them interchangeably at exactly the point they
diverge. `helm: boolean` and `runeStones: boolean` are permanent and never spent.

**Herb tokens live on the hero.** Exactly three exist in the game — one +3 and two +4 — each usable
once, each either unassigned or held by exactly one hero, each adding to the holder's **strength**
(never his die value, so never doubled by a brew, never touched by the helm or the flip). At most one
per hero per round. A token has **no id**: the two +4s are interchangeable, so a decision-log entry
referencing hero + bonus is unambiguous. A group-level token store would make "two +3 herbs"
unrepresentable rather than merely invalid, but it would put a hero's items in two places; uniqueness
is a validation warning instead.

**Item uses are per battle. Nothing replenishes them but dragon card 3. Items never change hands
during a fight** — so there is **no item-transfer decision point**.

**Item locks are per hero, per item kind, rendered beside the item.** Two booleans on the hero
(`brew`, `shield`) plus a `locked` flag **per herb token** — the three tokens are worth different
amounts and you save the +4 while spending the +3. A token is held by at most one hero, so a
per-token lock stays equivalent to per-hero-per-kind. Locks bind the **auto-policy only**; `play`
ignores them entirely. `itemsPolicy: 'never'` is defined as **equivalent to every lock set**. Locks
beat `itemsPolicy`, **including `always`** — a lock is the user naming a specific hero's specific
item, and a global setting overriding a specific one is backwards. Exactly one place in the app makes
a lock a *preference* rather than a veto: §9.6's forced item branch.

### 4.5 Allies

`allies: { thorald: boolean; dwarves: boolean }` sits on the **battle state with no hero
association at all**. Each adds **+4 to the group's collective battle value**, never to a hero's
strength track — attaching an ally to a hero who does not matter to the arithmetic is a display that
lies. The bonus is **unconditional**: it stands as long as any hero is still fighting, and a
knock-out or a retreat cannot take it away. At most one of each; neither is ever lost.

Validation dividend: with allies off the hero record, a hero's strength exceeds 14 only by a **herb**
bonus, mid-round, so the 1–14 check on configured strength has exactly one documented exception.

### 4.6 Seeds

A run carries one **run seed**; each fight's seed is `deriveFightSeed(runSeed, i)`. One hash call per
fight buys the ability to hand **any single fight** to `play` as a live battle — the affordance that
makes "0.3 % of fights did not terminate" actionable rather than merely reported. A single continuous
stream would make an individual fight reachable only by replay, which the engine explicitly refuses
to support. The seed is a **uint32, displayed base 36**, short enough to write on paper. It is drawn
from `Math.random()` when a battle is configured.

### 4.7 The decision-point vocabulary

**18 decision points**, a `DecisionPointId` union, adopted verbatim:

`DP-RETREAT`, `DP-OVERTIME`, `DP-RUNESTONE`, `DP-ARCHER-STOP`, `DP-WIZARD-FLIP`, `DP-BREW`,
`DP-HERB`, `DP-SHIELD`, `DP-CARD`.

That is nine ids; the count of 18 is the catalogue's count of distinct *decisions* including the ten
dragon-card decisions that `DP-CARD` now merges. History: 20 (catalogue) → 19 (`DP-HELM-SUM`
deleted, the helm resolves arithmetically) → 18 (`DP-CARD-OPTION` and the never-created
`DP-SHIELD-CARD` merged into `DP-CARD`).

---

## 5. The engine (`battle`, `rng`, `dice`, `expectations`)

### 5.1 The resumption mechanism

**One synchronous generator that suspends by returning.** The round is written as the nested loops
`GAME_RULES.md` §1.1 actually describes — per hero, per die, flip after every kept die — inside a
generator. A plain-data snapshot of the whole battle state, PRNG state included, is taken at each
round boundary.

```ts
step(state: BattleState, answer?: Answer): StepResult

type StepResult =
  | { kind: 'done'; state: BattleState }
  | { kind: 'ready'; state: BattleState }
  | { kind: 'awaiting'; state: BattleState; at: DecisionPoint }
```

**The engine is never `async`.** There is no provider interface it awaits — **the engine asks by
returning**, and who answers is the driver's business. Every engine test is a synchronous loop over a
scripted answer list.

Rejected: an explicit cursor state machine (turns the rules' control flow into cursor arithmetic, the
easiest place to misread §7) and full replay from `seed + decision log` (makes the log a load-bearing
format hostage to every engine change).

**One code path. No fused `odds` fast path, permanently.** Measured: one suspension costs 16.5 ns
over a direct call, 19.7 ns with the `step()` union, which is **3.7 % of a contested run on a
phone** — inside the run-to-run spread. A second implementation of the rules cannot pay for itself
out of 3.7 %, so the refusal is final and **the differential test that was named as its price of
admission is never owed**. The `step()` union itself costs nothing (2.4 % *under* baseline on the
phone; noise).

**A thin driver (~20 lines) loops `step` and routes each suspension to either `policy` or the UI.
That driver is the only place the three modes differ.**

### 5.2 Snapshots and replay

- **`autopilot` and `play` keep a plain snapshot at every round boundary.** They are the step-back
  mechanism and they are persisted untrimmed, so step-back survives a reload.
- **`odds` keeps no round snapshots.** Measured at **+18.7 % on a phone** (26.6 k deep copies), and
  the ruling does not rest on that figure: nobody can step back in `odds` and no fight of a
  10 000-fight run is ever resumed, so it is paying for a capability the mode does not have. At
  desktop's +3.7 % it would still come off.
- **Within-round replay.** A round is **recomputed from its round-start snapshot plus its ordered
  answers** whenever one of them changes, never mutated in place. Recomputation is deterministic, so
  the PRNG stream stays aligned and nothing has to be un-rolled. This is what makes `play`'s "see the
  dice, then decide" legal (§10.3): tapping *roll the black die instead* on the dwarf's row after his
  three d6 have landed simply recomputes his row with one large black die, and a retroactive archer
  stop makes his later dice cease to exist.
- **Config events are replayed in position**, not retroactively to round start: a mid-round edit
  never reaches back to dice already rolled. The retroactive reading is served by *step back a round*,
  not by a second mechanism.

**Persisted live state** = every round snapshot + the answers given so far this round + the full
decision log. A reload replays at most one round, deterministically.

### 5.3 No invariants outside the state object

**An explicit design rule.** Hand `step` any state, edited mid-battle or not, and it plays on:
willpower, strength, item uses and hours are all legitimately editable at the table, each landing as
a **config event** in the log. This **forbids memoising anything across `step` calls** — free to
decide now, effectively impossible to retrofit once something has been cached.

`expectations` is exempt and *must* memoise (§7.7): it is a pure function of a row shape, not of
battle state.

### 5.4 The round loop

Yield ordering per round, with `GAME_RULES.md` §1.1 as the rules source. `—` marks a step with no
decision. Hero iteration always follows hero order.

```
ROUND N
  R1  for each participating hero, in hero order:
        R1a YIELD DP-RETREAT     stay or leave                         [§2]
            — effective willpower ≤ 0 here is a LEAVE, not a knock-out (§5.6)
        R1b — if hours remain: spend one hour
            else YIELD DP-OVERTIME   pay 2 WP or withdraw              [§3]
            (illegal if effective WP ≤ 2 or no overtime left → forced withdrawal)
  R2  — if no participating hero remains: BATTLE ENDS = withdrawal

  R3  for each participating hero, in hero order:
        R3a YIELD DP-RUNESTONE   per rune-stone carrier, per round, blind   [§7]
        R3b — determine dice count from his EFFECTIVE willpower row     [§6]
        R3c for each of his dice, one at a time:
              — roll the die
              if hero is the archer and this is NOT the last die of his row:
                YIELD DP-ARCHER-STOP                                    [§6.3]
              YIELD DP-WIZARD-FLIP   on a die the archer has KEPT       [§6.4]
        R3d — resolve his die value: max(highest single, best identical sum if helm)
        R3e YIELD DP-BREW        doubles the highest single; forfeits the helm sum [§7]
        R3f YIELD DP-HERB        which token, if any; adds to STRENGTH  [§7]

  R4  — creature rolls all dice for its effective willpower row; highest die, or the
        sum of identical dice when larger; plus its strength                [§1.3, §9]
  R5  — collective battle value = Σ participating heroes' (strength + strModifier)
        + each of their die values + herb bonuses + ally bonus; compare with the
        creature's                                                          [§1.2, §8]

  --- if health.unit === 'willpower' ---
  R5b YIELD DP-SHIELD            per hero who would take a loss, in hero order [§7.1]
  R6  — apply the willpower loss: the creature loses the difference, or EVERY
        unshielded participating hero loses the full difference (not shared out) [§1.4]
  R7  — knock-outs: every hero at current willpower 0 leaves, loses 1 strength
        (floor 1), is restored to 3 WP; cannot rejoin                       [§4]
  R8  — creature death check: willpower ≤ 0

  --- if health.unit === 'lives' (dragon) ---
  R5b, R6, R7, R8 are SKIPPED. No willpower is applied to either side; only the
  SIGN of the difference is used.                                       [§1 correction 8]
  R9  — turn the top card face up; select the section matching the round's outcome
        YIELD DP-CARD            once per card resolution, ALWAYS            [§12.1]
        — apply the effect (if not shielded)
        — remove the card on a hero win (that removal IS the life lost),
          otherwise send it to the bottom of the stack
  R10 — re-check knock-outs caused by card effects (load-bearing: a card CAN
        knock a hero out, and only on a round the heroes won)

  RCLOSE — clear every temporary modifier (hero and creature, strength and willpower)
  R11 — end conditions: creature dead → creature-defeated; every participating hero
        knocked out → heroes-defeated; nobody left for any other reason → withdrawal;
        round === SAFETY_ROUND_LIMIT → aborted.  Otherwise ROUND N+1.
```

Ordering facts that are easy to get wrong and are load-bearing:

- **The archer's stop decision precedes the wizard's flip.** The wizard is offered a flip only on a
  die the archer has *kept*, which dissolves the "flip an intermediate die" question entirely.
- **The wizard may flip any one of that hero's rolled dice**, not only the one that currently counts.
  With a helm, 4/3/3 has a helm value of 6, and flipping the 4 to a 3 makes it 9. There is never more
  than one wizard.
- **A rune-stone archer has no stop decision** (one large black die, rolled once, kept) and a
  rune-stone carrier forfeits helm sums (one die is never identical dice).
- **The shield is reactive**, at `R5b`, after the loss is known — the one hindsight decision in a
  battle round. It protects **only its raiser**; two carriers may each spend a use in the same round;
  it resolves **before** knock-out is evaluated, so it can save a hero. **`DP-SHIELD` never fires in
  a dragon fight.**
- **The helm never yields.** It resolves arithmetically as `max(highest single, best identical sum)`,
  because declining the helm sum while also declining the brew is strictly dominated. Helm and brew
  stay mutually exclusive and `DP-BREW` carries the whole trade-off, on a fully-known roll: with a
  helm and 4/3/3, drinking gives 2 × 4 = 8 against the helm's 6.
- **Leaving is pre-round only** (`R1a`), before any hour is paid and before any die. The hour is
  consumed at round start and **not refunded on knock-out**; a hero who leaves at `R1a` **pays no
  hour**. "Participating" is decided at `R1a` and unchanged for the rest of the round.

### 5.5 The outcome taxonomy

Four outcomes: `creature-defeated`, `heroes-defeated`, `withdrawal`, `aborted`. **The runaway guard
lives inside the engine** and returns `aborted` alongside the other three — a driver-level abort would
make non-terminating fights invisible to the aggregator. `SAFETY_ROUND_LIMIT = 20`: a legitimate
battle cannot exceed ~10 rounds (7 hours + 3 overtime), so 20 is generous headroom, and a run that
aborts would otherwise spend 500× the work discovering what 20 rounds already proved.

Measured: real fights run **1–6 rounds**, the dragon is the longest realistic case at **5.85**, and
`aborted` reads **0.0 %** on every measured workload including a deliberately-built stalemate
(3.11 rounds — knock-outs end fights early). The round limit is approached but rarely hit.

### 5.6 Temporary modifiers

A free signed integer on each hero's **and the creature's** strength and willpower, on top of the
permanent values, cleared at the **close** of every battle round.

- **The willpower modifier moves the die-count row.** *Everything* in the round reads **effective
  willpower** — die row, loss absorbed, knock-out test. This is unambiguous because the buffer is only
  spent at the loss step, after every die has landed, so effective willpower is constant across a
  round's rolls. `CONTEXT.md` therefore separates **current willpower** (the persistent pool) from
  **effective willpower** (pool + remaining modifier).
- **The willpower modifier is a buffer.** A round's loss eats the modifier before current willpower;
  whatever is left **evaporates**. Writing the survivor back was rejected: it would make a
  "temporary" modifier a permanent willpower edit whenever the round went well, and the config
  surface already offers direct willpower editing.
- **Cleared at `RCLOSE`** — after any dragon card has resolved and after the knock-out re-check — so
  a card's loss can still eat it. One clearing step, no dragon special case. In a dragon fight the
  buffer reaches the card **completely unspent every round**, because there is no round willpower loss
  to eat it first.
- **Effective willpower ≤ 0 at round start is a *leave*, not a knock-out.** The hero does not join at
  `R1a`: no hour, no strength point, **not** restored to 3. Consequence: a group emptied this way ends
  in **withdrawal**, not *heroes defeated*.
- **Identical semantics in all three modes: the next round only** — in `odds`, round 1 of every
  simulated battle. It is part of the serialised state; setting it is a **config event**, never a
  decision point. The control must read "this round only".

### 5.7 Which willpower each step reads

| Step | Reads |
| --- | --- |
| die-count row | **effective** |
| target ranking ("the hero with the least willpower") | **effective** |
| card 3's eligibility test (*below 14 / below 10*) | **current** (the raise sets a permanent value) |
| applying a willpower loss | **effective** — the buffer is depleted first, then current |
| knock-out test | **current === 0** |
| retreat threshold, overtime legality | **effective** |

So a hero at current 12 with a +3 buffer still qualifies for the raise to 14, while a hero at current
2 with a +3 buffer absorbs a 4-point card loss down to current 1 and is **not** knocked out.

### 5.8 The decision log

```ts
interface LogEntry {
  round: number
  id: DecisionPointId
  answerer: 'auto' | 'human'
  answer: Answer
  options: LegalOption[]            // what was legal at that moment
  rationale: Rationale              // a tagged union, one variant per decision point
}
```

**The rationale is structured, never a pre-formatted sentence**, because it renders in German and
English. For the auto-policy it is its reasoning; for a human it is simply `human`. This makes the
"why did it drink the brew" panel a feature rather than a debug dump.

| decision point | rationale carries |
| --- | --- |
| `DP-RETREAT` | effective willpower, overtime cost looked through, threshold |
| `DP-OVERTIME` | hours left, overtime left, willpower after the cost |
| `DP-RUNESTONE` | black-die expectation vs the hero's row expectation |
| `DP-ARCHER-STOP` | the die, dice remaining, the stopping value it was tested against |
| `DP-WIZARD-FLIP` | gain of this flip, best gain still expected, where that best gain sits |
| `DP-BREW` | doubled value, helm-sum alternative, gain, `brewThreshold` |
| `DP-HERB` | token spent, shortfall it closed, tokens retained |
| `DP-SHIELD` | loss prevented, whether it was a knock-out, `shieldThreshold` |
| `DP-CARD` | the section, what was blocked or taken, the allocation, which threshold fired |
| gap-test refusals | projected group value, creature's expected value, shortfall, why nothing was spent |

**The refusal row matters: "why did it *not* drink" is the harder question and the policy must be
able to answer it.** Config events and item losses are also recorded. **`odds` writes no log at
all** (measured cost when on: +1.4 %, 34.2 entries per fight contested, 84.4 dragon).

**Replay from `seed + decision log` is not a supported operation.** History entries carry the full
state snapshot, so a saved battle never depends on old log entries lining up with a new engine.

### 5.9 Versioning and the lenient reader

**One semver `schemaVersion`.** It covers both "can this be read" and "does this engine still play it
the same way"; two numbers means two compatibility matrices and a tie-break rule for a distinction
the user cannot act on.

- **Minor** = additive (a new optional field, a new decision-point type) — restored silently.
- **Major** = a field removed, renamed or given new meaning — the reader loads what it understands,
  drops what it does not, defaults what is missing, and marks the entry with a warning **naming what
  was dropped** ("the shield state in this entry is from an older version and was ignored", never a
  bare triangle).
- **Loading never fails.** History entries are resumable, not merely viewable, so the persisted format
  is load-bearing; that is all the backwards compatibility it gets.
- **The reader is symmetric** — it must read *newer* data too, because two tabs may run different
  versions. Unknown fields are dropped and named in both directions. One asymmetry survives
  deliberately: a **higher major `schemaVersion` loads read-only** (viewable, not resumable, "saved by
  a newer version (1.3); reload to resume it"), because resuming a fight whose shield state this build
  cannot represent would *corrupt* a battle rather than merely degrade a view. A higher **minor**
  resumes normally, which is exactly what "minor = additive" buys.

Known coercions the reader owes: `dragonCards` missing or `null` → `[]` with a warning.

### 5.10 `rng`, `dice`, `expectations`

- **`rng`** — seeded PRNG as plain serialisable state, `next(state) → [value, state]`. No hidden
  mutation, no global. **The only PRNG consumers in the whole application are the dice and the
  dragon-card shuffle.** No policy anywhere draws randomness.
- **`dice`** — rolling a willpower row and resolving a hero's die value:
  `max(highest single, best identical sum)` with the helm, the brew doubling, the wizard's flip. All
  of §7's fiddly arithmetic in one place, kept **separate from `battle`** precisely because it is
  where the rules are most easily misread and it must be testable alone.
- **`expectations`** — exact expected-value maths by enumeration. Pure, and **memoised at module
  level, keyed by (die type, dice count, helm)**. Measured **×21.3 per fight without it** at a
  **99.2 % hit rate** over **321 bounded row shapes** (16.4 M hits to 135 k misses). The cache is
  bounded by row shapes, not by fights, so it is free of the mid-battle-edit hazard that forbids
  memoising inside the engine. A build-time generated table was rejected: a build step and a second
  source of truth for numbers a test can assert directly.

  Asserted values (all verified on two devices): archer optimal stopping
  **3.500 / 4.250 / 4.667 / 4.944 / 5.130**, large black die **8.667**, two black dice with sums
  **12.222**, helm with three d6 **6.306**.

### 5.11 The public surface

`engine/index.ts` exports: the types, `HERO_BOARDS`, the presets, `DRAGON_CARDS`, `step`, `reseed`,
`deriveFightSeed`, `validate`, `expectations`, and the derived readers (effective willpower, die-count
row, **battle value so far**). `battle` and `policy` internals stay unreachable.

**`reseed(state, seed)` must return a deep, independent copy.** One function owns "a fresh fight from
this configuration", so there is no second path that could forget a nested field and let fight 4 000
inherit fight 3 999's item uses.

---

## 6. Validation (`validate`)

A **separate module**, pure, UI-facing, imported by neither the engine nor the worker. **Plain
`number` everywhere, no branded types** — branding fights two settled rules at once (every field is
editable mid-battle, and the reader must never fail to load; a parse that can reject is precisely what
a lenient reader forbids).

```ts
interface Issue {
  severity: 'error' | 'warning'
  code: string
  params: Record<string, unknown>
  target:
    | { kind: 'hero'; hero: HeroKind; field: string }
    | { kind: 'creature'; field: string }
    | { kind: 'group'; field: string }
}
```

A **structured target, not a stringly-typed path** — a path is unchecked against the state shape and
has to be parsed back apart by the renderer. `code` + `params` go through the i18n catalogue:
**no issue ever carries a message**, which is what "no hard-coded user-facing strings" means here.

**Validation runs on every state change, not on submit.** It is a pure function over a small object;
keeping the issue list in derived state is what makes a warning appear beside a field *as you type*.

**Errors block the Run button. Warnings block nothing** — not running, not loading a history entry.

- **Error**: no participating hero; a creature already at 0 health in a round-0 state; a creature
  willpower with no dice row for its die (the engine has nothing to roll); a dragon, until ticket 21
  teaches the engine its cards.
- **Warning**: strength off 1–14; willpower off 1–20; a creature strength with no field on the
  display (a *refusal* would be wrong — custom creatures and unmodelled legend variants are real);
  duplicate cards in a dragon stack (tolerated for the reader's sake, never generated); two +3 herb
  tokens; an **inert item**.

**Inert combinations are offered in the UI and warned about, never hidden.** The reason is a rules
fact the document now states: **carrying an item that does nothing for its bearer is legal**, because
items pass between heroes outside a fight and someone has to carry them. So an archer *may* be
configured with a helm; the warning reads "no effect for this hero", a distinct code from an invalid
value. This is categorically different from a **second Prince Thorald**, which is a token that does
not exist and stays structurally unrepresentable (the ally is a boolean).

**The engine honours whatever the state says**, including the archer's helm, which it simply never
reads. **The policy must check effect, not configuration**: it reads
`HERO_BOARDS[kind].helmEffective`, never `items.helm` alone.

---

## 7. The auto-policy (`policy`)

A pure function `(decisionPoint, state) → answer + rationale`. **The engine does not import it.**
Every rule below is an **assumption of this application, never a rule of the game**, and every one is
stated in the UI (§13.6).

### 7.1 The archer — exact optimal stopping

Backward induction, computed in `expectations`:

| dice still to roll, current one included | expected value under optimal play | keep the current die at |
| --- | --- | --- |
| 1 (forced) | 3.500 | anything |
| 2 | 4.250 | ≥ 4 |
| 3 | 4.667 | ≥ 5 |
| 4 | 4.944 | ≥ 5 |
| 5 | 5.130 | ≥ 5 |

On a 5-die row the archer rolls past everything below 5 until one die is left, then keeps at 4+. This
**replaces** the naive "stop at the die's expected value" rule, which ignores how many dice remain —
where the archer's whole value lives. The two differ at exactly one place: the naive rule stops on a 4
with three or four dice still to come.

**The archer does not know about the wizard.** A 1 is worth 6 to an unused flip, but the stop decision
precedes the flip, and betting the archer's die on a flip he is not promised couples the two policies
for a gain that is not there. Labelled assumption.

### 7.2 The wizard

1. **Gain is measured on the hero's final die value, not on the die.** Flipping a warrior's first die
   from 1 to 6 gains nothing if his other two dice show a 6. The gain is
   `E[hero's final die value | flipped] − E[… | not flipped]`, taken over that hero's dice still to
   roll, **helm sums and archer stopping included**.
2. **The threshold spans every remaining flip opportunity this round** — the rest of *this* hero's
   dice first, then each later hero's whole roll. Flip when the current gain ≥ the best expected gain
   still available.

Both halves are exact enumerations over at most five dice.

### 7.3 `itemsPolicy: auto` — the projection and what it aims at

**Projected group value** = `Σ (strength + strModifier) over participating heroes + ally bonus +
resolved die values + herb bonuses already spent + E[die value] for heroes not yet rolled`, against
the creature's `strength + strModifier + E[die value]`. Both exact.

**The target is `≥`, not `>`** — an equal battle value is a draw and nobody loses willpower.

**Spend only what closes the gap.** Burning the group's consumables on a round it loses anyway is
wrong; items keep their value for a winnable round. **One carve-out**: spend anyway when the projected
shortfall would knock a participating hero out, since the shield may not be there to catch it.

Rejected: spending into an unclosable gap for the loss-reduction it buys. That argument is real but
already served by the shield's reactive rule, which prices the actual loss rather than an expected one.

### 7.4 Brew, herb, shield

- **`brewThreshold`, default 3.** Drink only when doubling gains ≥ 3 over the alternative — the helm
  sum for an effective helm carrier, the plain highest single die otherwise. A brew spent for +1 is a
  brew wasted.
- **No herb threshold.** The bonus is fixed and lands on strength, so a worth-it test is meaningless;
  whether to spend at all is §7.3's gap test. The choice is **which token: spend the smallest token
  that closes the gap**, so a 3-point shortfall eats the +3 and keeps a +4. Spend none if the gap needs
  more than the hero can supply. The two +4s are interchangeable.
- **Shield**: raise when the hit would knock the hero out, **or** when it costs at least
  `shieldThreshold` (default 5) willpower. Per hero, in hero order, evaluated against **effective**
  willpower so the buffer counts before the knock-out test. Deliberately **not** added: hoarding the
  second use, or lookahead about the creature being nearly dead — that cleverness makes the decision
  log unexplainable.

### 7.5 Retreat and overtime

- **`retreatThreshold`, per hero, default 0 = never.** Compared against **effective** willpower at
  `R1a`, and it **looks through the overtime cost it is about to pay**:
  `effectiveWillpower − (overtime due ? 2 : 0) ≤ threshold` → leave. Without this, a hero at 3 with
  `retreat = 2` stays, pays 2, and enters the round at 1 — not the threshold the user set.
- **Overtime: always taken when legal**, withdraw when it is not. The auto-policy has no reason to
  decline; `retreatThreshold` is the knob for that.

### 7.6 The rune stones — degenerate, implemented as the comparison

Exact expected die value per row against the large black die's **8.667**:

| row | plain (highest single) | with helm (best identical sum) |
| --- | --- | --- |
| 1 die (wizard) | 3.500 | 3.500 |
| 2 dice | 4.472 | 5.056 |
| 3 dice | 4.958 | 6.306 |
| 4 dice (warrior, top band) | 5.245 | **7.528** |
| 5 dice | 5.431 | 8.754 |
| archer 3 / 4 / 5 dice under optimal stopping | 4.667 / 4.944 / 5.130 | — (§7 bars him from the helm) |

**No row a hero can actually field reaches 8.667.** The only row that beats it needs five dice *and* a
helm — the archer's row, and the rules bar him from the helm. The black die also dominates on
distribution up to a needed value of 12: it can never roll below 6, where four plain dice fall short
of 6 nearly half the time.

**So the carrier always rolls the black die, every band, every round.** Implemented as the
*comparison*, not as a constant, **with a test asserting it comes out black for every shipped row** —
so the assumption becomes visible the moment a row changes.

Recorded and not acted on: needing ≥ 13 from a single hero, a helm warrior has a 3.3 % chance and the
black die none. A gap-aware variant was rejected — it buys a tail in rounds already lost, and would
make the rune stone the only policy reading the group's gap at `R3a`, before anyone has rolled. `play`
offers the genuine choice.

### 7.7 Allocation is greedy in hero order — a stated bias

Items are decided inside each hero's own roll window (`R3e`/`R3f`) and §13 forbids waiting, so hero 1
tests the gap knowing only *expectations* for heroes 2–4. If he closes it with his brew, hero 4's
cheaper herb is never consulted. A group-optimal allocation needs hindsight the rules refuse.

Accepted as an assumption, **with its consequence named: heroes early in the hero order burn
consumables first.** The user controls hero order, so this is load-bearing and **must be said out loud
where hero order is set** (§13.4), not buried in a spec.

### 7.8 Tie-breaks: deterministic, no PRNG draws at all

**Every tie in every decision point breaks by hero order**, the card policies included. Ties are rare
and cosmetic, and each PRNG draw is a stream position that must line up when a battle is restored
mid-fight. The dice and the card shuffle are the only draws in the application.

### 7.9 `itemsPolicy`

| `itemsPolicy` | meaning |
| --- | --- |
| `auto` (default) | §7.3's gap test |
| `always` | spend at the first legal opportunity **where the item gains anything at all** — the brew still needs ≥ 1 over the helm fallback, the shield still needs a non-zero loss to prevent; `brewThreshold` and `shieldThreshold` are ignored |
| `never` | equivalent to every lock set |

`always` is a "what if we burn everything" instrument, not a licence to spend a use for zero gain. The
helm and the rune stones are permanent and no lock touches them.

### 7.10 The knob inventory

**Configurable**: `retreatThreshold` (per hero, 0), `itemsPolicy` (`auto`), `shieldThreshold` (5),
`brewThreshold` (3), `strengthThreshold` (1), and the item locks (per hero for brew and shield, per
token for herbs).

**Fixed, labelled as assumptions, not tunable**: the archer's stopping table; the wizard's flip
threshold; the rune-stone answer; the herb's smallest-sufficient-token rule; the greedy hero-order
allocation with its early-hero bias; overtime-always; hero-order tie-breaks throughout; and every
card policy of §9.6.

**In `play` every configurable one is inert and hidden — the human *is* the policy.**

---

## 8. Statistics (`stats`)

**Win chance is the app; everything else is supporting detail.**

### 8.1 The numbers

1. **Four outcome shares, summing to 100 %**: `creature defeated`, `heroes defeated`, `withdrawal`,
   `aborted`. **Win chance is strictly `creature defeated`.** *Heroes defeated* and *withdrawal* are
   **never** summed into a single "loss": a withdrawal leaves every hero alive with his strength
   intact, and conflating the two would misinform the exact decision this app exists to support.
   **`aborted` is different in kind** — it says the configuration does not terminate, not that the
   fight went badly — so it renders as a **warning row shown only when non-zero, above the win
   chance**, because it invalidates everything below it.
2. **Three numbers per hero**:
   - **Knock-out chance** — the primary per-hero number.
   - **Expected willpower left, conditional on not being knocked out** — with the condition **in the
     label on screen**, not in a footnote.
   - **Expected strength loss** = `P(knock-out)`, floored to 0 for a hero already at 1 strength. A
     knock-out costs a strength point that never returns inside this app's scope, and it is the most
     decision-relevant cost of a fight.

   Rejected: **unconditional willpower left** (averages two incompatible worlds into a mean describing
   neither, and lets a hero who started at 2 "gain" willpower by being knocked out) and **expected
   willpower *loss*** (undefined across a knock-out, which is not a loss of *n* willpower but a
   knock-out plus a restoration to 3).
3. **Round-count histogram**, bins 1…20 (§17.2). "Is this a three-round fight or an eighteen-round
   grind?" is a question the means cannot answer and that drives a *configuration* decision — hours and
   overtime. The **ending-willpower distribution is not reported**: four distributions of 21 bins
   answering a question knock-out chance already answers.
4. **Chance of losing at least one item** — group-level, no distinction between one item and several,
   **dragon fights only**, since card 2 is the only thing in the game that can take an item.

**`autopilot`'s "expected remaining rounds" is not a second statistic.** An `autopilot` run starts from
the live state, so its round-count distribution **is** the remaining-round distribution by
construction. One accumulator, one histogram, one mean-with-interval; `odds` labels it *rounds to
resolve*, `autopilot` labels it *rounds remaining*. No second code path.

### 8.2 Intervals

- **Wilson score interval at 95 % for every proportion** — win chance, all four shares, every per-hero
  knock-out chance, the item-loss chance. Wald is wrong precisely where this app spends its time: win
  chances near 0 % and 100 % are the common case and are where Wald produces intervals crossing the
  bounds.
- **For the conditional mean, a normal interval `mean ± 1.96·s/√n` off a Welford accumulator.**
- **The trap: that mean's `n` is the *survived-fight* count**, which collapses toward zero exactly when
  knock-out chance is high. **`n < MIN_SAMPLES_FOR_MEAN` (30) renders the number as `—`**, never as a
  mean with a meaningless interval.
- **Rendered as the number with a small `± half-width` beside it**, never as a `[lo, hi]` bracket pair:
  brackets double the digits on screen and read as a range of *outcomes* rather than a statement of
  *precision*.
- **One decimal place throughout** — percentages, willpower means and mean rounds alike; histogram
  counts are integers. The instinct to round to whole percentage points is wrong here: the held run
  seed (§11.7) makes consecutive configurations differ **only** by the change, and under common random
  numbers a genuine 0.3 pp effect is real and visible. **The interval communicates precision; the
  digits communicate the comparison.**

### 8.3 The estimate / expectation split

`CONTEXT.md` separates an **expectation** (exact, by enumeration, from `expectations` — never carries
an interval) from an **estimate** (sampled, produced by `stats` — **always** carries one).
**The interval's presence is the visible marker of which kind a number is, so it may never be omitted
for tidiness.** Confidence intervals appear on **every** reported number, not only the headline.

### 8.4 Example fights

The accumulator keeps **the fight index of the first fight it sees in each of the four outcome
classes** — four integers, no payload growth. Any fight is reproducible from `runSeed + index`, so this
buys "open an example win / wipe / withdrawal" and, most valuably, **"open an aborted fight"**, which
turns the `aborted` warning from an unactionable number into a debuggable one. Anything more selective
would need per-fight data the worker protocol rules out.

### 8.5 The aggregate payload

Four outcome shares, the per-hero triples, the item-loss count, Wilson/Welford accumulator state, the
histogram bins, and the four example-fight indices. **Numbers only** — nothing is formatted in the
worker; i18n stays main-thread.

### 8.6 Presentation — three tiers

- **Tier 1: win chance alone**, at display size, with its `±`. The single actionable number.
- **Tier 2**, one quiet row: the outcome shares and mean rounds.
- **Tier 2 renders as bars**, not as a row of figures: one bar per share, the win chance in moss and
  the other three in the neutral rule colour — `heroes defeated` and `withdrawal` are never summed
  (§8.1), and the shared non-win colour is how the bars say "these are two different losses" without
  merging them. Every bar prints its own percentage and interval beside it; colour is never the only
  channel (§13.10).
- **Tier 3**: the per-hero table (hero, knock-out chance, willpower left if not knocked out, strength
  loss), the item-loss chance where it applies, and the round histogram. The table is open by default
  at ≥1000 px and collapsed on narrow screens; the histogram is **open by default everywhere**
  *(amended after ticket 14; it was previously collapsed everywhere — a shape nobody opens answers
  nothing, and "three-round fight or eighteen-round grind" is a question the means cannot answer at
  all)* and shows **7 bins (1…6, `7+`) with a *Show all 20* toggle** that stays off by default.
- The **`aborted` warning**, when it fires, sits **above tier 1**.

### 8.7 The win-chance trace

One win-chance reading per round — the estimate from the run that finished at that round boundary —
carried on the live state and drawn as a **sparkline under tier 1**. Roughly ten points per battle.

**All three modes, or rather both modes that have rounds.** `play` keeps a trace on exactly the same
terms as `autopilot`; only `odds`, which has no rounds of its own, leaves it empty. The rail behaves
identically in all modes (§10.9), the estimate is computed by the same auto-run either way, and
[Statistics](../andor-simulator/issues/06-statistics-and-reporting.md) ruling 10's argument for the trace — the mode
re-reports every round while showing only the *current* number — is true of `play` verbatim.

**A round contributes a point only when a run actually completed at that boundary**; superseded and
user-stopped runs record nothing, so the trace has gaps and must be drawn as **points against round
number**, never as a dense series. **Completed is the only distinction**: a **manual run** contributes
a point exactly as an auto-run does. Without that, switching auto-runs off (§12) — the setting that
exists for the device where a dragon auto-run cannot keep up — would leave that user a permanently
empty chart, on the device where the trace is most informative.

**The trace is keyed by round, not appended to.** At most one point per round; a completed run at
round `r` writes point `r`, replacing any existing one, and **stepping back to round `r` drops every
point with `round > r`.** The intent: *the trace is the win-chance reading for each round of the line
of play currently on the sheet.* This deliberately differs from §10.10, where the log **records** a
rewind rather than erasing the round — the log is a time-ordered list in which a rewind is an event,
while the trace is a chart against round number, where an abandoned round has nowhere to live and
would be plotted ahead of the current position, reading as the future.

**Round 0 is a point**: the configured position, before any round is fought. It is the baseline the
whole story is measured from — without it a two-round fight shows two points and no *we started here*
— and it is the same number `odds` reports for that configuration, which is what makes a saved entry
continuous with the mode that only ever reports it. Point `r` is the reading for the position after
`r` completed rounds. Stepping back to round 0 leaves exactly the baseline point.

**A mode switch mid-fight does not start a new trace.** One battle, one trace, undifferentiated, and
**`TracePoint` gains no `mode` tag**. Every point is produced by the same auto-run with the auto-policy
as the provider for the simulated future; the mode decides who answered the *past* rounds, and those
are already baked into the state the run started from — so a point measures **the position, not the
player**. Provenance is not lost: §5.8's `LogEntry` carries `answerer: 'auto' | 'human'` on every
decision, so a marker at the handover is derivable from the log if it is ever wanted. It is not built
— the sparkline already encodes precision by dot weight, and a second visual language on ten dots does
not earn its place.

**Rendered from two points onward**; below that the space collapses entirely rather than showing an
empty axis. With the round-0 point, that means the sparkline appears once round 1 completes.

**Each point stores its own half-width**, because adaptive stopping (§12) means points differ in
precision and a `budget`-stopped point may be much vaguer than its neighbours. A sparkline silently
mixing ±0.4 % and ±6 % is exactly the "presented as though it were an expectation" failure the
estimate/expectation split exists to prevent. Rendering: a dot sized or shaded by its width.
Discarding imprecise points instead was rejected — it reintroduces gaps precisely on the slow devices
where the trace is most informative.

One `?` help modal covers it: what the dots are, and why some are heavier than others.

**Non-visually it is one `role="img"` with a generated label**, not a data table: *"Gewinnchance über 4
Runden: 62 %, 55 %, 41 %, aktuell 38 %."* Ten dots of supporting detail under a win chance that is
already text immediately above them do not earn a table. **Precision appears in the label only by
exception** — appended when some point's half-width exceeds the auto-run's target precision, because on
an ordinary run every dot has near enough the same weight and saying so ten times is noise; the `?`
modal, already budgeted above, carries the *why*. The label is an interpolated message in the Paraglide
catalogue (§15.1), not a string in the chart component.

---

## 9. The dragon

Not a subsystem. `domain` holds the table, `battle` resolves it as `R9`/`R10` under the existing
`health.unit === 'lives'` branch, `policy` answers `DP-CARD`, `rng` shuffles. **No new seam**, and the
generalised boss framework stays out of scope.

### 9.1 Effects are data

`CardId` is a **stable identifier, not a position** — the table may grow later (five dealt from a
larger pool), and nothing may assume it has exactly five rows.

```ts
interface CardSection { effects: [Effect] | [Effect, Effect]; blockable: boolean }
type DragonCard = { id: CardId; win: CardSection; draw: CardSection; lose: CardSection }

type Effect =
  | { kind: 'loseStrength';   amount: number; scope: 'group' | 'hero' }
  | { kind: 'loseWillpower';  amount: number; scope: 'group' | 'hero' }
  | { kind: 'gainWillpower';  amount: number; scope: 'group' }
  | { kind: 'raiseWillpower'; to: number }              // card 3 draw / lose
  | { kind: 'refillBrew';     upTo: number }            // card 3 win
  | { kind: 'loseItem' }                                // card 2 draw / lose, branch (a)
  | { kind: 'exchangeItemForStrength'; amount: number } // card 4 draw / lose
  | { kind: 'nothing' }                                 // card 4 win
```

The alternative — an opaque id and a hand-written resolver per card per section — was rejected because
the *surface* is already generic: blockable is "any inflicted loss", the options row is "the section
has two effects", the targets row is "the effect is single-hero". Under a hand-written resolver that
surface is a fiction and every row is bespoke anyway. **Making the fifteen slots data is what lets one
component render all of them.**

**`blockable` is an explicit boolean on the *section*, not derived**, so a future card can carry a
negative but unblockable effect. It sits on the section rather than the effect because a card block
cancels the whole section: choosing a shield *is* declining to choose an option, so a per-branch
`blockable` would make the shields row appear or vanish depending on an option the user cannot choose.
"Any inflicted loss, 7 of 15 slots" survives as **the principle the table is filled in from**.

The fifteen slots and their contents are `GAME_RULES.md` §12.2–§12.6. Card 1's willpower gain comes
from `creature.cardWillpowerGain` (preset-filled from player count at setup), never from a lookup
during the fight.

### 9.2 What a dragon fight is

**§1 step 4 does not apply, to either side.** No willpower is applied; the round's outcome selects a
card section, and **the difference between the battle values is used only for its sign**. The removed
card **is** the life lost, so `health.current` for a `'lives'` creature is simply
`dragonCards.length`.

Consequences that must be built for:

- **The dragon can never knock a hero out.** The only willpower costs in the stack sit on card 2's and
  card 5's *win* sections, so **every knock-out in a dragon fight comes from a card, on a round the
  heroes won.** Counter-intuitive enough that the help copy must say it.
- **`DP-SHIELD` (`R5b`) never fires.** The shield's only usage in a dragon fight is the card block,
  which is what makes "one charge per round" unconditional.
- **`DP-CARD` fires once per card resolution, unconditionally** — including for pure gains and for
  sections with no choice at all, where it is the explicit proceed step.
- **Knock-out evaluation moves after card application** in this branch (`R10`).

### 9.3 The card block — the shield's second usage

The shield is **two items in one**:

| | Battle round | Dragon card |
| --- | --- | --- |
| What it prevents | the round's willpower loss | the whole card **section** |
| Who benefits | **the raising hero only** | **the whole group** |
| How many charges | one **per hero**, each shields himself | **one, total, per round** |
| Whose decision | each hero's, independently | the group's: *which* hero spends a charge, if any |

- **Blocking cancels the section outright.** No partial block, no per-hero exemption, no re-targeting
  of a single-hero effect onto the next-eligible hero.
- **Any hero who took part in the round may raise it**, victim or not. Requiring him to be a victim
  would produce the perverse case where card 2's win section targets the one hero *without* a shield
  and the group is barred from using the two shields it holds. A hero who **left** at `R1a` did not
  take part and may not raise it.
- **A shielded effect does not change the card's fate.** The card is still removed on a hero win and
  still goes to the bottom otherwise, and the dragon still loses that life. The shield buys off the
  effect, never the outcome.
- The decision is made with the card **face up** and the section known — not the hindsight §13 forbids.

### 9.4 Card resolution sequence

1. The round is settled: battle values compared, outcome determined. **No willpower is applied.**
2. The top card is turned **face up**.
3. The section matching the round's outcome is selected.
4. **`DP-CARD` fires.** The group either raises one shield or takes the effect, choosing the option
   and the allocation where the section offers them.
5. The effect (if not shielded) is applied; knock-outs are determined (`R10`).
6. The card is removed (hero win) or sent to the bottom (draw or loss).

```ts
type CardAnswer =
  | { kind: 'shield'; hero: HeroKind }
  | { kind: 'effect'; option?: 0 | 1
      allocation?: Array<{ hero: HeroKind; amount?: number; item?: ItemKind }> }
```

**One shape serves all four cases**: an amount-split (entries with `amount`), a single target (one
entry), card 3's up-to-two brews (two entries, no `amount`), and the item options (one entry with
`item`). The engine's check that the amounts sum to the effect's total — or to the most the group
could absorb — is the same code as the round sheet's "2 of 2 allocated" counter.

**Replay covers the card exactly as it covers dice**: a shield raised, an option chosen or an
allocation made is an answer in the round's ordered answer list, so changing it recomputes the round
from its round-start snapshot. Nothing has to be un-applied. A **card draw is an override** on the same
terms as a die (§10.4).

### 9.5 Applying an effect

- **Every group-wide strength or willpower change is freely splittable** across participating heroes —
  the general rule, not just card 1's two points.
- **Strength floors at 1**, and reaching 1 is *not* a knock-out. **Willpower floors at 0**, and
  reaching 0 **is** a knock-out with the usual strength point and restore to 3. A willpower gain is
  capped at 20 per hero.
- **Discard rule**: the effect is applied as far as the group can absorb it; whatever cannot be
  absorbed is **discarded**. A group all at strength 1 pays no strength at all.
- **The forced branch**: a branch is **available** only if it can be carried out **in full**. Where a
  section offers two branches and exactly one is available, that branch is **forced** — rendered
  pre-selected and disabled. Where a section offers one branch, or neither is available, the discard
  rule applies. Reading "can pay 1 of 2 strength" as keeping the strength branch available would let a
  group buy off an item for one point, which is not what "or" means. **This bites on exactly one
  section: card 2's draw/lose (item *or* 2 strength).**

### 9.6 The auto-policy for `DP-CARD`

**Shield branch.** Raise when the effect would knock a hero out, **or** when either test passes,
either sufficient:

- the effect's **group-total willpower** cost ≥ `shieldThreshold` (5);
- the effect's **total strength** cost ≥ `strengthThreshold` (1) — so any strength loss is worth a
  charge.

Testing the group total rather than the largest single hero's loss is what separates card 2's two win
options: 6 willpower spread over the group is blocked, 4 on one hero is not. At the defaults `auto`
blocks card 1's win, all three sections of card 2, card 5's draw and lose, and card 5's win on its
group option only.

**Which hero's charge**: the **first in hero order** holding an **unlocked** shield with a charge left.
A locked shield is invisible to `auto`; if every shield is locked the effect is simply taken.

**Effect branch**, when `auto` does not block or has no charge:

- **Gains** (card 1 draw/lose, card 3's raise): all to the **lowest-willpower non-wizard**. The wizard
  exclusion is policy, not rule, so `play` may hand him the points; if the group is only wizards, a
  wizard gets it.
- **Strength losses**: one at a time **from the strongest hero**, which self-splits between equally
  strong heroes and stops at 1. "Strongest" is the strength track alone — allies count for nothing.
- **Willpower losses** (card 2 and 5 win): **avoid the knock-out first, then touch fewer heroes.** Take
  the single-hero branch and give it to the lowest-willpower hero who can still afford it; if nobody
  can, take the group branch and spread from the **highest** willpower downwards, which absorbs the
  most before anyone reaches 0; if a knock-out is unavoidable either way, take the branch that knocks
  out fewer heroes, ties to the single-hero branch.
- **Refills**: never declined ("up to 2" is a cap, not a permission; refusing a pure gain has no
  strategic content in a single fight). *Half-filled* is exactly `brewPortions === 1`. **An item lock
  does not block a refill** — a lock forbids *spending*, and refilling is its opposite. Targets in hero
  order.
- **Card 4's exchange**: always declined.
- **Card 2's item branch, when forced**: **unlocked items before locked ones**, so a lock keeps its
  item as long as possible without ever making a card unresolvable. Among unlocked: **inert items
  first**, then the depletable with the **fewest remaining uses** (a 1-portion brew before a 2-portion
  one), then by kind `herb → brew → helm → rune stones → shield`, hero order breaking ties. The shield
  is last because in a dragon fight it is the most valuable item on the board — the only thing that can
  cancel a card.

**This is the single place in the application where an item lock is a preference rather than a veto**,
because the alternative is a card that cannot resolve. The same applies to `itemsPolicy: 'never'`.

**Modes `odds` and `autopilot` therefore need "an item leaves the battle permanently" after all.** It
is rare — it needs the whole group at strength 1 — but it is reachable, and it changes the fight
*after* this one.

### 9.7 What `play` offers that `auto` declines

**`play` offers both options `GAME_RULES.md` §14 declines**: card 2 draw/lose's *give up an item*, and
card 4's *exchange an item for 2 strength points*. A human at the table has exactly the legend-wide
information the auto-policy lacks, and entering the round the table actually played is the whole
premise of `play`.

- **Eligible items**: any item a hero currently holds in a non-absent state — helm, rune stones, a brew
  with 1 *or* 2 portions, a shield with 1 *or* 2 uses, one herb token. Partially spent items count and
  are lost with whatever is left in them. **Inert items count** (giving away the archer's useless helm
  is the obvious play). Chosen as a **(hero, item)** pair.
- **Locks are ignored in `play`**, as everywhere.
- **Card 2 takes from any hero** (it is the group's loss); **card 4 gives the 2 strength to the same
  hero** who gave the item up. Card 4's +2 is **permanent strength capped at 14**, so a hero already at
  14 can still make the trade and it buys him nothing — rendered rather than hidden.

### 9.8 The stack

- **Always five distinct cards at battle start.** Never a multiset; a "dragon with three lives" is a
  stack of three distinct cards. Duplicates stay a validation **warning** rather than becoming
  unrepresentable, because the lenient reader must tolerate an old saved state that has them.
- **The cards can never be switched off.** A dragon fight without them costs the heroes nothing at all,
  so it is neither allowed nor modelled. There is no toggle and no `null`.
- **`dragonCards: CardId[]`**, top of stack first, used as a queue: draw at index 0, removed on a win,
  moved to the bottom on a draw or a loss. An immutable order plus a cursor cannot express a rotation
  without also tracking the rotations.
- **`dragonCardsPinned: boolean`.** `reseed` reshuffles the stack **iff it is false**. Without this a
  user-stated stack would be reshuffled away in all ten thousand fights — exactly the runs the feature
  exists to make correct. Never reshuffling is equally wrong: a *fresh* dragon fight's card order must
  vary per fight or the run is conditional on one shuffle.

**The stack editor** (§13.5) is what makes mid-fight dragon odds answer the question actually asked: a
real table *knows* which cards are gone, and which are gone swings the odds hard, because cards 1 and 4
cost almost nothing while 2 and 5 carry every knock-out in the fight.

### 9.9 Copyright constraints on the card surface

A **direction**, not a complete answer; neither this spec nor the map closes the legal question — the
attribution wording, trademark handling and placement are deliberately left to a later effort (the map's
*Out of scope*). The direction below binds anyway, and §15.2 applies it to the help copy.

- **In**: game mechanics, and our own explanations of the rules and of UI elements. The ~30 help modals
  are unaffected — explaining how a battle round works is fine.
- **Out**: printed prose, never copied and never recreated. **The dragon cards' text never appears in
  the app.** Story content is out generally.
- **Artwork**: emoji where they fit, nothing else.
- **Names**: real game terms are fine ("warrior", "witch's brew", "large black die"). **The dragon
  cards have no official name**, so a card is identified **by all of its effects combined**, rendered in
  our own mechanical wording. **`CardId` and any 1–5 numbering are internal handles and are never shown
  to the user.**

`GAME_RULES.md` is an internal design document, never shipped, and nothing in it constrains what the
app may display.

---

## 10. `play` — the round sheet

**Play does not drive the round. It records and adjudicates one the table has already played.**

### 10.1 The posture

A mix of one operator and pass-the-phone. Two consequences run through everything: **every prompt
names the hero it belongs to** — the operator is answering for four heroes and cannot be assumed to
know whose turn the screen means — and **the app cannot insist on being asked first**: the table
decides, then tells the app, in whatever order it comes out.

### 10.2 The sheet

```
Round 3                                    [ Game values | Next step ]

Warrior      ⚄ 5  ⚂ 3            = 8      strength 6      [items ▾]
Archer       ⚀ 1  ⚄ 5  · stopped = 6      strength 4      [items ▾]
Dwarf        — rolling next —
Wizard       …
Creature     …
                          heroes 14 · creature —
```

A **head** (§10.6), one row per participating hero, **the creature as the last row**, a **foot**
carrying the battle value. Every landed die is tap-to-edit, every item row reachable in place, the
current row highlighted.

The rejected alternative was a **strict prompt queue** — one question on screen in rules order. It
loses because in this posture the operator transcribes four players' decisions in the order they are
shouted, and a queue fights that.

### 10.3 Editable until Apply

**The user must be able to see the dice and *then* decide to overwrite them or spend items, even where
the rules require the item to be committed before the roll.** What makes that legal is replay (§5.2):
the round is recomputed, never mutated.

**The app remarks, and does not enforce.** A **notes-row remark** on the sheet states *"by the rules
the brew is drunk before the dice"*, blocks nothing, and needs no dismissal. This is a **third category
of remark** beside `validate()`'s error and warning: a **rules remark**, produced by the play surface
about an *action*, not by validation about a *state*. **It stays out of `validate()` entirely.**
Silence was rejected as quietly turning the app into a way to cheat without knowing it; a confirm
dialog was rejected as punishing the mode's whole premise.

### 10.4 Overrides

> **Anything the application draws at random, the table may replace.** Exactly two things are drawn:
> **every individual die**, and **every card draw**. The app draws regardless, so the seed still
> describes the battle.

Accepting everything reproduces the pure simulation exactly, and toggling the train mid-battle does not
silently change what every later roll would have been. An override is stored as an explicit value in
the log, marked as an override with the PRNG value it replaced, so restoring never re-derives it.

A drawn **dragon card** is therefore a row on the sheet with a *different card* picker beside its
option choice, and swapping it replays exactly as a retyped die does.

Everything else the table changes is a **config event**: a temporary modifier, an edit to willpower,
strength, hours, participation, or an item's *remaining uses*. **Using an item is not a config
event** — drinking the brew is `DP-BREW`, a decision point; setting the brew back to two halves is a
config event. The engine never yields for a config event, and a mid-round one is **replayed in
position**.

### 10.5 The step unit is a participant row

`Next` resolves **one participant**. The current hero's dice land, the highlight moves down, the
creature is the last row, and the round ends on **Apply**.

The rule settled first was "advance until something needs you", which with the train off and no archer
resolves an entire round on one tap. **Overturned — nobody at a table can follow it.** The original
rule survives as the *reason*: in `play`, **every participant is a decision**, because each one may want
an item, a flip or a rune stone before you move on.

**Blocking moments are exactly**: after every row; the archer's *roll again / stop* inside his row (he
blocks even with the train off, because his next die does not exist until he says so); every die when
the die train waits; and **Apply**.

**Everything else is an affordance on a row, tappable whenever**: the brew, each herb token, the
shield, the wizard's flip (tap a landed die → flip; the sheet marks the flip spent for the round), the
rune-stone choice, and the dragon card's option. That is the general rule in place of a case list:
**every decision point is a row affordance; the blocking moments are the row boundary and Apply.**

That enumeration is exhaustive, which is what makes it usable as the **focus contract** (§13.10): a
**blocking moment moves focus**, every other change is announced politely and steals nothing. The live
row carries `aria-current="step"`; when the last row resolves, focus lands on **Apply**, so "Apply is
the only remaining act" needs no announcement at all.

`play` is deliberately **slower per tap than `autopilot`**. That is the mode's point — it mirrors the
table's own pace, one player at a time.

### 10.6 The head

A **one-line summary** — `Round 3 · 4 heroes · 1 hour each` — that expands on tap, and auto-expands only
when it has something to say (a hero at 0 effective willpower, overtime being charged). It holds:

- **The round number, editable** — for a table that ran ahead of the app.
- **Who is taking part**, with the leave / retreat action per hero. Kept expandable rather than shown
  only pre-round, because in this posture a hero's departure is often learned *after* rolling starts.
- **Hours and overtime** paid this round, and each hero's **temporary modifier**.
- **The die train's waiting toggle** — a property of how *this* table is playing tonight, not a global
  preference, so it lives here and not in Settings.

**Which hero rolls next needs no UI**: tapping a hero's row makes it the current row, which is the same
gesture as starting die entry at an arbitrary position.

### 10.7 The die train

The mode's inner loop (~15 dice a round). The dice of the current row are stepped one at a time, the
current one highlighted, its **legal faces offered as chips**:

- a **d6** gets six chips;
- the **large black die** gets **four** — `6, 8, 10, 12` — because its faces are `6, 6, 8, 10, 10, 12`.

**Number keys map to chip position**, so `1`–`6` on a d6 and `1`–`4` on a black die: one finger habit
for both. A **skip** keeps the drawn value; tapping any die starts the train from there.

**The chips are a `radiogroup`** — the black die's faces are non-contiguous, so they are a closed set of
alternatives, not a scale (deliberately the opposite call from the track, §13.10). That makes the number
keys self-describing rather than secret: a radiogroup already announces "6, 3 von 4", which *is* the
position mapping. `Enter`/`Space` on the pre-filled chip **is** the skip.

**The per-battle toggle controls whether the train *waits*, not whether you may override.** Off: the app
rolls the row and moves on, overwrite if you notice. On: the sheet stops on every die with the drawn
value pre-filled and waits for accept-or-type. That is the real difference between a table with dice in
hand — which wants the app to wait, or the sheet races ahead of the physical dice — and a table without,
which never wants fifteen confirmations. **Overriding needs no arming in either case.**

### 10.8 The two battle values

**They are never shown side by side.**

- The foot **always** carries the committed line, counting only what has landed:
  `heroes 14 · creature —`. This is the engine's live running battle value, updating as you type.
- With the **projected** advisory on, a **visually subordinate second line** appears beneath it:
  `expected to reach 24 · creature expected 21`. The word *expected* and the subordinate position are
  the entire distinction — and with the advisory off the confusion cannot arise, because only one
  number exists.

### 10.9 The advisories — exactly two, both opt-in, both off by default

1. **The wizard-flip hint**, rendered **on the flip affordance itself**: the gain the policy's
   threshold demands at this moment. The flip is the one decision whose cost is invisible — declining
   spends nothing, so the mistake never announces itself.
2. **The projected battle value** (§10.8): the **same arithmetic the `auto` items policy runs**, not a
   second calculation of it. This is what forces `expectations` and the projection onto the main thread.

**Win chance is not an advisory.** The rail behaves **identically in all three modes**: win chance is
always live in `play`, recomputed on every die entered and every item spent, because watching it move is
what the user wants to see. `play` takes **no special tuning** — same settings as every other mode. Its
workload (a full auto-run restarted ~15 times a round) is what §12's adaptive stopping exists to make
affordable.

### 10.10 Correcting mistakes

Within a round the sheet is fully editable, so "a mis-tapped die three steps ago" dissolves: tap the die
and retype it.

Across the boundary, **Step back a round**, in `play` and `autopilot`, **unbounded**. It restores the
previous round-boundary snapshot and reopens that round's sheet; the log **records the rewind rather
than erasing the round**. It costs nothing to build and any bound would be arbitrary. **No bounded
auto-snapshot ring is needed — the round snapshots are the ring.** Direct editing survives as the honest
repair for a mistake noticed five rounds later, when re-fighting the intervening rounds would be worse
than patching the numbers.

### 10.11 `autopilot` shares the sheet

The **mode toggle is the whole mechanism** — no play-local "let the policy take this round" button,
which would duplicate the policy's authority in two places. **`autopilot` uses the same round sheet**,
filled in by the policy instead of by the user, every affordance inert, each answered row noting that
the policy chose it. Handing over therefore changes nothing on screen except who fills in the rows,
and "what did it do while I wasn't deciding" is answerable without leaving the mode.

`autopilot` gains **Advance one round** and **Advance to the end**, sitting where `play`'s `Next` sits.

### 10.12 The log is the sheets

**No second rendering.** An applied round freezes into exactly the sheet you were looking at,
read-only, collapsed to a one-line result (`Round 3 — heroes 24, dragon 21, dragon loses a life`) and
expandable to the full sheet. Config events and rewinds render as marginal lines inside the round they
happened in. It lives **below the current sheet, in the same scroll**, so the fight reads downward as
one document. One set of German strings rather than two.

### 10.13 The end of a fight

The sheet is replaced by an **outcome block** at the foot of the log: what happened, each hero's final
willpower and strength, hours and overtime spent. It must show the aftermath **as an aftermath** — a
knocked-out hero restored to 3 willpower and down a strength point, not silently applied and presented
as numbers nobody recognises.

- **The battle is autosaved the moment it ends**, so a finished fight cannot be lost by not saving it.
- **The name field is not focused** — on a phone the keyboard would hide the outcome. The primary action
  is a button, *Name this fight*, which **promotes the existing autosave** to a named entry rather than
  writing a second one.

---

## 11. The worker protocol (`protocol`, `worker/`)

### 11.1 Lifetime

**One long-lived module worker, spawned eagerly at app start.** Not one per run: with a 400 ms debounce
the user cancels constantly, and respawning each time throws away warm JIT state exactly when it
matters. A run requested before the worker is ready queues as **at most one** pending run. On an uncaught
crash it respawns **once** and surfaces the error rather than retrying silently.

**One worker for every kind of run.** An `odds` run and an `autopilot` "statistics from here" run are the
same job — N fights from a starting state — and the two are never wanted at once. A single worker holding
a single live `runId` is the whole scheduler.

**No main-thread fallback if `Worker` is unavailable** — an explicit "this browser cannot run
simulations" message instead. A synchronous fallback would be a second driver to test and would freeze
the UI for the exact workload the worker exists to avoid. The failure is **degraded, not fatal**: `play`
stepping is main-thread, so the app stays usable, **and the message should say so**.

**`autopilot` and `play` do not step through the worker.** `step()` is synchronous and microseconds long,
and `play` needs its result *now*. The worker's only job is **run N fights from a given state and stream
aggregates**. The engine and `expectations` are therefore imported by **both** threads — both are pure.

### 11.2 The envelope

A monotonic `runId` on every message; **both sides drop anything carrying a stale `runId`.**

- main → worker: `{ type: 'run', runId, state, options }`, `{ type: 'cancel', runId, reason }`
- worker → main: `{ type: 'progress' | 'done' | 'cancelled' | 'error', runId, … }`

```ts
interface RunOptions {
  stopping: Stopping
  histogram: boolean
}

type Stopping =
  | { kind: 'fixed';    fightCap: number }
  | { kind: 'adaptive'; targetHalfWidth: number; floorFights: number
                        maxFights: number; timeBudgetMs: number | null }
```

**The rule: a property of the battle goes in the state; a property of *this run* goes in `options`.**
The state already carries seed, PRNG state and policy knobs, so `options` holds only the stopping
condition and whether histogram bins are wanted. The decision log needs no flag — it is off in `odds` by
construction and the worker never logs.

**`stopping` is a tagged union, not a record with optional fields.** The invariants are real and worth
making unrepresentable: a manual run has no time budget and no floor, an adaptive run has no user-chosen
cap. An optional-field record lets a wrong combination typecheck and leaves the worker asking *is
`timeBudgetMs` set?* instead of *which rule am I running?*.

### 11.3 What crosses the boundary

**Aggregates only, never per-fight outcomes.** Distributions are accumulated worker-side as **bounded
histogram bins**, so the payload is a fixed size no matter the fight count. A specific fight is
re-openable in `play` from `runSeed + index` without ever having been shipped. Nothing is formatted in
the worker: **numbers only**.

**Every message carries the complete current aggregate, not a delta.** The accumulator lives in one
place, the main thread has no fold logic to drift out of step, a dropped or reordered message costs
nothing, and a late message from a cancelled run is discarded by `runId` instead of corrupting a running
total. **Applying a snapshot is a straight assignment.**

**No transferables** — a few dozen numbers each way; structured clone is nowhere near the cost of a
single fight.

### 11.4 Cadence and cancellation

**Time-based streaming, `STREAM_INTERVAL_MS = 100`.** The loop checks `performance.now()` every
`CANCEL_CHECK_FIGHTS = 64` fights — the same check that services cancellation *and* evaluates adaptive
stopping — and always posts a final message. Fight cost varies far too much (a dragon fight with card
effects versus a gor) for a fixed fight count to give a steady cadence; a time budget self-tunes to the
device. **Both constants are named in `config.ts`.**

**Cancellation is cooperative**, so cancel latency is one batch. `terminate()` survives only as an escape
hatch when the worker sends nothing at all within a timeout of a cancel — a bug backstop, never the
normal path. *Any* message counts as proof of life, not only the acknowledgment: a run superseded by
the next `run` is dropped without one, so the superseding run's own messages are all there is.

**Between batches the loop yields with a `MessagePort` message, not a timer.** *(Amended after ticket
14.)* It has to be a **task** and not a microtask, or `self.onmessage` never runs and a cancel could not
land within a batch at all. It must not be a **timer**, for two measured reasons: nested `setTimeout(0)`
is clamped to 4 ms past nesting level 5, which is ~6 s of pure idle across §12.2's 100 000-fight ceiling;
and under the render harness's `--virtual-time-budget` (§13.9) a worker's timers are on the page's
fast-forwarded clock, which stalled the loop at 448 fights.

`cancelled` carries a **reason**: **`user-stopped` keeps the partial snapshot**, `superseded` discards
it, because those numbers describe a configuration no longer on screen.

### 11.5 Fights

Each fight comes from `reseed(template, deriveFightSeed(runSeed, i))`. The worker holds the received
state as a template and **never mutates it**; `reseed` must return a **deep, independent** state.

**The worker trusts the state it is handed** and checks **`schemaVersion` only** — that catches a stale
worker after an update, where the answer is "reload", not "fix your config". `validate` runs on the main
thread and errors already block the Run button; a second enforcement point means two rule sets to keep in
step and a run that can fail for a reason the UI cannot show.

**A thrown error aborts the whole run**, and `error` carries the **fight index and its derived seed** —
without them a crash 7 000 fights in is unreproducible. A throw is a bug in the engine, not a property of
the configuration (unlike `aborted`, which is a legitimate outcome reported as a share). Skipping the
fight and continuing would produce numbers from a code path already known to have gone wrong, under a
results panel that looks fine.

**`done` carries the final snapshot, `fightsRun`, `reason`, the `runSeed` and elapsed milliseconds.**

### 11.6 `autopilot`'s starting point — the subtle one

**An `autopilot` run starts from the live state *including this round's answers*.** The persisted live
state is *round snapshots + the answers given so far this round*, and "statistics from here" can be asked
while the engine sits at a decision point mid-round. The run message therefore carries **exactly the
persisted live-state shape**, and the worker replays this round's answers before simulating forward.

It is the only reading that matches what the user is looking at: they have just watched the archer stop
on a 5, and the question in their head is "given *that*, where am I?". It costs nothing new — the replay
machinery already exists for reload. Rejected: restarting from the top of the round (silently discards
information visible on screen) and waiting for the round boundary.

`odds`, by contrast, always runs from the live battle's **round-0 snapshot** — its configuration.

### 11.7 The held run seed

**The run seed is held stable across debounced re-runs.** This is a comparison tool: the user tweaks an
item and watches the win chance move. With a fresh seed per run, part of that movement is Monte Carlo
noise — at 10 000 fights the interval is ±1 pp, easily as large as the effect being judged. **A held seed
makes consecutive runs differ only by the configuration** (common random numbers, free here).

It is re-drawn on an explicit **Run** press and on entering `odds` fresh. Given that, **Run is the only
way to draw an independent sample** — press it twice and see whether a borderline number moves. Run is
never disabled mid-run (or a slow 100 000-fight run would be unabandonable) and it is the sole trigger
when the auto-run is off.

This is load-bearing for `play` more than anywhere else: without common random numbers, watching win
chance across a round would be watching ±1 pp of sampling noise and reading meaning into it.

### 11.8 What invalidates a run

**One rule, stated once: the state the run describes is no longer what is on screen.** A config change, a
step in `autopilot`, a keystroke on a round sheet, a mode switch and opening a history entry **all cancel
as `superseded`** and start the debounce. Two rules for "what invalidates the numbers" is how they drift
apart. The debounce is what makes stepping bearable: holding down step through five rounds fires one run
at the end, not five cancelled ones.

**Backgrounding does not cancel** — a throttled tab still runs a worker's tight loop, and a user who kicks
off 100 000 fights and switches tabs wants it finished on return. The 100 ms cadence coalesces while
hidden, which idempotent snapshots make harmless.

### 11.9 What the user sees while running

**Progress *is* the numbers.** Each `progress` message carries the full aggregate plus `fightsCompleted`,
and the results panel updates live — the intervals visibly narrow. A user who has seen enough can stop
reading before the run ends.

**Superseded results stay on screen, visibly stale** ("recomputing"). Clearing on every keystroke reads as
breakage; leaving them unmarked shows numbers belonging to a configuration no longer on screen, which is
worse. The first progress message replaces them wholesale.

**A Stop button, and stopping keeps the partial numbers.** A partial aggregate is statistically valid — a
run of fewer fights with wider intervals — and the user is *looking at* those numbers when they decide to
stop. They are relabelled with the count actually reached.

**Progress bar: manual runs only** (§12.4).

---

## 12. Adaptive simulation count

### 12.1 The split

**Adaptive stopping is a property of the *auto-run*, not of the run.**

- A **manual Run** has no precision target and no time limit. It runs its fight count or stops because
  the user stopped it.
- An **auto-run** has no fight count at all. It runs to a **target precision**.

The user's framing: **the auto-run is a preview, the manual Run is the precise read.** A user who finds
the preview too vague presses Run for a fixed 100 000 rather than tightening a target.

Settings therefore carries **two numbers where charting assumed one**:

- **Auto-run precision** — ladder `±5 % / ±2 % / ±1 % / ±0.5 %` plus a free numeric field. **Default
  ±2 %.**
- **Fight count** — the settled ladder `1 000 / 10 000 / 100 000` plus a free field, now governing
  **manual runs only**, and relabelled to say so.

**The unit is the `±` already printed beside the win chance**, so the setting is a direct instruction
about a number on screen rather than a statistic to be learned. Named tiers (*Rough / Normal / Precise*)
were rejected for hiding exactly that quantity, and an "equivalent fight count" phrasing for making the
setting say 10 000 while the run reports 3 600.

### 12.2 The stopping rule

An auto-run stops on the **first** of four conditions, evaluated at the existing `CANCEL_CHECK_FIGHTS`
checkpoint:

| condition | `done.reason` |
| --- | --- |
| win-chance Wilson half-width ≤ target | `precision` |
| elapsed ≥ time budget | `budget` |
| fights ≥ `AUTO_RUN_MAX_FIGHTS` | `ceiling` |
| user pressed Stop | `user-stopped` |

A manual run has only `cap` and `user-stopped`.

- **The governing statistic is win chance alone**, never "the widest of everything reported". The
  per-hero conditional willpower mean has, by construction, a sample size of only the fights that hero
  survived, so in precisely the fights a user cares about — the marginal ones — its interval converges
  slowest and would hold a run open long past the point where the decision-relevant number stopped
  moving.
- **The fight floor is 1 000** before `precision` may fire — the smallest count the ladder offers, so
  *adaptive stopping never delivers fewer fights than the user could have asked for manually*. Its second
  job is the numbers win chance does **not** govern: at ~300 fights a 99 %-win dragon run would render
  several per-hero means as `—` under the `n < 30` guard and leave a threadbare histogram, so the table
  would visibly hollow out.
- **The time budget is a user setting**, default **2 s**, a free numeric field **in seconds** beside the
  auto-run delay, `0` = no limit.
- **`AUTO_RUN_MAX_FIGHTS = 100 000`, internal and unexposed.** It exists so an unreachable free-field
  target (±0.05 % at p = 0.5 asks for 3.8 M fights) degrades into *the best answer available*. With the
  default target it never binds.

### 12.3 The arithmetic

Wilson half-width at 95 % is `1.96·√(p(1−p)/n)`, so

**n = z²·p(1−p) / target²** — at the default ±2 %, **n = 9 604·p(1−p)**, floored at 1 000.

| win chance | fights needed at ±2 % |
| --: | --: |
| 50 % | 2 401 |
| 70 % | 2 017 |
| 90 % | 864 → **floor 1 000** |
| 99 % | 95 → **floor 1 000** |

**This is what dissolves the measured dragon budget failure.** A 10 000-fight dragon run is 416 ms warm
on a flagship phone — over the 400 ms debounce before any margin, ~1.25 s under the ×3 mid-range
assumption. A **contested dragon auto-run is 2 401 fights ≈ 100 ms flagship / 300 ms mid-range**, and a
99.2 % one hits the floor at ≈ 42 / 125 ms. Both sit inside the debounce with margin. **The failure is
dissolved by the default target, not by the time budget** — the budget is the device-level backstop, not
the mechanism.

**The default is deliberately coarser than the ±0.98 pp that 10 000 fights delivers at p = 0.5**, so a
typical auto-run is roughly a quarter of the fights. The defence is **common random numbers** (§11.7):
consecutive configurations share the fight stream, so the *difference* between them is estimated far
better than either margin. **The margin widens; the comparison does not.** §8.2's one decimal place
stands unchanged.

Two configurations that stop at different counts need no equalisation: they share the first
`min(nA, nB)` fights of the same stream and both satisfy the same target, so the residual noise from the
differing tail is bounded by the precision the user asked for. Forcing the second run to match the first's
count would be hidden per-comparison state that breaks the moment the target changes.

### 12.4 What the user sees

**The fight count is always shown, with its stop reason.** Five labels:

- `cap` — *10 000 fights* (manual runs only)
- `precision` — *3 600 fights — target precision reached*
- `budget` — *4 200 fights — time limit*
- `ceiling` — *100 000 fights — target precision not reached*
- `user-stopped` — the count actually reached

Only `budget` and `ceiling` report a shortfall, and both are honest about it; `ceiling` is the one that
tells a user their free-field target is unreachable for this configuration. **The count is the
explanation, not the evidence** — the `±` beside the number already answers "am I being short-changed?".

**No determinate progress bar for an adaptive run.** Its denominator is gone: a live re-estimate of
fights needed is actively dishonest (the bar goes *backwards* on a run that is converging normally) and a
bar against the 100 000 ceiling shows 2 % and stops. Progress *is* the numbers. A manual run keeps its
bar (`fightsCompleted / fightCap`). The practical case dissolves it anyway: a default auto-run is
~100–300 ms, over before a bar could render.

### 12.5 No checkbox

**There is no "stop early when precise enough" switch.** Auto-runs are **always** adaptive. The only
switch is **auto-run off** (§13.5), which makes recalculation manual everywhere including `play`'s live
win chance — the user's escape hatch for a device the adaptive rule still cannot satisfy. With no
checkbox there is **no configuration in which an auto-run has a fight count**, which is what makes the
`Stopping` union total.

Also unexposed: the floor, the ceiling, and the 95 % confidence level.

---

## 13. The UI

### 13.1 Layout — one thing at a time

- **Two selector rows and exactly one open panel.** Row 1 is the four heroes; row 2 is
  **Creature · Group · Settings**, styled identically — identically meaning *one component*: a chip of
  **emoji over name over up to two hint lines** (`6/14`, `3 dice`; `Troll`, `strength 8`), the hero
  chips additionally carrying their 1-based order number and dimming when the hero is not
  participating. Each row is an equal-column grid, not a wrapping pill row: the hero row is
  drag-reorderable, and only a fixed track keeps the other chips from resizing under the finger while
  one of them is lifted out. You never see a hero and the creature at once.
  This replaced four simultaneous hero panels and a 2×2 card grid: both put the whole config surface on
  screen and both became a wall.
- **Two breakpoint layouts, not three.** One centred column at every width; at **≥1000 px** the run rail
  becomes a permanent **left sidebar** and history a **third column**. With one panel open at a time
  there is nothing to restack, so the responsive system does far less work than charting expected.
- **Both side columns are sized in `rem`, never in `px`, and each is its own scroll container.** The
  text-size setting *is* `html { font-size }` (§13.8), so a column fixed in pixels keeps its width
  while everything inside it grows — at 21/24 px a 280 px rail wrapped every label it had. `rem`
  columns scale with the type instead. The rail is `max-height`-capped to the viewport with its own
  `overflow-y`, on the same grounds §13.7 already gives history: a column that sits beside the page
  cannot be read by scrolling the page.
- **The rail** holds mode, the Run button, the win chance, and — unfolded — the outcome shares, the
  per-hero table and the histogram. Below 1000 px it is a sticky top bar whose detail is **folded by
  default**, with the fold arrow on the win block's bottom-right corner; at ≥1000 px nothing folds and the
  arrow is gone.
- **In `play` and `autopilot` the rail gains a two-way switch**: `[ Game values | Next step ]`. *Game
  values* is the two selector rows and one open panel; *Next step* replaces the panel area with the round
  sheet. The two views are **exclusive on purpose** — you are either playing or editing. Mid-battle edits
  to willpower, strength, hours or an item's remaining uses are made where they always were, in the hero
  panel, one tap away. Deliberately rejected: mirroring the pending prompt into the rail.
- **History is its own scroll container** — a sticky third column at ≥1000 px, a full-screen sheet below
  it. It never rides the page.

### 13.2 The track widget

**Interactive, and the only control** for willpower and strength. The −/+ steppers beside them were
removed as redundant. A `meter` readout plus a number field was tried and rejected — it turns the board's
shape into decoration.

- **Seven cells per row**, so the rows break exactly like the printed board: willpower
  **0–6 / 7–13 / 14–20**, strength 1–7 / 8–14. A 20-cell strip is unusable under a thumb at 390 px;
  a 10-per-row grid works but says nothing about the bands.
- **The willpower strip starts at a printed 0 that cannot be selected.** *(Amended after ticket 14;
  this document previously said 1–7 / 8–14 / 15–20.)* Two things fall out of the 0 and neither is
  cosmetic: the strip becomes three rows of seven like the real board, and — the reason the change
  is an improvement rather than a preference — **the row breaks then coincide with the die-count
  bands** (1–6 / 7–13 / 14–20 per `GAME_RULES.md` §6). Under the old numbering every band colour cut
  across the middle of a row, which is precisely the thing §13.2 says the widget's shape exists to
  carry. The 0 cell is rendered dashed and out of the band colouring, refuses pointer and keyboard
  input, and is excluded from `aria-valuemin`: a hero at 0 willpower is knocked out, which is an
  outcome, never a configuration.
- **No "already passed" treatment.** Only the current cell is marked.
- Band colours (green / parchment / red) plus a written key (`1–7: 2 dice  8–14: 3  15–20: 4`) carry the
  die-count breakpoints.
- **Mis-tapping was tested and is not a problem**: no confirmation, no undo, no long-press.
- **It is a `slider`, not a `meter`** — it takes input. One tab stop; `←`/`↓` −1, `→`/`↑` +1,
  `Home`/`End` to the bounds, **`PageUp`/`PageDown` ±7** (a row *and* a band), and digits type a value
  outright, because with the steppers gone 1 → 17 is otherwise sixteen presses. `aria-valuetext` carries
  the band, never the bare number. Full model in **§13.10**.

### 13.3 Controls

- **`input type="number"` appears nowhere.** Every numeric field is one hand-built **`NumberField`**
  (− value +) that **sizes to its content** (`10 000` must not clip). What remains after the tracks
  removed the two most-used instances: hours, overtime, retreat, the two per-round modifiers, creature
  strength and health, player count, the thresholds, the free fight count, the free precision field, the
  time budget, the round number and a die override. **What it owes back for banning the native
  control — the numeric keypad, arrow stepping, the bounds and the `spinbutton` role — is §13.10.**
- **`<select>` is native, skinned** — correct ARIA for free, and on touch the system picker beats a custom
  listbox.
- **Hero order** is drag-reordered by dragging the roster chips, via **`svelte-dnd-action`**. Touch support
  is **mandatory**, and the native HTML5 drag API has none. `.roster { touch-action: none }` is the cost: a
  drag that starts on a chip does not scroll the page. The same library serves the dragon stack editor.
  Its **keyboard path is taken as shipped** — Tab to an item, `Space`/`Enter` to lift, arrows to move,
  `Escape` to cancel — but its announcements default to **English**, so `setAriaStrings()` must be wired
  to the Paraglide catalogue (§13.10) or a German-default app reorders its roster in English.
- **The hero-order consumable bias (§7.7) must be visible where the order is set.**

### 13.4 The hero panel

Strength renders **above** willpower; hours / overtime / retreat sit above both. Items are
**emoji + name**, never emoji alone: ⛑️ Helm · 🔮 Rune stones · 🧪 Brew ●● · 🛡️ Shield ●○ · 🌿 Herb. A
**legend line** under the row explains `●○`, `🔒/🔓` and dimming. A **notes row** carries what tooltips
used to hide — the inert-helm warning, "this herb is locked", "rolls one large black die instead of 3",
and `play`'s rules remarks.

**Every item is one bordered chip, and pressing the chip is what changes what is carried.** The
border *is* the "this hero has it" indicator, so nothing needs a legend to say so; not carried is
dimmed. The two depletables **cycle 0 → 1 → 2 → 0** on press — one gesture reaches every state
including *not carried at all*, which two separately clickable dots did not. **The lock is a separate
button inside the chip and changes only the lock**; the two gestures are never each other. A carried
item that is inert for its bearer (the archer's helm, §6) is dashed rather than dimmed — a warning,
not a ban.

**The three herb tokens are assigned from any hero's panel**, each chip naming the hero who holds it
otherwise, and **pressing a token this hero holds puts it back down** — a token given to the wrong
hero must be removable, not merely movable. Holding two is representable, with a note that only one may be eaten per round. **Item locks
sit beside each depletable item**, not behind a disclosure — a lock beside the item needs no legend; a
global one behind a disclosure is a mode you forget you set.

**No abbreviations reach the user.** "temp / str / wp" are gone; a per-round modifier renders as a bold
`+2` beside the value with one help icon covering both.

**Tooltips do not exist for a touch user and are used nowhere.**

### 13.5 The other three cards

- **Creature** — presets, name, note, strength, health, the dice table, the temporary modifiers, and —
  behind an **advanced disclosure, collapsed, only for `health.unit === 'lives'`** — the **dragon stack
  editor**: the cards as reorderable rows, **three lines each** (win / draw / lose, in our own wording per
  §9.9, plus an emoji per effect kind), with a present/removed toggle per card. Lives is **not** a
  separately editable field; the stack is the thing you set. **Confirming the editor pins the stack**; a
  **Reshuffle** action unpins and re-deals. Setting only "lives remaining: N" without opening the editor
  leaves it **unpinned**, dealing a random N-of-5 per fight — the honest reading of *"two are gone and I
  don't remember which"*.
- **Group** — allies and player count only.
- **Settings** — difficulty; **fights per manual run** (ladder + free field); the **auto-run precision**
  ladder + free field; the **auto-run delay** (ms, including 0 and **off**); the **time budget** (seconds,
  0 = no limit); the **seed** as an editable text field with a *New seed* button; the auto-policy (items
  policy, `shieldThreshold`, `brewThreshold`, `strengthThreshold`); the two `play` advisories each with its
  own help icon; the locale switch; and appearance (theme, text size).

**Difficulty and player count deliberately live in different cards** despite both filling the legend-card
strength. **The seed appears only in Settings** — it was tried in the rail and was unusable there because
it could not be typed into.

### 13.6 Help

**~30 `?` buttons opening a modal explanation**: every item, the willpower bands, hours, overtime,
retreat, the modifiers, allies, player count, difficulty, the dice table, the four thresholds, confidence
intervals, knock-out chance, willpower-left's condition, aborted fights, the seed, the advisories, the
histogram, the round and next-hero setters, the auto-run precision, and each of the policy assumptions of
§7.10. Written for someone who **does not know Andor**. The prototype's `HELP` catalogue is a **first
draft of shippable copy**.

**The `GAME_RULES.md` policy inventory is the checklist**: six settings worth exposing and eight
fixed-but-stated assumptions. The app has to explain roughly that many choices it makes on the user's
behalf.

### 13.7 History

The live state is concatenated at the top of the list **in the UI** — that is what "pinned as the newest,
special entry" means. `origin` is **visibly labelled**, because auto entries are the ones that can vanish.
Actions: single delete, **Remove autosaves**, clear all. Renaming an autosave is the "keep this" gesture.
A *Viewing «name»* banner and the version-mismatch notice are its components. **The mode filter is not
persisted** — it resets to "all" on open, because a filter whose origin the user cannot see is how an
entry appears to have been deleted.

### 13.8 Theme

Tailwind v4 via `@tailwindcss/vite`, theme **zeroed** (`@theme { --*: initial }`) and re-declared as
parchment tokens, so no default aesthetic ships. **Parchment is a visual language, not a skin** — which
is why no component CSS library is used at all. Every control skin, the `NumberField` and the track are
hand-written in Svelte scoped `<style>` reading the `@theme` variables via `var()`.

**Dark mode is one hand-authored "aged leather" palette**, ~16 tokens, swapped on `data-theme`. Not
inverted parchment: ground `#221a13`, ink `#f6ecd6`, wax red lightened to `#e07253` so it stays legible,
and the noise overlay flipped to `screen` at lower opacity. **Text size is a user setting** (16 / 18 / 21 /
24 px), because a parchment serif at a table needs to grow.

Fonts: self-hosted **`Cinzel:wght@600` (15.2 kB) + `EB Garamond:wght@400` (23.8 kB) = 38.1 kB**, latin
subset only, `font-display: swap`, serif fallbacks. **Never request discrete weights with `;`** — that
downloads the variable file twice; use `..` or a single weight. Verify ß and the umlauts render before
committing. **The latin subset is `U+0000–00FF`, which covers äöüß** — but it is the German terminology
(§15.2) that decides whether that holds: a canonical term needing a character outside the range forces a
second font file and reopens the 38.1 kB figure, so check the terms against the subset before the fonts
are considered settled. Texture is ~600 B of CSS gradients plus one `feTurbulence` data URI on a **fixed** backdrop —
**never a raster tile** (noise is incompressible; a 512² PNG costs 147–190 kB).

### 13.9 The rendering harness

Claude Code runs here as a **strictly-confined snap**: the host's `node` and `chromium` are visible under
`/var/lib/snapd/hostfs` but cannot be executed from a session. **Any session that touches UI must ask the
user to run the render harness rather than handing over unrendered markup.**
[`prototype/ui-layout/render.sh`](../andor-simulator/prototype/ui-layout/render.sh) is the working example — node syntax
check, eleven headless Chromium screenshots into `shots/`, and a console-error grep. The app starts
with every panel closed and the harness cannot click, so `index.html` also reads a **`panel=` query
parameter** (`panel=hero:warrior`, `panel=creature`, …) alongside `theme=` and `size=`, purely so a
config card can be screenshotted at all, and a **`run=<fights>`** parameter that starts one manual
run — §8.6's three tiers exist only after a run finishes, so without it the rail, which §8 calls the
app, is the one surface the harness never measures. **`storage=memory`** boots straight onto §14.10's
in-memory store, which keeps the app's mount time off the critical path and, because the screenshot and
the contrast rects come from two separate Chromium invocations, removes the window in which those two
could disagree about what was on screen.

*(Amended after ticket 14.)* **Under `--virtual-time-budget`, the worker shares the page's clock.**
This is the one platform fact the `run=` combos turn on, and it cost a day to find. The budget
fast-forwards the page the instant the main thread idles, so real-time async work — IndexedDB, and a
simulation worker alike — gets no real time to finish in. Two consequences, and the harness needs
both:

- **A pending request pauses the virtual clock**, so the harness holds one open (`/__wait?ms=N` in
  `scripts/serve.py`) to buy the worker real seconds. Measured: 2 000 fights need between 2 000 and
  2 500 ms; the harness holds 6 000.
- **A timer inside the worker is on that same virtual clock**, so holding it freezes the worker too.
  A fight loop yielding via `setTimeout(0)` stopped dead at 448 fights whether the harness bought 4
  seconds or 30. The worker yields through a **MessagePort** instead (§11.4), which is a task with no
  timer, and which is also the right answer away from the harness: nested `setTimeout(0)` is clamped
  to 4 ms past nesting level 5, costing ~6 s of pure idle across §12.2's 100 000-fight ceiling.

`.scratch/andor-simulator-build/probes/worker-loop-probe.html` measures the two yield mechanisms against each other, and
`scripts/rail-probe.sh` runs a single rail combo in seconds instead of the full sixteen.

**Every harness wait is on an event the app publishes, never on a delay.** `data-app-ready` marks the
composition root resolved; `data-run-complete` marks a run finished *with* an aggregate. Both are
required before the contrast pass will measure, and a missing one is an **error**, not a clean sheet
— a rail photographed mid-run scores a column that is not there yet. The first render of
the layout prototype found five defects and a `SyntaxError` that static checking had passed.

**The harness also runs the contrast pass** (§13.10). It is already driving Chromium over both palettes;
computing the ratio for every text node costs almost nothing, and it is what turns §13.10's contrast rule
from a promise into a number.

**Every combination is shot in both palettes, panels included.** With all panels closed the densest
markup in the app never renders, so several tokens are unreachable — the herb chip's holder line, the
use pips in wax, an inert item's dashed border, the willpower strip's unselectable 0 in ink-faint.
Wax and ink-faint are both tokens the leather palette re-tunes, so a parchment-only panel shot
measures the half that was never in doubt.

### 13.10 Accessibility

**The posture.** **Keyboard-complete is a hard requirement; screen-reader support is coherent, not
narrated.** Every control has a name, a role and a value; state that changes without focus is announced;
but no bespoke non-visual reading of a six-row round sheet with a live win chance is built. **Low-vision
support is the primary investment** — the text-size setting (§13.8) and the contrast rule below — because
it serves the user this app actually has: a phone at arm's length in whatever light the table has. An
unqualified WCAG AA claim across the app is deliberately **not** made; contrast and text scaling meet AA
as hard numbers, and the scope line above is stated out loud rather than left as an implicit gap. This is
the same posture §16.1 takes on testing the UI at all.

**The control idiom.** Three hand-built controls gave up native affordances for the same reason, and one
rule assigns each its role:

| the thing | what it is | role |
| --- | --- | --- |
| the **track** (§13.2) | a position on a scale | `slider` |
| the **die train's chips** (§10.7) | a closed set of alternatives | `radiogroup` |
| the **`NumberField`** (§13.3) | a bounded typed value | `spinbutton` |

The track and the chips are the instructive pair: both are a row of tappable cells, and they take
*opposite* roles because 1…20 is a scale while `6, 8, 10, 12` is not. A `radiogroup` for the track would
enumerate twenty options to set one number and would model cells as alternatives when they are positions;
a `slider` for the black die would imply values between its faces.

- **The track**: one tab stop, `aria-valuemin` / `valuemax` / `valuenow`, the key model in §13.2, and
  **`aria-valuetext` carrying the band** — *"17 von 20 — 4 Würfel"*. A track that reports "17" has thrown
  away the entire reason the widget is shaped like the printed board. Accessible name from the field
  label (*Willenskraft* / *Stärke*). Digit entry accumulates in a short buffer (~300 ms) and commits;
  `Escape` clears it.
- **The `NumberField`** owes back all four things the native control gave: `<input type="text"
  inputmode="numeric">` for the touch keypad — half of why `type="number"` is ever wanted — plus
  `role="spinbutton"` with the three `aria-value*` attributes, `↑`/`↓` stepping and `Home`/`End` to the
  bounds. **The `−`/`+` stay real focusable buttons with real names** (*"Stunden verringern"*), redundant
  with the arrows on purpose: two extra tab stops is a small price, and a switch- or voice-control user
  has no arrow keys.
- **The field is where validation lands.** A `validate()` issue (§6) sets `aria-invalid` and points
  `aria-describedby` at its text — which finally gives §6's *structured target* a rendering contract and
  not merely a data shape. A **rules remark** (§10.3) attaches the same way but is **`role="note"`, never
  an alert**: a remark that interrupts is an error by another name, and the whole point of the third
  category is that it assists rather than enforces.

**Focus versus live regions.** **A blocking moment moves focus; everything else is a polite
announcement.** §10.5 enumerates the blocking moments exhaustively — the row boundary, the archer's stop,
a waiting die, and Apply — so this rule is total rather than a heuristic, and the accessible reading of
`play` ends up being the structure of the sheet rather than a narration of it:

- the train stopping on a die moves focus into that die's chip group — and with the train *off* nothing
  blocks and nothing steals focus, so the non-visual reading of the toggle matches the visual one exactly;
- a resolved row announces politely — *"Thorald: 2 Würfel, 4 und 6 — Kampfwert 13"*;
- the live row carries `aria-current="step"` and `Next` moves focus to its heading;
- the last row resolving puts focus on **Apply**.

§10.12 makes the log the frozen sheets, so it inherits all of this and gets nothing bespoke.

**Contrast, and colour as a channel.** **The token yields, never the language.** Parchment survives; ink
is darkened and ground lightened until body text clears **4.5:1** and large text and UI boundaries clear
**3:1** against their real backdrop — noise overlay included, which means **the `feTurbulence` opacity is
capped by the measurement and not by taste**, since texture over text is precisely where this idiom
fails. §13.8 already set the precedent by lightening wax red for the dark palette. The single carve-out is
genuinely non-informational pixels (decorative rules, the texture itself away from text, disabled states,
and **colour emoji**, which paint their own rect so that the "background" behind one is the glyph and the
`color` scored against it was never drawn — safe only because §13.4 requires emoji **+ name, never emoji
alone**, so no emoji in this app is ever the sole carrier of anything; the harness's test for it is narrow
by design and leaves `●○`, `▴▾`, `±` and `×` scored).
A third "high contrast" palette is **refused**: a third hand-authored theme to keep in sync, and if
parchment cannot be made legible then parchment is the wrong language and an escape hatch does not fix
that. **Colour is never the only channel** — the track's green/parchment/red bands already carry the
written key `1–7: 2 Würfel …` (§13.2); that is the general rule, not a coincidence of one widget.

**Enforcement — three tiers, and no a11y test suite.**

1. `eslint-plugin-svelte`'s a11y rules are **errors and are never disabled inline**. They are on by
   default in Svelte 5 and already firing; a disable comment is the signal that a control has gone wrong.
2. The **render harness runs the contrast pass** over both palettes (§13.9).
3. Everything else — the keyboard models, the focus contract, `aria-valuetext`, the sparkline label — is
   a **spec section followed by hand**, consistent with §16.1's "the UI is barely tested".

One build-time obligation falls out rather than being decided: **`svelte-dnd-action`'s announcements are
English by default** and must be routed through `setAriaStrings()` into the Paraglide catalogue (§13.3).

---

## 14. Persistence (`storage`)

### 14.1 One live document

`odds` runs from the live battle's **round-0 snapshot**, so there is no separate configuration document.
`odds` means "the odds from the start", `autopilot`'s run means "from here", and **switching modes cannot
lose what you configured because there is only ever one thing configured**. Editing in `odds` at
`round: 0` edits the live state directly.

Rejected: two documents (two things to keep in sync, and the user edits the one they are not looking at)
and resetting the live state on entering `odds` (destroys a fight on a mode switch).

**The persisted live state carries every round snapshot, plus the full decision log, untrimmed.**
Persisting only the last snapshot would **silently remove** step-back mid-fight after a reload. Twenty
snapshots of a few KB is nothing, and a resumed battle is then indistinguishable from one that was never
reloaded. Log trimming is refused for the same reason it would bite: it would break the "why did it drink
the brew" panel exactly on the long fights where it is wanted. (`odds` produces neither, by §5.2.)

### 14.2 View versus adopt

Selecting a **history entry** opens it in a preview with a persistent banner *Viewing «name»*; the live
state is untouched. **Edits and steps are allowed while viewing** — "what if I had shielded here" is the
natural gesture and must not need ceremony — and **the first mutating act adopts** the entry as the live
state. Before it does, **the outgoing live state is written to history as an autosave.**

Adoption is therefore a **non-event**: the worst case costs one deletable entry, and **no sequence of
clicks can lose a fight.** Rejected: a read-only viewer (safe, but makes the gesture impossible) and
silent adoption with the previous live state discarded.

### 14.3 The store

One database `andor`, **four stores**:

- **`live`** — a single record at the fixed key `'live'`: `BattleState` (which carries this round's
  answers and the decision log), the snapshot list, the win-chance trace, the last aggregate, the current
  mode, and `appVersion` (= last written by). Overwritten every step.
- **`history`** — key `id`, `autoIncrement`. Monotonic, so "newest" needs no timestamp comparison and two
  saves in the same millisecond cannot collide. Indexes: `savedAt`, compound `[mode, savedAt]` for the
  filter, compound `[origin, savedAt]` for eviction.
- **`settings`** — key-value, one record per setting.
- **`meta`** — the `appVersion` that last opened the database, so a release is detectable without
  inspecting entries.

**The live state is its own store, not a magic row in `history`.** It is written thousands of times more
often, has no `savedAt` / `name` / `origin`, and keeping it out means **no history query can ever return —
or clobber — it.** Rejected: one `entries` store with a `kind` discriminator, where every index carries the
discriminator and one bad `openCursor` eats the live fight.

### 14.4 The entry

**One entry type for all three modes**, optional-by-mode fields left `null` / `[]`. A discriminated union
per mode was rejected: every reader would have to branch before reading `savedAt`, `name` and `mode` — the
only three fields the list view needs.

```ts
interface HistoryEntry {
  id: number                    // autoIncrement; newest = highest
  savedAt: number               // epoch ms
  name: string | null           // null = unnamed
  origin: 'manual' | 'auto'
  appVersion: string            // the version that CREATED it; never null, immutable
  mode: BattleMode
  state: BattleState            // carries its own schemaVersion; 'odds': the round-0 configuration
  snapshots: BattleState[]      // per round; empty for 'odds'
  decisionLog: LogEntry[]       // empty for 'odds'
  winChanceTrace: TracePoint[]  // §8.7; empty for 'odds' only
  aggregate: StoredAggregate | null   // null IS staleness 'absent'
  run: RunRecord | null         // 'odds': runSeed, fightsRun, elapsedMs, reason, stopping
}

interface TracePoint { round: number; winChance: number; halfWidth: number }

interface StoredAggregate {
  appVersion: string            // the version that COMPUTED these numbers
  staleness: 'current' | 'stale'
  fightsRun: number
  /* §8.5's payload */
}

interface RunRecord {
  runSeed: number
  fightsRun: number
  elapsedMs: number
  reason: 'cap' | 'precision' | 'budget' | 'ceiling' | 'user-stopped'
  stopping: Stopping
}
```

`staleness: 'absent'` is represented by `aggregate: null` rather than a marker on an empty object, so
`play`'s normal case is one null check instead of a string comparison.

**`stopping` is stored, not just `reason`.** Without it, an entry that stopped at 2 401 fights is
indistinguishable from a deliberate 2 401-fight manual run, and a later version comparing its
recomputation against the stored numbers could not tell whether a difference came from the rules changing
or from the target having been ±5 % that day. **A stop reason is not derivable from the aggregate's
counts.**

### 14.5 Two `appVersion`s, two meanings

`entry.appVersion` = **created by**, immutable, never null. `aggregate.appVersion` = **computed by**. On a
history entry they are equal in practice; **the live record is where they genuinely diverge** — it is
rewritten by v1.3 on the next step while still holding numbers v1.2 computed, and hoisting the stamp alone
would silently relabel them.

The **mismatch notice keys off `aggregate.appVersion`** (it is a claim about the numbers). Because
`appVersion` is the real app version, **an entry goes out of date on every release, not only on
number-moving ones** — so the notice is **informational**: it names both versions and offers a re-run
beside the stored numbers, and **never implies the stored numbers are wrong**.

**Every entry stores its numbers, `autopilot` and `play` included.** They are re-derivable in a second —
*from today's engine*. The point of storing them is that a later version's recomputation can be **compared
against what the app actually reported at the time**, after a rules correction or an auto-policy change.
An entry is a record of **what was said**, not only of what happened.

**Provenance when the numbers were not current at save time.** Superseded results stay on screen marked
stale, and `play` may have none, so Save can land against an aggregate belonging to an earlier state or
none at all. **Store what was on screen, with its provenance** — `staleness: 'current' | 'stale'`, or
`aggregate: null` for absent. An entry saved with `absent` is legal and simply has no numbers. Rejected:
running a simulation on save (a save gesture that takes eight seconds and is cancellable is not a save
gesture) and refusing to save (loses the fight, the one thing persistence must never do).

### 14.6 Writing

**Whole-document write on every step, through a single-writer queue.** An IndexedDB `put` in its own
transaction is atomic, so a killed tab leaves the *previous* live document intact — corruption is not
reachable. At most one write in flight; writes arriving during it collapse into one trailing write; an
unconditional flush on `pagehide` / `visibilitychange`.

**Whole-document rather than incremental**, because a partial update is the only way to invent an
inconsistent state. **No debounce timer** beyond in-flight coalescing: a fixed delay is a window in which a
crash loses the last decision.

### 14.7 The autosave ring

**Two autosave triggers**: the adopt-protection of §14.2, and **the moment a battle ends** (§10.13).

- The cap counts entries that are `origin: 'auto'` **and** `name === null`; `AUTOSAVE_KEEP = 100`. Manual
  saves and any **named** entry are exempt and never counted, so **nothing a user deliberately kept can be
  evicted**.
- **Pruning runs inside the same transaction that writes a new autosave** — never on a timer, never at
  startup — so an eviction is always attributable to an action the user just took. Walk
  `[origin, savedAt]` over `'auto'`, oldest first, deleting unnamed entries until the count is 100.
- **Naming an autosave promotes it.** `name` becomes non-null, it leaves the counted set immediately,
  nothing else changes: "keep this one" is a rename, not a separate concept.
- Actions: single delete, **Remove autosaves** (every `auto` **and** unnamed entry, leaving named autosaves
  alone), and clear-all (everything except the live state).

**Otherwise unbounded.** `navigator.storage.persist()` on the first save so the origin is not evicted under
pressure; `navigator.storage.estimate()` at startup and on any failed save, warning above
`STORAGE_WARN_FRACTION = 0.8` and **naming the numbers**, not a generic "storage full".

### 14.8 Migration and multiple tabs

- **`db.version` bumps only for stores and indexes; `onupgradeneeded` never touches entry contents.**
  State migration is **lazy, on read**, through §5.9's lenient reader, and **the migrated result is never
  written back unless the user adopts the entry**. A viewed old entry stays exactly as saved, and no
  release can mass-rewrite a user's history. The drop-warning rides on the loaded entry in memory; it is
  not persisted.
- **`onversionchange` closes the connection immediately after flushing the live state**, and the tab shows
  a blocking "a new version is available — reload" panel rather than continuing against a closed database.
  Correspondingly `onblocked` in the upgrading tab says "close the other tab" instead of hanging silently.
- **BroadcastChannel, versioned and ignorable.** Every live-state write announces itself; a tab receiving
  an announcement it did not send re-reads the live state and shows a brief "updated in another tab" note.
  Messages are `{ v: BROADCAST_VERSION, kind, … }`, and an unrecognised `v` or `kind` is **ignored, never
  thrown on** — a message is only ever a hint to re-read the database, so dropping one costs a stale tab,
  not data. Rejected: making the second tab read-only (needs a heartbeat to recover from a crashed owner)
  and ignoring multi-tab entirely (last-write-wins, silently).

### 14.9 Settings versus battle state

**`settings` holds only preferences that outlive a battle**: locale, theme, text size, manual fight count,
auto-run precision, auto-run delay, time budget, and the advanced-disclosure state.

**The current mode lives on the `live` record**, not in settings — it is a property of *this* fight.
**Policy defaults (`itemsPolicy`, the three thresholds) stay in the battle state and are never duplicated
as a global preference.**

**The live record keeps the last aggregate across a reload**, with its `staleness` and `appVersion`,
exactly as a history entry does. The numbers reappear immediately on restore, marked stale if the state has
since moved. Clearing on reload would make a reload look like a bug and throw away work that cost eight
seconds.

**Net effect: a reload restores the fight, the mode and the numbers; it does not restore which drawer was
open.**

### 14.10 When there is no storage

*(Added after ticket 14; the diagnosis corrected after it was measured properly.)*
**`openStorage()` is bounded, and the app boots without it.** `createAppState` is awaited before a
single pixel renders, so an `indexedDB.open` that throws or — worse — never calls back is not a
degraded app, it is a permanent loading message.

The real case is **Firefox's private windows, which throw from `indexedDB.open`**. The case that
*prompted* this — the render harness (§13.9) screenshotting *"Wird geladen ..."* for three tickets —
turned out to be a harness artefact rather than a browser one, and the first explanation of it was
wrong. IndexedDB is **not** blocked in headless Chromium; an early probe that said so had been run
over `file://`, where IDB is refused for opaque origins, and proved nothing. Over http it opens
fine. What actually starves it is `--virtual-time-budget`: **the page's clock fast-forwards the
moment the main thread idles, and real-time async work — IndexedDB and the simulation worker alike —
gets no real time to complete in.** One mechanism, two symptoms.

The bound stays regardless, because Firefox's throw is real and a browser without storage must get a
degraded app rather than a permanent loading message.

- The open races `STORAGE_OPEN_TIMEOUT_MS` (3 s, §3). On a throw or a timeout the session runs on
  **`createMemoryStorage()` — a full `AndorStorage` that ships**, not a test double: every method
  resolves, nothing rejects, and the whole thing dies with the tab.
- The timeout is deliberately generous because losing the race costs a session's persistence while
  omitting the bound costs the whole app. **The fallback is one-way** for the session: a connection
  that arrives late is not adopted, because the live document has already been bootstrapped and
  adopting it would mean deciding whose copy wins.
- **`AppState.storageAvailable` is `false` and the UI says so**, in words, above the config surface.
  A simulator that silently forgets the battle you just configured is worse than one that admits it
  cannot remember.
- **The harness asserts the app mounted** (`role="tablist"` present, the loading paragraph absent)
  and fails the run otherwise. A harness that cannot prove it measured the app must not report clean.

---

## 15. i18n, help copy, and the PWA shell

### 15.1 Messages

**Paraglide JS 2** via its Vite plugin. Compile-time messages, tree-shaken, **typed keys — and the typed
keys are the enforcement mechanism for "no hard-coded user-facing strings from the first commit"**, which a
hand-rolled catalogue would not give us. Both locales ship together; lazy-loading two languages to save
tens of kB in an offline-first PWA is a bad trade. Locale strategy `localStorage` → `preferredLanguage` →
`baseLocale: 'de'`, **no locale in the URL**. The switch lives in the Settings card.

Mode names are i18n keys off the persisted values: *Chancen* / *Autopilot* / *Spielen*.

### 15.2 Help copy is not in the catalogue

The ~30 `?` explanations run several paragraphs each and are the bulk of this app's words; as
`help_shield_p2`-shaped keys in one-line JSON they are miserable to write and worse to translate. They live
as **per-topic, per-locale Markdown** — `src/i18n/help/shield.de.md` — loaded with
`import.meta.glob('./help/*.md', { query: '?raw', eager: true })` and rendered by a **~30-line
paragraph/bold/list renderer**: no Markdown dependency, and no XSS surface because every byte is ours.
**A build-time check that every topic has both locales** replaces the type safety given up. Labels and
short strings stay in Paraglide. Per-locale Svelte components were rejected — they put rules copy behind a
compiler.

Measured: ~0.5–0.8 kB gzip per topic per locale, precached but never parsed at start-up.

**Writing and checking the words is the build effort's job, not the spec's** — the map ruled it
build-time work rather than a decision. Three obligations come with it:

- **German terms are the printed game's canonical terms.** *Willenskraft*, *Stärke*, *Hexenbräu*, the
  hero names — a translation invented at the keyboard will read as wrong to anyone who owns the game.
  Someone with the German edition checks them.
- **The help copy is ours.** §9.9's direction is not confined to the cards: explaining how a battle
  round works is fine, doing it in the rulebook's sentences is not. Every one of the ~30 topics is
  written from the mechanics, never transcribed, and whoever checks the terminology checks this at the
  same time.
- **A rules check.** The topics explain the game's own rules, so they can be *wrong*, and a modal that
  misstates a rule is worse than no modal. `GAME_RULES.md` is the authority to check them against.

### 15.3 Service worker and updates

**`vite-plugin-pwa`, `generateSW` mode, precaching everything.** The app makes no network request at all
after load, so there is no runtime-caching strategy to design: `globPatterns` covers JS, CSS, HTML, the two
woff2 files and the icons, with `navigateFallback: index.html`. **Sourcemaps ship but are not precached**
(the workbox glob excludes `.map`) — 967 kB raw of sourcemap against a 227 kB shipped total.

**`registerType: 'prompt'`** — an auto-update that reloads the page mid-round is unacceptable at a table.

**How an update surfaces**: a **slowly pulsing icon button — a lamp** — appears in the header next to the
history button. Tapping it opens a modal asking whether to switch to the new version, with *Yes* and
*Later*; **dismissing by tapping the background is identical to *Later***. Either way of declining closes
the modal and **leaves the lamp pulsing**. Reloading is safe by construction (the live state is persisted
every step), but an unapplied round sheet is not yet persisted, so **the reload stays the user's gesture**.
The update path must cooperate with §14.8: a new version reaching a tab mid-fight closes the database and
asks for a reload — **it must flush first**.

**Update checks** at startup and whenever the tab returns to the foreground, **throttled to at most one
check every 15 minutes**. No timer polling — the app is backgrounded constantly at a table, and a check
firing mid-fight buys nothing.

### 15.4 Manifest and icons

`name: "Kaemmelots Andor Kampfsimulator"` — the qualifier is **deliberate distance from the official Andor
branding** — `short_name: "Andor-Sim"`. `display: 'standalone'`, `orientation: 'any'` (the ≥1000 px layout
is real and tablets are landscape), `lang: 'de'`, `theme_color` the parchment surface token with
`background_color` matching so the splash never flashes white.

Icons: **one SVG source**, script-generated to 192/512 PNG plus a 512 `maskable` and an
`apple-touch-icon`. A placeholder mark (a `Cinzel` "A" on parchment) ships from the first commit; replacing
it is a file swap and needs no decision.

Fonts live in **`public/fonts/` with stable filenames**, preloaded from `index.html` via `%BASE_URL%` —
two immutable woff2 files beat a build-time HTML transform that would be needed to name content-hashed
files, and the service worker's precache manifest revisions them anyway. `@font-face` in `styles/app.css`,
`font-display: swap`, explicit `unicode-range` for the latin subset.

---

## 16. Testing and performance

### 16.1 Test layout

Colocated `*.test.ts` beside each module — a seam and its tests move together.

**Depth** (settled: "engine tested hard, UI barely"):

- `engine/*` — unit tests per seam, plus the golden fixtures below. `src/engine/**` runs as **its own
  Vitest project under `environment: 'node'`**, which is half of §2.3's enforcement.
- `stats` and `validate` — unit-tested as pure functions.
- **`storage` is genuinely tested against `fake-indexeddb`**: the schema upgrade path, the lenient reader
  dropping unknown fields, the higher-major read-only path, and the autosave-ring pruning inside the write
  transaction — **because those four are where a bug destroys a saved fight without ever throwing**.
- `worker/sim.worker`'s messaging is **not** tested (its interesting logic is in `stats`).
- `ui` gets nothing beyond `svelte-check`, the ESLint a11y rules, and the render harness's **contrast
  pass** (§13.9). There is no accessibility test suite; §13.10 is followed by hand.

Vitest is **local only, no CI**.

### 16.2 Golden fights

**Committed JSON fixtures, never Vitest snapshots.** A golden fight is evidence about the rules, and a file
that silently rewrites itself under `-u` has exactly the wrong property for that.
`src/engine/__fixtures__/`, each `{ description, state, seed, expectedLog, expectedOutcome }`, produced by
`pnpm fixtures:record` and then **read and approved by a human in the diff**.

Test values from the `vibe-coded` Python simulator enter **only as individually justified fixtures**.

### 16.3 Tests the rulings specifically owe

- **The rune stone comes out black for every shipped row** (§7.6) — the assumption becomes visible the
  moment a row changes.
- **The eight expectation assertions** of §5.10.
- **Determinism**: same seed twice identical, round for round.
- `reseed` returns a **deep, independent** state — fight *n* never inherits fight *n−1*'s item uses.
- The engine plays on from an arbitrarily edited mid-battle state (§5.3).
- **The differential test against a fused fast path is never owed** (§5.1).

### 16.4 The measured budget

10 000 fights, median of 3, warm:

| workload | rounds/fight | yields | desktop ms | phone ms |
| --- | --: | --: | --: | --: |
| 2 heroes vs gor | 1.00 | 40 084 | 17 | 21 |
| 4 heroes vs troll | 1.01 | 130 381 | 74 | 80 |
| 4 heroes contested | 2.66 | 342 445 | 178 | **169–184** |
| 4 heroes, stalemate | 3.11 | 394 941 | 186 | 195 |
| 4 heroes vs dragon | 5.85 | 843 959 | 365–394 | **416** |

100 000 fights extrapolates to ~1.8 s contested and ~4 s dragon. **The mid-range phone is a documented ×3
multiplier, not a measurement** — the devices that ran the suite do 20 M integer ops in 33–49 ms, which is
flagship-class. **This is a stated assumption: one run on a genuinely mid-range phone replaces it** without
invalidating anything else.

Adaptive stopping (§12.3) brings the auto-run cases well inside the 400 ms debounce.

### 16.5 The bundle

| | |
| --- | --: |
| entry chunk | 125.6 kB raw / **42.6 gzip** / 37.9 brotli |
| CSS | 19.7 / **5.3** / 4.6 |
| worker | 12.9 / 4.6 / 4.3 |
| service worker | 22.3 / 8.4 / 7.5 |
| fonts | 38.1 raw |
| help chunks | ~0.5–0.8 gzip each |
| **shipped total** | 226.9 raw / **104.0 gzip** / 96.6 brotli |
| **first paint** | **86.3 gzip** / 80.8 brotli |

Emitted CSS at 5.3 kB gzip with the theme zeroed confirms Tailwind v4 is nearly free here. `bits-ui` was
dropped for **−29.5 kB gzip** (larger than the 23.1 predicted, because it was also holding parts of the
Svelte runtime alive).

### 16.6 Measurement hazards — do not repeat these

- **Ordering drift dominates.** A single timing put the tight loop 16.7 % ahead of the baseline; with a
  median of 3 and a drift-check baseline it collapsed to ~1 %. **Never rule on a single timing**, and read
  every variant against the **drift-check row**, not the ladder row.
- **The first row is cold.** A cold run manufactured a decision-log cost of **+27.3 %** that the warm run
  put at **+1.4 %** — the single largest error the budget ticket made, and it survived only because it was
  a satisfying result. **Always run a discarded warm-up first.**
- **Pick a workload that lasts.** Four heroes crush a troll in 1.01 rounds — arithmetically correct and it
  measures nothing.
- **Watch the sanity line.** Print win chance, mean rounds and aborted share on purpose; a 100.0 % win at
  1.01 rounds is what exposed the troll workload.

---

## 17. Reconciliations made while assembling

Each of these is a place where two resolved tickets disagreed on wording, naming or placement, and where
exactly one reading survives the rest of the map. They are **reconciled here, not re-decided**; the losing
reading is named so nobody re-derives it from the older ticket.

1. **`aggregate` is `stats`, top-level, both threads.** [Engine architecture](../andor-simulator/issues/03-engine-architecture.md)
   listed it as a worker-side seam; [Toolchain](../andor-simulator/issues/12-toolchain-and-pwa.md) corrected it, and three
   settled decisions need it main-thread. §2.4.

2. **The round histogram has 20 bins, not 21.** Four tickets say "bins 1…20 plus a `20+` overflow" and
   "21 histogram bins". [Domain model](../andor-simulator/issues/07-domain-model-and-config.md) then set
   `SAFETY_ROUND_LIMIT = 20`, which makes rounds ∈ 1…20 and **the overflow bin unreachable**. The spec drops
   it. If the limit is ever raised, the bin comes back with it.

3. **`health.current` for a `'lives'` creature is not a field.** [The dragon](../andor-simulator/issues/13-dragon.md) derives
   it from `dragonCards.length`, but [Domain model](../andor-simulator/issues/07-domain-model-and-config.md)'s schema still
   declares `health: { unit; current }` for both. Under "if it can be computed, it is not stored", the type
   becomes the small union of §4.3 — `{ unit: 'lives' }` carries no `current`. The lenient reader drops a
   stale `current` on a `'lives'` creature without a warning, since it was never authoritative.

4. **`manualDice` is renamed `dieTrainWaits`.** [Mode C](../andor-simulator/issues/11-mode-c-ux.md) redefined the toggle from
   *may I override* (always true in `play`) to *does the die train wait*. The old name now describes
   something else, and a field name that lies is worse than a rename in a schema that has not shipped.

5. **`RunRecord.userStopped` is replaced by `reason`.** [Statistics](../andor-simulator/issues/06-statistics-and-reporting.md)
   asked for a boolean partial-flag; [Adaptive simulation count](../andor-simulator/issues/18-adaptive-simulation-count.md)
   made `reason` a five-value enum of which `user-stopped` is one. The boolean is strictly less
   informative.

6. **`strengthThreshold` is a `PolicySettings` field, not a bare constant.**
   [Which dragon-card effects a shield can block](../andor-simulator/issues/16-shield-vs-dragon-cards.md) says it "lives in
   `config.ts` beside `shieldThreshold` and `brewThreshold`" — but those two are **battle-state fields whose
   defaults live in `config.ts`**, and `GAME_RULES.md`'s appendix lists the strength threshold under
   *worth exposing as settings*. It follows the other two exactly: `DEFAULT_STRENGTH_THRESHOLD = 1` in
   `config.ts`, the live value in `state.policy`.

7. **Hero `locks` drops its `herb` boolean.** [Domain model](../andor-simulator/issues/07-domain-model-and-config.md) ruling 18
   gave each hero three lock booleans; [UI layout](../andor-simulator/issues/10-ui-layout-prototype.md) moved the herb lock
   **onto the token**, since the three tokens are worth different amounts. Keeping both would be two places
   to ask the same question.

---

## 18. Suggested build order

Not a ruling — the dependency matrix and the seams already fix what must exist before what. This is the
order in which the seams stop being stubs.

1. `config`, `domain` (types, `HERO_BOARDS`, presets, `DRAGON_CARDS`), `rng`, `expectations` — all pure,
   all directly testable, and §16.3's assertions land here.
2. `dice`, then `battle` for a **willpower** creature: `R1`–`R8`, `R11`, snapshots, the log, `reseed`.
   Golden fixtures start here.
3. `policy` for the nine non-dragon decision points; `validate`.
4. `stats`, then `protocol` and `worker/` — `odds` is now end-to-end and headless.
5. `storage` against `fake-indexeddb`.
6. `state` + `ui`: the four cards, the track, the rail, `odds`. Render harness from the first screen.
7. `autopilot` and `play`: the round sheet, replay, the die train, step-back, the log.
8. The dragon: `health.unit === 'lives'` in `battle`, `DP-CARD` in `policy`, the stack editor, the
   item-loss statistic.
9. PWA shell, i18n catalogue, the ~30 help topics.
