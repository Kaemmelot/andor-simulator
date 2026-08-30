# 03: Domain tables, `rng` and `expectations`

**What to build:** the three pure leaves the whole engine stands on — the static game tables, a
seeded PRNG that carries its state as plain data, and exact expected-value arithmetic. Nothing here
plays a battle; everything here is directly assertable, and the spec's published numbers are the
proof it is right.

Spec: §4.1, §4.2, §4.6, §5.10, §7.1, §7.6, §9.1.

**Blocked by:** 01.

**Status:** ready-for-agent

- [ ] `domain` exports the static tables, never serialised: `HERO_BOARDS` keyed by `HeroKind` with
      `dieCounts`, `rollsOneAtATime`, `mayFlipOneDie`, `helmEffective`; the creature presets; the
      legend-card strength tables by difficulty × player count; and `DRAGON_CARDS`.
- [ ] Die counts per `GAME_RULES.md` §6: warrior 2/3/4, archer 3/4/5, dwarf 1/2/3, wizard a constant 1.
- [ ] Creatures have **one shape**, gor through dragon — no discriminated union. `dice: { die, counts:
      [n, n | null, n | null] }` and `health.unit: 'willpower' | 'lives'` carry the whole difference.
      A custom creature is `presetKind: null`.
- [ ] `DragonCard` / `CardSection` / `Effect` are data exactly as §9.1 types them, with `blockable` an
      explicit boolean on the **section**. `CardId` is a stable identifier, not a position, and nothing
      assumes the table has exactly five rows.
- [ ] `rng`: seeded PRNG as plain serialisable state, `next(state) → [value, state]`. No hidden
      mutation, no global. `deriveFightSeed(runSeed, i)` — one hash call per fight. Seeds are uint32.
- [ ] `expectations`: exact expected values by enumeration, pure, **memoised at module level keyed by
      (die type, dice count, helm)**. No build-time generated table.
- [ ] `expectations` also owns the archer's optimal-stopping table and the rune-stone comparison —
      they are arithmetic, not tuning, and stay out of `config.ts`.
- [ ] Tests assert, to the digit: archer optimal stopping **3.500 / 4.250 / 4.667 / 4.944 / 5.130**,
      large black die **8.667**, two black dice with sums **12.222**, helm with three d6 **6.306**.
- [ ] A test asserts **the rune-stone comparison comes out black for every shipped row**, so the
      assumption becomes visible the moment a row changes.
