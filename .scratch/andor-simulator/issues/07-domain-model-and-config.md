# Domain model and configuration schema

Type: grilling
Status: resolved
Blocked by: 01

## Question

What are the data types this application is built from, and what exactly can the user configure?

Settled: the four base heroes, each at most once, 1–4 of them, in a drag-reorderable order that determines rolling order. Player count defaults to hero count clamped 2–4 and is independently overridable. Board values, items, item counts, allies, participation, order, hours, overtime and retreat are all always visible; global policies may sit behind an advanced disclosure. Custom creatures get name, strength, willpower, a dice table and a free-text note — nothing more; the dragon stays a special case.

Open:

- **The type of a hero** — how the board's die-count rows (2/3/4 for the warrior, and the wizard's constant 1) are expressed, and how the archer's and wizard's abilities attach without special-casing them everywhere.
- **The type of a creature** — one shape covering gor through dragon, or a discriminated union? The dragon has lives rather than willpower and fixed dice regardless; the tower skral takes its strength from a legend card. Where do those live without generalising into the boss framework the map ruled out of scope?
- **Configuration versus battle state.** Charting settled that config *is* a battle state — a fresh fight is the state where nothing has happened. Confirm that unification survives contact with the type system, or find where it breaks.
- **Board limits** — willpower 1–20, strength 1–14, the creature strength fields, and the fact that allies' 4 points sit *on top* of the hero's 14. What is enforced by types, what by validation, and what not at all.
- **Item modelling** — the helm's permanence versus the brew's two half-portions, the herb's two uses, the shield's uses, the three rune stones as a single capability, and the constraint that helm and brew cannot combine.
- **Identity** — what identifies a hero within a battle when two configurations differ only by order.

Update `CONTEXT.md` inline as terms settle.

## From the decision-point audit

From §5 of [`research/decision-points.md`](../research/decision-points.md):

