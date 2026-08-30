# 09: `storage`

**What to build:** persistence that cannot lose a fight. A battle survives a reload with its
snapshots, its log and its numbers; a saved entry can be listed, viewed, deleted and resumed; and an
entry written by a different version of the app still loads. Everything here is proven against
`fake-indexeddb`, because these are the bugs that destroy a saved fight without ever throwing.

Spec: §14 (all), §5.9's reader applied to storage.

**Blocked by:** 04, 06, 08.

**Status:** ready-for-agent

- [ ] One database `andor` with **four stores**: `live` (single record at key `'live'`), `history`
      (`autoIncrement`, indexes `savedAt`, `[mode, savedAt]`, `[origin, savedAt]`), `settings`
      (key-value), `meta`.
- [ ] **The live state is its own store, not a row in `history`** — no history query can return or
      clobber it.
- [ ] The `live` record carries `BattleState`, the snapshot list, this round's answers, the decision
      log, the win-chance trace, the last aggregate, the current mode and `appVersion`, **untrimmed**.
- [ ] `HistoryEntry` exactly as §14.4 types it — **one entry type for all three modes**, optional-by-
      mode fields left `null`/`[]`. `aggregate: null` **is** staleness 'absent'. `stopping` is stored,
      not just `reason`.
- [ ] The two `appVersion`s keep their two meanings: `entry.appVersion` = created by (immutable);
      `aggregate.appVersion` = computed by. The mismatch notice keys off the latter.
- [ ] **Whole-document write on every step through a single-writer queue**: at most one write in
      flight, writes arriving during it collapse into one trailing write, unconditional flush on
      `pagehide`/`visibilitychange`. **No debounce timer.**
- [ ] The autosave ring: cap counts `origin: 'auto'` **and** `name === null`, `AUTOSAVE_KEEP = 100`;
      **pruning runs inside the same transaction that writes a new autosave**; naming an autosave
      promotes it out of the counted set.
- [ ] `navigator.storage.persist()` on first save; `estimate()` at startup and on any failed save,
      warning above `STORAGE_WARN_FRACTION` and **naming the numbers**.
- [ ] `db.version` bumps only for stores and indexes; `onupgradeneeded` never touches entry contents.
      **Migration is lazy on read and never written back unless the user adopts the entry.**
- [ ] `onversionchange` flushes the live state, closes the connection, and the tab shows a blocking
      reload panel; `onblocked` says "close the other tab".
- [ ] BroadcastChannel: every live-state write announces itself as `{ v: BROADCAST_VERSION, kind, … }`;
      an unrecognised `v` or `kind` is **ignored, never thrown on**.
- [ ] `settings` holds only preferences that outlive a battle (§14.9). Mode lives on the `live` record;
      policy defaults stay in the battle state and are never duplicated as a global preference.
- [ ] Tested against `fake-indexeddb`: the schema upgrade path, the lenient reader dropping unknown
      fields, the higher-major read-only path, and autosave-ring pruning inside the write transaction.
