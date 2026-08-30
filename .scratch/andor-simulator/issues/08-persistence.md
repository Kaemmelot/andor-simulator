# Persistence: IndexedDB schema, live state and history

Type: grilling
Status: resolved
Blocked by: 03, 07

## Question

What is stored, in what shape, and what are the exact semantics of the live state versus the history?

Settled: IndexedDB. The **live state** is auto-persisted after every step and shown pinned as the newest, special entry. **History entries** are user-saved and carry a timestamp, an optional user-provided name, their mode, the seed and the decision log; the list is filterable by mode with an "all" option, and entries can be deleted singly or all at once. Selecting a history entry **restores it for viewing without overwriting the live state**, so the user can look at an old fight and come back — but if they then simulate something from it, that becomes the new live state. Mode C persists every step; mode A stores the results of a run, never the individual fights.

Open:

- **Object stores and indexes** — how many stores, what the keys are, and what index serves the mode filter and reverse-chronological listing.
- **The exact "view versus adopt" state machine.** What is on screen when a history entry is being viewed; what user action promotes it to live; what happens to the previous live state at that moment; how the user gets back. This is the fiddliest UX in the app and the easiest place to lose someone's fight.
- **Entry contents** — for mode A the configuration plus reported statistics and their intervals; for modes B and C the full battle state, seed, PRNG state and decision log. How large does a long mode-C entry get, and does the decision log need trimming?
- **Write cadence** — persisting after literally every step versus debouncing, and what an interrupted write must not corrupt.
- **Versioning and migration** — the schema will change during the build. What happens to an entry written by an older version: migrate, or mark unreadable and keep it visible rather than silently dropping it?
- **Bounds** — a cap on history size, or unbounded with manual deletion? What warns the user before storage pressure bites.
- **Where the *configuration and UI state* live** — same database, and how "switching modes without losing what you configured" falls out of it.

## From the engine architecture

[`03`](03-engine-architecture.md) fixed the format and its compatibility rules; this ticket designs
the store around them.

- **History entries are resumable, not merely viewable**, so the persisted format is load-bearing.
- **Persisted live state** = last round-start snapshot + the answers given so far this round + the
  full decision log. Every round boundary keeps a snapshot (cheap, and it buys rewind).
- **One semver `schemaVersion`** per persisted battle state. Minor = additive, restored silently.
  Major = a field removed, renamed or re-meant: **load never fails** — read what is understood, drop
  what is not, default what is missing, and mark the entry with a warning that **names what was
  dropped**, not a bare triangle. That is all the backwards compatibility there is.
- The full state field list is in `03`'s answer; the storage question is how entries are keyed,
  filtered by mode, and how the live entry is pinned as newest.

## From the domain model

[`07`](07-domain-model-and-config.md) fixed the serialised shape — see its `## Answer` §7 for the
full `BattleState`. Consequences for this ticket:

- **Configuration is a battle state with no holes**: `seed`, `prngState` and the dragon's card order
  are all populated at `round: 0`, so there is no "unstarted" variant to version separately.
- `setup` (`difficulty`, `playerCountOverride`) and `creature.presetKind` are **persisted although
  the engine never reads them** — a restored battle must show the setup it was built from and be
  re-fillable.
- The battle **mode** is not part of the state; a history entry records it alongside.
- `dragonCards: CardId[] | null` may contain **duplicates** (a dragon with lives ≠ 5).

## Answer

Grilled over four rounds; every bullet ruled. Three user overturns or additions shaped the result:
a **bounded autosave ring** in place of unbounded growth, **`appVersion` hoisted onto the entry**,
and the **modes renamed** away from `A`/`B`/`C`. A fourth — cross-version tabs — turned the lenient
reader into a *symmetric* one.

### 1. The modes are named