- Q25 Allies — may one hero hold both (+8)? May two heroes each have the same ally? (§5-Simulator's "an ally bypasses the 14 cap" is a **rules** fact, not policy.)
- Q26 Confirm item uses are per battle, that nothing replenishes them except dragon card 3, and that no item-transfer decision point is needed.
- Q28 §1-Simulator's 10 000-round safety limit: with 7 hours + 3 overtime a hero can fight at most 10 rounds, so it looks unreachable. Keep it, and what outcome does it report?

The 20 decision points carry stable IDs (`DP-RETREAT`, `DP-OVERTIME`, `DP-RUNESTONE`, `DP-ARCHER-STOP`, `DP-WIZARD-FLIP`, `DP-HELM-SUM`, `DP-BREW`, `DP-HERB`, `DP-SHIELD`, plus ten dragon-card decisions) — adopt these as the domain vocabulary.

## From the round-mechanics adjudication

[`15`](15-round-mechanics-adjudication.md) sharpened the item model and added one new configurable
concept. Both land in this ticket's type design:

- **Herbs are three distinct tokens, not a counter.** One +3 and two +4, each usable once, each either
  unassigned or held by exactly one hero — so a group can never field more than three herbs and never
  two +3s. The bonus goes on the hero's **strength**, not his die value. This kills the "herb: 2 uses"
  shape the ticket assumed and asks a real modelling question: is the shield's 2 uses the same shape as
  the brew's 2 half-portions, and is *neither* the same shape as a set of distinct herb tokens?
- **`DP-HELM-SUM` is gone**; the helm is resolved arithmetically and never yields. Helm and brew stay
  mutually exclusive.
- **The 1–14 strength track caps only a hero's *permanent* strength.** The ally's +4 and a herb's bonus
  layer on top, so a hero can contribute 21. Validation applies to the configured value only — the
  engine never polices the total mid-round. Same question for willpower and the temporary modifier below.
- **Locking depletable items.** The user must be able to forbid the auto-policy from spending brew, herb
  and shield in modes A and B. The *policy shape* is [`04`](04-auto-policy.md)'s; the **configuration
  surface** is this ticket's — where the lock lives in the battle state, whether it is per item kind or
  per hero, and whether it belongs with the global policies behind the advanced disclosure or beside
  each item.
- **Temporary modifiers.** Each hero gets a free integer modifier on strength and on willpower, positive
  or negative, added on top of the permanent values and **reset to 0 after every battle round**. It
  exists so unknown items from newer editions can be represented without modelling them. Decide its
  place in the hero type and in the serialised battle state; its *semantics within a round* (whether a
  willpower modifier shifts the die-count row, what a negative one does to knock-out) are
  [`03`](03-engine-architecture.md)'s.

## From the engine architecture

[`03`](03-engine-architecture.md) fixed the battle-state shape; three consequences land here:

- **The creature carries a temporary modifier too** — a strength term and a willpower buffer,
  cleared per round, its die row reading effective willpower exactly as a hero's does.
- **`playerCountOverride: number | null`**, not a stored player count. The effective value is
  `override ?? clamp(configuredHeroCount, 2, 4)`, computed from the hero list **fixed at battle
  start** and never from live participation, so heroes leaving cannot drop the dragon's legend-card
  strength.
- **Item-lock flags live in hero state**, alongside remaining uses, for the depletable items the
  user forbids the auto-policy to spend.

Also note the two terms `CONTEXT.md` now separates: **current willpower** (the persistent pool) and
**effective willpower** (pool + remaining modifier). The 1–14 strength track and the willpower track
constrain the *configured* permanent values only.

## Answer

Grilled over two rounds; all sixteen questions ruled. Two rulings overturned the recommendation
(the safety limit, and inert items), and one — **the ally is a group bonus** — changed the model
outright and sent a fifth correction to [`02`](02-rewrite-game-rules.md).

### 1. Heroes

1. **`kind` plus a static hero-board table (Q1).** The battle state stores only
   `kind: 'warrior' | 'archer' | 'dwarf' | 'wizard'`; a code-side `HERO_BOARDS` table supplies the
   die-count row and the abilities. The four heroes are fixed by the map and expansion heroes are
   out of scope, so self-describing hero records would buy reproducibility we never spend. **The
   engine branches on capability predicates, never on `kind`** — `board.rollsOneAtATime`,
   `board.mayFlipOneDie`, `board.helmEffective` — so the two dozen `if (kind === 'archer')` sites
   never appear.
2. **Die-count rows are not user-editable (Q1).** They are board facts. A hero's dice change only by
   moving him between willpower bands, and the **willpower temporary modifier** already does exactly
   that ([`03`](03-engine-architecture.md) ruling 14), which covers "an item we do not model changed
   his dice".
3. **`kind` is the hero's identity; array position is the order (Q7).** Uniqueness is a rule of the
   map, not an accident, so a generated id would be a second identity to keep in sync for nothing.
   The index is explicitly *not* identity: reordering must never repoint a decision-log entry.
   Consequence: per-hero statistics are keyed by `kind` and therefore **directly comparable across
   runs**, and the drag-reorder list has a stable key for free.

### 2. Creatures

4. **One shape, gor through dragon; no discriminated union (Q2).** The union tempts a
   `kind: 'custom-boss'` widening, which is the boss framework the map ruled out of scope. Two
   differences carry the dragon:
   - **The dice table dissolves the "always 3 black dice" special case.** Every creature has
     `dice: { die: 'd6' | 'black', counts: [n, n | null, n | null] }` — wardrak `black [1, 2, null]`,
     troll `d6 [2, 3, 3]`, dragon `black [3, 3, 3]`. The `null` *is* §9's "no field on the display".
   - **`health: { unit: 'willpower' | 'lives', current }`.** `unit: 'lives'` is the whole of the
     dragon's difference: one life lost per lost round however large the difference, and a card
     stack. A separate `lossRule` field was drafted and **dropped** — it is derivable from `unit`,
     and [`03`](03-engine-architecture.md)'s rule is that derivable state is not stored.
5. **Presets are form fillers, not resolutions (Q3).** The state stores `strength`, `health` and
   `dice` as plain resolved numbers; `presetKind` survives only as a **label** (the i18n name, and
   the dragon's cards). Choosing a preset, or changing `difficulty` or the player count, **re-fills
   the fields**; editing a field afterwards simply wins. This makes §11-Simulator's "an explicit
   `str=` wins over the legend card" a UI act rather than a resolution rule, and it **kills the
   `strengthOverride: number | null` layer** — the number is the field. It also resolves the
   collision between "if it can be computed it is not stored" and "the engine holds no invariants":
   deriving would silently restring the dragon's strength mid-fight when a hero list is edited.
6. **A custom creature is a creature with no preset behind it.** Name and free-text note are fields
   on every creature; `presetKind: null` is the only thing that makes one custom. No second type.

### 3. Allies — the model changed

7. **An ally adds +4 to the *group's* collective battle value, not to a hero (Q8, ruled by the
   user).** `allies: { thorald: boolean, dwarves: boolean }` sits on the **battle state** with no
   hero association at all. Attaching an ally to a hero who does not matter to the arithmetic is a
   display that lies.
8. **The bonus is unconditional.** It stands as long as any hero is still fighting; a knock-out or a
   retreat cannot take it away. Under the old per-hero reading, losing the holder lost the points.
9. **Two clauses of `GAME_RULES.md` are now wrong**, routed to [`02`](02-rewrite-game-rules.md) as a
   **fifth error** beside the four [`15`](15-round-mechanics-adjudication.md) found:
   - §5-Simulator, *"the 4 strength points … come on top of the hero's 14"* — there is no hero cap to
     come on top of. (Note this was one of the eight `Simulator` blocks [`01`](01-decision-point-catalogue.md)
     flagged as a **mislabelled rules fact**; it turns out to be a mislabelled *wrong* rules fact.)
   - §12.2-Simulator, *"'strongest' counts Prince Thorald and the shield dwarves"* — dead text. On
     dragon card 1, "strongest" is simply the highest strength track.
10. **A validation dividend.** With allies off the hero record, a hero's strength exceeds 14 only by
    a **herb** bonus, mid-round. The 1–14 check on configured strength therefore has exactly one
    documented exception instead of two.

### 4. Configuration *is* a battle state — and `start()` stops existing

11. **One type, no holes, no nullable seed (Q4).** A configuration draws its seed and PRNG state on
    creation and shuffles the dragon stack immediately; it sits at `round: 0`, and `step()` on a
    round-0 state runs round 1. This settles the contradiction between the map's "config *is* a
    battle state" and [`03`](03-engine-architecture.md)'s `start(config) → BattleState` seam: the
    seam is **removed**.
12. **Mode A calls `reseed(state, seed)`, not `start(config)`.** A pure function replacing seed and
    PRNG state and re-drawing the card order — the only thing `start()` actually did. The mode-A
    loop's fight-to-fight independence becomes explicit rather than a side effect of construction.
    Cost: configuring a battle you never run burns a seed, which is free.
13. **The engine never reads the player count, the difficulty or the preset (Q11).** They are inputs
    to the form-filling step of ruling 5, which happens before `step()` ever runs. `difficulty` and
    `playerCountOverride` are **persisted configuration inputs with no engine meaning** — kept so a
    restored battle shows the setup it was built from and can be re-filled. This **dissolves**
    [`03`](03-engine-architecture.md)'s "fixed at battle start, never from live participation" rule:
    the effective player count `override ?? clamp(configuredHeroCount, 2, 4)` is computed **in the UI
    at the moment the form is re-filled**, so "heroes leaving must not drop the dragon's strength"
    becomes structurally impossible rather than defended against.
14. **Seeds: a run seed, with per-fight seeds derived (Q12).** `deriveFightSeed(runSeed, i)`. One
    hash call per fight buys the ability to hand **any single fight** to mode C as a live battle —
    the affordance that makes "3 % of fights did not terminate" actionable instead of merely
    reported. A single continuous stream would make an individual fight reachable only by replay,
    which [`03`](03-engine-architecture.md) explicitly refused to support. The seed is a **uint32,
    displayed base 36** so it stays short enough to write on paper.

### 5. Items

15. **The three depletables keep three different shapes (Q5).** `helm: boolean`,
    `runeStones: boolean`, `brewPortions: 0 | 1 | 2`, `shieldUses: 0 | 1 | 2`, `herbs: HerbToken[]`.
    Brew and shield look alike and were deliberately **not** unified into a `uses` counter: a brew
    portion is spent per doubling, a shield use does one job per round
    ([`15`](15-round-mechanics-adjudication.md)) — unifying invites code that treats them
    interchangeably at exactly the point they diverge.
16. **Herb tokens live on the hero (Q5).** A group-level token store would make "two +3 herbs"
    unrepresentable rather than merely invalid, but it puts a hero's items in two places and every
    item lookup pays for it. Uniqueness is a validation warning instead. A token is `{ bonus: 3 | 4 }`
    with **no id** — the two +4s are interchangeable, so the decision log referencing hero + bonus is
    unambiguous enough.
17. **Item uses are per battle; nothing replenishes them but dragon card 3; items never change hands
    during a fight (Q5, audit Q26 confirmed).** There is therefore **no item-transfer decision
    point**.
18. **Item locks are per hero, per item kind, rendered beside the item (Q6).** Three booleans per
    hero (`brew`, `herb`, `shield`). **Superseded in part by [`10`](10-ui-layout-prototype.md):** the
    herb lock is **per token**, not one boolean per hero — the three tokens are worth different
    amounts and you save the +4 while spending the +3. A token is held by at most one hero, so the
    lock lives on the token record and stays equivalent to per-hero-per-item-kind for brew and
    shield. The table case is per hero — you are holding *that* hero's last
    brew for the fight after this one. A lock beside the item needs no legend; a global one behind
    an advanced disclosure is a mode you forget you set. `itemsPolicy: 'never'` remains the coarse
    hammer. Locks bind the **auto-policy only**, so mode C ignores them.

### 6. Limits, validation and illegal states

19. **A separate `validate` module; plain `number` everywhere; no branded types (Q9).** Branding
    fights two settled rules at once — every field is editable mid-battle, and
    [`03`](03-engine-architecture.md)'s reader must never fail to load. A parse that can reject is
    precisely what a lenient reader forbids.
20. **Issue shape: a structured target, not a string field path (Q14).**
    `{ severity, code, params, target }`, where `target` is a tagged union
    (`{ kind: 'hero', hero, field }` / `{ kind: 'creature', field }` / `{ kind: 'group', field }`).
    A stringly-typed path is unchecked against the state shape and has to be parsed back apart by
    the renderer. `code` + `params` go through the i18n catalogue — **no issue ever carries a
    message**, which is what "no hard-coded user-facing strings from the first commit" means here.
21. **Validation runs on every state change, not on submit.** It is a pure function over a small
    object; keeping the issue list in derived state is what makes a warning appear beside a field
    *as you type*.
22. **Errors block the Run button; warnings block nothing** — not running, not loading a history
    entry. **Error** means there is nothing to simulate (no participating heroes; a creature already
    at 0 health in a round-0 state). Everything else is a **warning**: strength off 1–14, willpower
    off 1–20, a creature strength with no field on the display (§9-Simulator's *refusal* is
    downgraded — custom creatures and unmodelled legend variants are real), a dragon stack whose
    length disagrees with its lives.
23. **Inert combinations are offered in the UI and warned about (Q16, ruled by the user, overturning
    the recommendation).** The reason is a rules fact the document never states: **carrying an item
    that does nothing for its bearer is legal**, because items pass between heroes outside a fight.
    So an archer *may* be configured with a helm; the warning reads "no effect for this hero", a
    distinct code from an invalid value. This is categorically different from **two +3 herbs** or a
    **second Prince Thorald**, which are tokens that do not exist — those stay structurally
    unrepresentable (the ally is a boolean) or warned as impossible (the herb). The engine honours
    whatever the state says, including the archer's helm, which it simply never reads.
24. **The safety round limit is 20, a module constant (audit Q28; user overturned the recommended
    100).** Not in the state, not configurable, no schema field to version. A legitimate battle
    cannot exceed ~10 rounds (7 hours + 3 overtime), so 20 is already generous headroom; §1-Simulator's
    10 000 is a number chosen for a machine, and a mode-A run that aborts 3 % of the time would spend
    500× the work discovering what 20 rounds already proved. Hitting it yields the **aborted**
    outcome ([`03`](03-engine-architecture.md) ruling 5). Routed to [`02`](02-rewrite-game-rules.md)
    as a `Simulator`-section update.

### 7. The schema

Static, code-side, never serialised:

```ts
type HeroKind = 'warrior' | 'archer' | 'dwarf' | 'wizard'

interface HeroBoard {                  // HERO_BOARDS: Record<HeroKind, HeroBoard>
  dieCounts: [number, number, number]  // willpower bands 1-6, 7-13, 14-20
  rollsOneAtATime: boolean             // archer
  mayFlipOneDie: boolean               // wizard
  helmEffective: boolean               // false for archer and wizard - warning, not a ban
}

interface DiceTable {
  die: 'd6' | 'black'
  counts: [number, number | null, number | null]   // null = no field on the display
}
```

Serialised battle state:

```ts
interface BattleState {
  schemaVersion: string                // semver, one number (03 ruling 8)
  seed: number                         // uint32, displayed base 36
  prngState: PrngState
  round: number                        // 0 = configured, never stepped
  outcome: 'creature-defeated' | 'heroes-defeated' | 'withdrawal' | 'aborted' | null
  manualDice: boolean                  // mode C only (03 ruling 12)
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
  wpModifier: number                   // remaining buffer, cleared at round end
  strModifier: number
  hours: number
  overtime: number
  retreatThreshold: number             // 0 = fight until knocked out
  items: {
    helm: boolean
    runeStones: boolean
    brewPortions: 0 | 1 | 2
    shieldUses: 0 | 1 | 2
    herbs: Array<{ bonus: 3 | 4 }>
  }
  locks: { brew: boolean; herb: boolean; shield: boolean }
}

interface CreatureState {
  presetKind: CreaturePreset | null    // label only: i18n name + the dragon's cards
  name: string | null                  // custom name; null = the preset's translated name
  note: string
  strength: number
  health: { unit: 'willpower' | 'lives'; current: number }
  dice: DiceTable
  wpModifier: number
  strModifier: number
  dragonCards: CardId[] | null         // null = not a dragon, or cards switched off
}

interface SetupInputs {                // inputs to form-filling, never to arithmetic
  difficulty: 'easy' | 'normal'
  playerCountOverride: number | null
}

interface PolicySettings {
  itemsPolicy: 'auto' | 'always' | 'never'
  shieldThreshold: number              // default 5
  brewThreshold: number                // default 3
}
```

**Derived, therefore absent** (the rule from [`03`](03-engine-architecture.md) ruling 6): die-count
rows, effective willpower and strength, the collective battle value, every expectation, the effective
player count, whether a creature is a dragon (`health.unit === 'lives'`), and the loss rule. The
battle **mode** is likewise not in the state — it is a property of the driver, and history entries
record it separately.

25. **The dragon card stack is a plain array used as a queue (Q13).** `dragonCards: CardId[]`, draw
    at index 0, removed on a win, moved to the bottom on a draw or a loss. An immutable order plus a
    cursor cannot express a rotation without also tracking the rotations — the same array with extra
    steps. **Duplicates are allowed**, so §12.1-Simulator's "filled up with further shuffled copies"
    for a dragon with lives ≠ 5 needs no special case: `[c3, c1, c5, c2, c4, c1, c4]`. `null` doubles
    as `--no-dragon-cards`. Behaviour stays [`13`](13-dragon.md)'s.
    **Superseded in part by [`13`](13-dragon.md):** the cards can never be switched off, so `null` is
    gone — `dragonCards: CardId[]`, always present, empty for a willpower creature, and the lenient
    reader coerces a missing or `null` field to `[]` with a warning. There are always five lives at
    battle start and the stack is always a **subset of distinct cards**, so duplicates are no longer
    *allowed* but merely **tolerated** as a validation warning, for the reader's sake. Two further
    changes: `health.current` for a `'lives'` creature is **derived from the stack length** rather than
    stored beside it (removing the disagreement warning along with the field it guarded), and a new
    **`dragonCardsPinned: boolean`** governs whether `reseed` reshuffles — without it a user-stated
    stack would be reshuffled away in every simulated fight. A new creature field
    **`cardWillpowerGain: number`**, preset-filled from player count, keeps card 1's 4/3/2 gain out of
    the engine and this ruling's "the engine never reads player count" intact.
26. **The 19 decision-point IDs are the domain vocabulary**, adopted verbatim from
    [`01`](01-decision-point-catalogue.md) as a `DecisionPointId` union: `DP-RETREAT`, `DP-OVERTIME`,
    `DP-RUNESTONE`, `DP-ARCHER-STOP`, `DP-WIZARD-FLIP`, `DP-BREW`, `DP-HERB`, `DP-SHIELD`,
    `DP-CARD1-STRENGTH`, `DP-CARD1-WP`, `DP-CARD2-WIN`, `DP-CARD2-DL`, `DP-CARD3-REFILL`,
    `DP-CARD3-RAISE`, `DP-CARD4-EXCHANGE`, `DP-CARD5-WIN`, `DP-CARD5-DRAW`, `DP-CARD5-LOSE`, and
    `DP-HELM-SUM` **deleted** by [`15`](15-round-mechanics-adjudication.md).

Two seams join [`03`](03-engine-architecture.md)'s six: **`domain`** (the types, `HERO_BOARDS`, the
creature presets and legend-card tables) and **`validate`** (pure, UI-facing, imported by neither the
engine nor the worker).

