# 04: `dice` and `battle` — a fightable willpower creature

**What to build:** a battle that can be played from a configured state to an outcome, entirely
headlessly, by a synchronous loop that answers each suspension from a scripted list. Hand the engine
a state, feed it answers, and get `creature-defeated`, `heroes-defeated`, `withdrawal` or `aborted`
back with a decision log and one snapshot per round boundary. Dragons are not in scope here — this is
the `health.unit === 'willpower'` path.

Spec: §4.3–§4.5, §4.7, §5.1–§5.9, §5.11, §16.2, §16.3.

**Blocked by:** 03.

**Status:** ready-for-agent

- [ ] `dice`, kept **separate from `battle`**: rolling a willpower row and resolving a hero's die value
      as `max(highest single, best identical sum)` with the helm, the brew doubling and the wizard's
      flip. All of §7's arithmetic in one place, testable alone.
- [ ] The serialised `BattleState` of §4.3, with **configuration being a battle state with no holes**:
      it draws its seed and PRNG state on creation, sits at `round: 0`, and `step()` on a round-0 state
      runs round 1. **`start(config)` does not exist.**
- [ ] `step(state, answer?) → { kind: 'done' | 'ready' | 'awaiting', … }`, **one synchronous
      generator that suspends by returning**. The engine is never `async` and never imports `policy`.
- [ ] The round loop of §5.4, R1–R8 and R11, in the nested shape `GAME_RULES.md` §1.1 describes.
      Load-bearing orderings: archer stop precedes wizard flip; the wizard may flip **any** of that
      hero's rolled dice; the shield is reactive at R5b and resolves before knock-out; the helm never
      yields; leaving is pre-round only and pays no hour.
- [ ] `DecisionPointId` as the nine-id union of §4.7. `DP-CARD` may be declared but never fires here.
- [ ] Temporary modifiers per §5.6, including **effective willpower ≤ 0 at round start is a leave, not
      a knock-out**, the buffer-then-evaporate rule, and clearing at `RCLOSE`.
- [ ] §5.7's table is honoured exactly — which steps read effective willpower and which read current.
- [ ] **No invariants outside the state object**: `step` plays on from an arbitrarily edited state, and
      nothing is memoised across `step` calls. `expectations` is the sole exemption.
- [ ] Snapshots at every round boundary for `autopilot`/`play`; **`odds` keeps none**. Within-round
      replay: a round is recomputed from its round-start snapshot plus its ordered answers, never
      mutated. Config events replay **in position**.
- [ ] The decision log of §5.8 with a **structured** `Rationale` tagged union — never a formatted
      sentence — carrying the per-decision-point payloads of that table, refusals included. `odds`
      writes no log.
- [ ] `SAFETY_ROUND_LIMIT` lives **inside** the engine and returns `aborted` as a fourth outcome.
- [ ] `reseed(state, seed)` returns a **deep, independent** copy, replacing seed and PRNG state.
- [ ] The lenient reader of §5.9: minor = additive and silent, major = drop and warn **naming what was
      dropped**, loading never fails, symmetric for newer data, higher major loads read-only.
      `dragonCards` missing or `null` → `[]` with a warning.
- [ ] `engine/index.ts` is the entire public surface (§5.11); `battle` internals stay unreachable.
- [ ] `pnpm fixtures:record` writes committed JSON golden fights to `src/engine/__fixtures__/`
      (`{ description, state, seed, expectedLog, expectedOutcome }`). **Never Vitest snapshots.**
- [ ] Tests: determinism (same seed twice, round for round); `reseed` independence; the engine plays on
      from an edited mid-battle state. **No differential test against a fused fast path is owed.**