1. **`type BattleMode = 'odds' | 'autopilot' | 'play'` (Q14, user-requested).** Persisted verbatim on
   every entry and used as the i18n key; the letters `A`/`B`/`C` appear nowhere in code or storage.
   German: *Chancen* / *Autopilot* / *Spielen*. `autopilot` rather than `step`, because what
   distinguishes it is that **the auto-policy is playing** — advancing a step at a time is equally
   true of `play`. `forecast` was rejected for colliding with the **expectation** / **estimate**
   distinction [`06`](06-statistics-and-reporting.md) drew.
   Earlier tickets' "mode A / B / C" are aliases for these; `CONTEXT.md` carries the canonical names.

### 2. Two documents, and where a configuration lives

2. **One live document; `odds` runs from the live battle's round-0 snapshot (Q1).** Not a separate
   configuration document. [`03`](03-engine-architecture.md) ruling 4 already keeps a snapshot per
   round, so the round-0 snapshot *is* the configuration the fight started from and exists for free.
   `odds` therefore means "the odds from the start", `autopilot`'s run means "from here"
   ([`05`](05-worker-protocol.md)), and **switching modes cannot lose what you configured** because
   there is only ever one thing configured. Editing in `odds` at `round: 0` edits the live state
   directly. Rejected: two documents (two things to keep in sync, and the user edits the one they are
   not looking at) and resetting the live state on entering `odds` (destroys a fight on a mode switch).
3. **The persisted live state carries *every* round snapshot, plus the full decision log, untrimmed
   (Q2).** [`03`](03-engine-architecture.md) ruling 1 persists only the last snapshot while ruling 4
   keeps them all in memory for step-back; persisting only the last would make a reload **silently
   remove** that affordance mid-fight. Twenty snapshots (the safety limit) of a few KB is nothing, and
   a resumed battle is then indistinguishable from one that was never reloaded. Log trimming is
   refused for the same reason it would bite: it would break the "why did it drink the brew" panel
   exactly on the long fights where it is wanted.

### 3. View versus adopt — the fiddliest UX in the app

4. **Sandbox with a protective autosave (Q3).** Selecting a **history entry** opens it in a preview
   with a persistent banner *Viewing «name»*; the live state is untouched. Edits and steps **are**
   allowed while viewing — "what if I had shielded here" is the natural gesture and must not need
   ceremony — and the first mutating act **adopts** the entry as the live state. Before it does, the
   outgoing live state is **written to history as an autosave**. Adoption is therefore a non-event:
   the worst case costs one deletable entry, and no sequence of clicks can lose a fight.
   Rejected: a read-only viewer (safe, but makes the gesture impossible) and silent adoption with the
   previous live state discarded — precisely the way to lose someone's fight.

### 4. The store

5. **One database `andor`, four stores (Q8).**
   - **`live`** — a single record at the fixed key `'live'`: `BattleState`, the snapshot list, this
     round's answers, the decision log, the win-chance trace, the last aggregate, the current mode,
     and `appVersion` (= last written by). Overwritten every step.
   - **`history`** — key `id`, `autoIncrement`. Monotonic, so "newest" needs no timestamp comparison
     and two saves in the same millisecond cannot collide. Indexes: `savedAt`, compound
     `[mode, savedAt]` for the filter, compound `[origin, savedAt]` for eviction.
   - **`settings`** — key-value, one record per setting.
   - **`meta`** — the `appVersion` that last opened the database, so a release is detectable without
     inspecting entries.

   **The live state is its own store, not a magic row in `history`.** It is written thousands of times
   more often, has no `savedAt` / `name` / `origin`, and keeping it out means no history query can
   ever return — or clobber — it. It is concatenated at the top of the list **in the UI**, which is
   what "pinned as the newest, special entry" means. Rejected: one `entries` store with a `kind`
   discriminator (every index then carries the discriminator, and one bad `openCursor` eats the live
   fight).