### Routed elsewhere

- [*Rewrite GAME_RULES.md*](02-rewrite-game-rules.md): a **fifth error** — the ally is a group bonus,
  invalidating §5-Simulator's "on top of the hero's 14" and §12.2-Simulator's "'strongest' counts
  Prince Thorald and the shield dwarves". Plus two `Simulator` updates: the safety limit is **20**,
  and §9-Simulator's refusal of an off-display creature strength becomes a warning. Worth stating
  outright in the rewrite: **carrying an item that is inert for its bearer is legal**.
- [*The auto-policy*](04-auto-policy.md): item locks are per hero per item kind and bind the policy
  only; the policy must ignore an inert item (an archer's helm) rather than trusting configuration.
- [*Statistics*](06-statistics-and-reporting.md): per-fight seeds are derivable, so "open the fight
  that aborted" in mode C is available if the panel wants it.
- [*Persistence*](08-persistence.md): the schema above is what is stored; `setup` and `presetKind`
  are persisted despite having no engine meaning.
- [*UI layout*](10-ui-layout-prototype.md): allies are a **group-level** control, not a hero one;
  presets, difficulty and player count are form fillers that re-fill creature fields on change; and
  validation issues render inline from `code` + `params` + `target`, warnings never blocking.
- [*The dragon*](13-dragon.md): the card stack is a mutating queue of card ids. **Since resolved, and
  it amended this ticket** — see ruling 25: no `null`, no duplicates, lives derived from stack length,
  plus `dragonCardsPinned` and `cardWillpowerGain`.
- [*Worker protocol*](05-worker-protocol.md): a run carries one **run seed**; the worker derives each
  fight's seed by index, so a fight is identifiable in a streamed result.
