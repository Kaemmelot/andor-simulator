# Performance budget spike — throwaway

For [`17-performance-budget.md`](../../issues/17-performance-budget.md). **Not production code.**
The rules are implemented to the fidelity a *cost* measurement needs, not the fidelity the real
engine needs.

## The question

Ticket 03 chose **one generator-driven code path** for all three modes and refused a fused mode-A
fast path "until a measurement demands it". This is that measurement. Two numbers decide it:

1. does a 10 000-fight run fit inside the **400 ms debounce**, on a phone;
2. how much of a run is the **suspension mechanism** rather than the rules — because if the
   mechanism is a few per cent, a second implementation of the rules cannot pay for itself.

Plus the workload [`11`](../../issues/11-mode-c-ux.md) added: the live win chance in *play*,
restarted ~15 times a round.

## Running it

```bash
# 1. parse check + desktop baseline + screenshots (no browser interaction)
bash .scratch/andor-simulator/prototype/perf-budget/check.sh

# 2. the number the ticket actually needs — serve on the LAN, open on a phone
bash .scratch/andor-simulator/prototype/perf-budget/serve.sh
```

`serve.sh` prints the LAN URLs. On the phone: **Run the suite**, wait, **Select all**, paste the
markdown block back into the session. The page is served over plain http so the clipboard API is
unavailable — the textarea is the hand-off.

The four buttons: **Run the suite** (the ladder, the three fights, every variant, the micro-bench
and the verdict), **Play workload** (15 restarts), **Suspension cost only** (fast, ~2 s), and
**Determinism check** (same seed twice; `step()` vs tight loop; the expectations against the values
`GAME_RULES.md` asserts).

## What is faithful, because it drives the cost

- the round is the nested loops §1.1 describes, inside a generator that suspends by returning
  (03 rulings 1 and 2);
- the wizard's flip is offered after **every** die — [`01`](../../issues/01-decision-point-catalogue.md)'s
  finding, and the dominant yield source;
- `expectations` is exact enumeration, memoised at module level keyed by row shape, and the key is
  built by string concatenation on every call, hit or miss — the real one would too;
- the archer stops by backward induction, not the naive 3.5 rule (04);
- `itemsPolicy: auto` runs the projection against the creature's exact expectation before every
  brew and herb decision (04);
- a yield carries a **plain integer**, never a fresh object (03 ruling 3): `dp = kind * 100 + hero`;
- the round-boundary snapshot is a real deep copy, and 03 ruling 4 keeps every one.

## What is deliberately approximate

- the dragon card table is five cards × three sections of representative effect *shapes*, not
  [`13`](../../issues/13-dragon.md)'s exact vocabulary — same allocation and same decision traffic,
  different numbers;
- "best gain still available this round" uses the whole-row expectation for the current hero's
  remaining dice instead of conditioning on his kept prefix — same enumeration, same memo traffic;
- validation, i18n, persistence and the decision-log rationale union are absent; the log is a flat
  push when enabled, to price the allocation.

**The win chances this spike prints are not the app's numbers.** They are printed only so a run
that measures nothing real is obvious.

## How the fused-path question is answered without writing the rules twice

Writing a second, non-generator implementation of the round is exactly the cost 03 refused, so the
spike does not. It measures the suspension mechanism **in isolation** — a synthetic loop of the same
shape (one integer out, one answer back) against the same loop as a direct call — and scales the
per-suspension delta by the yield count the real run actually made. That gives the *ceiling* on what
a fused path could save. If the ceiling is small, the question is closed without building anything.

`step()` union vs tight `next()` loop is measured on the real engine as well, because that one
**is** a free choice: same rules, same generator, only the per-yield wrapper object differs.

## Files

| file | what |
| --- | --- |
| `engine.js` | the spike: PRNG, dice, expectations, domain, the generator, the auto-policy, Welford + Wilson, the presets, the micro-bench |
| `index.html` | the page — device panel, workload picker, variants, results, the paste-back textarea |
| `bench-node.js` | the same suite headless, for a desktop baseline |
| `check.sh` | parse check + desktop baseline + screenshots |
| `serve.sh` | LAN server, for the phone |
| `out/` | generated — screenshots, console log, desktop baselines |