6. **One entry type for all three modes (Q9), optional-by-mode fields left `null` / `[]`:**

   ```ts
   interface HistoryEntry {
     id: number                    // autoIncrement; newest = highest
     savedAt: number               // epoch ms
     name: string | null           // null = unnamed
     origin: 'manual' | 'auto'     // 'auto' = written by the adopt-autosave of ruling 4
     appVersion: string            // the version that CREATED it; never null, immutable
     mode: BattleMode
     state: BattleState            // carries its own schemaVersion; 'odds': the round-0 configuration
     snapshots: BattleState[]      // per round; empty for 'odds'
     pendingAnswers: LogEntry[]    // answers given so far in the unfinished round
     decisionLog: LogEntry[]       // empty for 'odds'
     winChanceTrace: TracePoint[]  // 'autopilot'; empty otherwise
     aggregate: StoredAggregate | null   // null IS staleness 'absent'
     run: RunRecord | null         // 'odds': runSeed, fightsRun, elapsedMs, userStopped
   }

   interface StoredAggregate {
     appVersion: string            // the version that COMPUTED these numbers
     staleness: 'current' | 'stale'
     fightsRun: number
     /* the payload from 05: four outcome shares, per-hero triples, Wilson/Welford
        accumulators, 21 histogram bins, four example-fight indices */
   }
   ```

   A discriminated union per mode was rejected: every reader would have to branch before reading
   `savedAt`, `name` and `mode` — the only three fields the list view needs.
   `staleness: 'absent'` is represented by `aggregate: null` rather than a marker on an empty
   object, so `play`'s normal case is one null check instead of a string comparison.
7. **`appVersion` in two places with two meanings (Q15, user overturn).**
   [`06`](06-statistics-and-reporting.md) put it only on the aggregate; the user ruled it must also
   identify the version an entry was **created** in, and never be null. Both are kept, because the
   **live record** is the case where they genuinely diverge: it is rewritten by v1.3 on the next step
   while still holding numbers v1.2 computed, and hoisting the stamp alone would silently relabel
   them. So: `entry.appVersion` = created by, immutable; `aggregate.appVersion` = computed by. On a
   history entry they are equal in practice. The **mismatch notice keys off `aggregate.appVersion`**
   (it is a claim about the numbers); `entry.appVersion` is what names the build that wrote the fight.

### 5. Writing

8. **Whole-document write on every step, through a single-writer queue (Q4).** An IndexedDB `put` in
   its own transaction is atomic, so a killed tab leaves the *previous* live document intact —
   corruption is not reachable and the real question was write volume in `play`. At most one write in
   flight; writes arriving during it collapse into one trailing write; an unconditional flush on
   `pagehide` / `visibilitychange`. **Whole-document rather than incremental**, because a partial
   update is the only way to invent an inconsistent state. **No debounce timer** beyond in-flight
   coalescing: a fixed delay is a window in which a crash loses the last decision.

### 6. Bounds — a bounded autosave ring (user addition)

9. **The cap counts entries that are `origin: 'auto'` **and** `name === null`; default
   `AUTOSAVE_KEEP = 100` (Q6, Q10).** Manual saves and any **named** entry are exempt and never
   counted, so nothing a user deliberately kept can be evicted.
10. **Pruning runs inside the same transaction that writes a new autosave** — never on a timer, never
    at startup — so an eviction is always attributable to an action the user just took. Walk
    `[origin, savedAt]` over `'auto'`, oldest first, deleting unnamed entries until the count is 100.
11. **Naming an autosave promotes it.** `name` becomes non-null, it leaves the counted set
    immediately, nothing else changes: "keep this one" is a rename, not a separate concept.
12. **A third deletion action: *Remove autosaves*** (user-requested), deleting every `auto` **and**
    unnamed entry, leaving named autosaves alone. Single-delete and clear-all stay as settled;
    clear-all takes everything except the live state. Auto entries are **visibly labelled** in the
    list, because they are the ones that can vanish.
