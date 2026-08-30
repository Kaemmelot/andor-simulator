# 06: `stats`

**What to build:** the accumulator that turns a stream of finished fights into the numbers the app
exists to report — win chance first, everything else supporting it — each carrying the interval that
marks it as an estimate rather than an expectation.

Spec: §8.1–§8.5, §17.2.

**Blocked by:** 04.

**Status:** ready-for-agent

- [ ] Four outcome shares summing to 100 %. **Win chance is strictly `creature defeated`**; *heroes
      defeated* and *withdrawal* are **never** summed into a "loss". `aborted` is carried separately as
      a warning-class number.
- [ ] Three numbers per hero: knock-out chance; expected willpower left **conditional on not being
      knocked out**; expected strength loss = `P(knock-out)`, floored to 0 for a hero already at
      strength 1. Unconditional willpower left and expected willpower *loss* are not computed.
- [ ] Round-count histogram, **bins 1…20, no overflow bin** (§17.2 — `SAFETY_ROUND_LIMIT` makes it
      unreachable). One accumulator serves both *rounds to resolve* and *rounds remaining*; there is no
      second statistic for `autopilot`.
- [ ] Chance of losing at least one item — group-level, no distinction between one and several,
      dragon fights only.
- [ ] **Wilson score interval at 95 % for every proportion**, never Wald.
- [ ] The conditional mean uses a Welford accumulator with a normal interval `mean ± 1.96·s/√n`, and
      **renders nothing (`—`) below `MIN_SAMPLES_FOR_MEAN`** — the `n` here is the survived-fight count.
- [ ] The accumulator keeps **the fight index of the first fight seen in each of the four outcome
      classes** — four integers, no payload growth.
- [ ] The aggregate payload is **numbers only**: shares, per-hero triples, item-loss count, accumulator
      state, histogram bins, the four example indices. Nothing is formatted here.
- [ ] Unit-tested as pure functions, including the Wilson bounds near 0 % and 100 %.