13. **Otherwise unbounded.** `navigator.storage.persist()` on the first save so the origin is not
    evicted under pressure; `navigator.storage.estimate()` at startup and on any failed save, warning
    above `STORAGE_WARN_FRACTION = 0.8` and **naming the numbers**, not a generic "storage full".

### 7. Versioning, migration, and two tabs on different versions

14. **`db.version` bumps only for stores and indexes; `onupgradeneeded` never touches entry contents
    (Q5).** State migration is **lazy, on read**, through [`03`](03-engine-architecture.md) ruling 8's
    lenient reader, and the migrated result is **never written back** unless the user adopts the
    entry. A viewed old entry stays exactly as saved, and no release can mass-rewrite a user's
    history. The drop-warning rides on the loaded entry in memory; it is not persisted.
15. **The reader is symmetric — it must read *newer* data too (Q16, from the user's observation that
    two tabs may run different versions).** Unknown fields are dropped and **named** in the warning,
    in both directions. One asymmetry survives deliberately: a **higher *major* `schemaVersion` loads
    read-only** — viewable, not resumable, with "saved by a newer version (1.3); reload to resume it"
    — because resuming a fight whose shield state this build cannot represent would *corrupt* a
    battle rather than merely degrade a view. A higher **minor** version resumes normally, which is
    exactly what "minor = additive" buys.
16. **`onversionchange` closes the connection immediately** after flushing the live state, and the tab
    shows a blocking "a new version is available — reload" panel rather than continuing against a
    closed database. Correspondingly `onblocked` in the upgrading tab says "close the other tab"
    instead of hanging silently.
17. **BroadcastChannel, versioned and ignorable (Q7).** Every live-state write announces itself;
    a tab receiving an announcement it did not send re-reads the live state and shows a brief
    "updated in another tab" note. Messages are `{ v: BROADCAST_VERSION, kind, ... }` and an
    unrecognised `v` or `kind` is **ignored, never thrown on** — a message is only ever a hint to
    re-read the database, so dropping one costs a stale tab, not data. Rejected: making the second tab
    read-only (needs a heartbeat to recover from a crashed owner) and ignoring multi-tab entirely
    (last-write-wins, silently).

### 8. What is a setting, what is battle state, what survives a reload

18. **`settings` holds only preferences that outlive a battle (Q12):** language, dark mode, fight
    count, debounce ms, and the advanced-disclosure state. **The current mode lives on the `live`
    record**, not in settings — it is a property of *this* fight, and [`07`](07-domain-model-and-config.md)
    already ruled the mode is not part of `BattleState`. Policy defaults (`itemsPolicy`,
    `shieldThreshold`, `brewThreshold`) stay in the battle state and are **never** duplicated as a
    global preference. The history **filter is not persisted** — it resets to "all" on open, because a
    filter whose origin the user cannot see is how an entry appears to have been deleted.
19. **The live record keeps the last aggregate across a reload (Q13)**, with its `staleness` and
    `appVersion`, exactly as a history entry does. The numbers reappear immediately on restore, marked
    stale if the state has since moved — the same visibly-stale treatment
    [`05`](05-worker-protocol.md) ruled for superseded results. Clearing on reload would make a reload
    look like a bug and throw away work that cost eight seconds.
    Net effect: a reload restores the fight, the mode and the numbers; it does not restore which
    drawer was open.

### 9. `config.ts` — one file for every tunable (Q11, Q17, user-requested scope)

20. **A single module of exported constants, imported directly** — not settings records, not
    environment variables, not runtime-overridable. The file states its own rule: the **fixed policy**
    block is read by code and no user can change it; the **`DEFAULT_*`** block supplies only the
    *initial* value of something the user then owns (a settings record, or a field in the battle
    state), so changing one never alters an existing battle or an existing preference.

    ```ts
    // Persistence (this ticket)
    AUTOSAVE_KEEP = 100
    STORAGE_WARN_FRACTION = 0.8
    // Worker protocol (05)
    STREAM_INTERVAL_MS = 100
    CANCEL_CHECK_FIGHTS = 64
    // Domain model (07)
    SAFETY_ROUND_LIMIT = 20
    // Statistics (06)
    CONFIDENCE_LEVEL = 0.95
    MIN_SAMPLES_FOR_MEAN = 30        // below this the conditional mean renders '—'
    ROUND_HISTOGRAM_BINS = 20        // plus the '20+' overflow bin

    // Versions — declared, bumped deliberately
    SCHEMA_VERSION = '1.0.0'         // shape of a BattleState
    DB_VERSION = 1                   // IndexedDB stores and indexes only
    BROADCAST_VERSION = 1            // the `v` on every BroadcastChannel message
    // Version — derived at build time, never edited by hand
    APP_VERSION = __APP_VERSION__    // Vite define from package.json

    // Initial values the user then owns
    DEFAULT_FIGHT_COUNT = 10_000
    FIGHT_COUNT_LADDER = [1_000, 10_000, 100_000]
    DEFAULT_DEBOUNCE_MS = 400
    DEFAULT_SHIELD_THRESHOLD = 5
    DEFAULT_BREW_THRESHOLD = 3
    DEFAULT_ITEMS_POLICY = 'auto'
    DEFAULT_LOCALE = 'de'
    ```

21. **`APP_VERSION` is derived, never declared.** [`06`](06-statistics-and-reporting.md) chose the real
    app version precisely because it "needs no discipline to stay honest"; a hand-written literal here
    would be exactly the discipline it refused. The three declared versions sit together to make
    visible that they are **independent axes** — `DB_VERSION` changes only when a store or index does,
    `SCHEMA_VERSION` only when the shape of a battle state does — so one bump does not reflexively drag
    the others along.
22. The archer's stopping table and the rune-stone comparison stay in `expectations`: they are
    arithmetic, not tuning.

### New seam

**`storage`** — the database, the two documents, the reader, eviction and the broadcast channel behind
a narrow interface (`loadLive`, `saveLive`, `listHistory`, `saveEntry`, `deleteEntry`, `clearAutosaves`,
`clearAll`). It joins `rng`, `dice`, `expectations`, `battle`, `policy`, `aggregate`, `domain`,
`validate` and `protocol`. It imports `domain` for the types and nothing else; the engine never imports
it.

### Routed elsewhere

- [*UI layout prototype*](10-ui-layout-prototype.md): the history drawer shows `origin` visibly, offers
  **Remove autosaves** beside clear-all, and renaming an autosave is the "keep this" gesture. The
  *Viewing «name»* banner and the mismatch notice are its components.
- [*Mode C UX*](11-mode-c-ux.md) (now **`play`**): adoption-on-first-mutation with a protective
  autosave is the answer to that ticket's "correcting mistakes" bullet — the bounded autosave ring is
  the "bounded auto-snapshot ring" it wondered about, at entry granularity rather than step
  granularity. Step-back survives a reload, because every snapshot is persisted.
- [*Toolchain and PWA*](12-toolchain-and-pwa.md): `APP_VERSION` needs a Vite `define` from
  `package.json`; the service-worker update strategy must cooperate with ruling 16 (a new version
  reaching a tab mid-fight closes the database and asks for a reload — it must flush first).
- [*Assemble the spec*](14-assemble-spec.md): the mode rename is canonical; earlier tickets' `A`/`B`/`C`
  are aliases.

## Amended by Mode C

[`11`](11-mode-c-ux.md) adds a **second autosave trigger**: a battle is autosaved the moment it ends,
so a finished fight cannot be lost by not saving it. Same `origin: 'auto'`, same `AUTOSAVE_KEEP`
ring. The outcome block's *Name this fight* button **promotes that autosave** to a named entry rather
than writing a second one, keeping "naming is the keep-this gesture" intact. The name field is
deliberately **not** focused — on a phone the keyboard would hide the outcome.
