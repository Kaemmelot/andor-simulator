# 08: Adaptive stopping

**What to build:** the auto-run's stopping rule. A run asked for a target precision rather than a
fight count stops as soon as the win chance is that precise, or when it runs out of time, or at the
ceiling — and reports which of those happened, with the count it actually reached.

Spec: §12 (all).

**Blocked by:** 07.

**Status:** ready-for-agent

- [ ] The `adaptive` arm of the `Stopping` union: `targetHalfWidth`, `floorFights`, `maxFights`,
      `timeBudgetMs | null`. **Adaptive stopping is a property of the auto-run, not of the run** — a
      manual Run has no precision target and no time limit; an auto-run has no fight count at all.
- [ ] The rule is evaluated at the **existing `CANCEL_CHECK_FIGHTS` checkpoint**, not on a new one, and
      stops on the first of: `precision`, `budget`, `ceiling`, `user-stopped`. A manual run has only
      `cap` and `user-stopped`.
- [ ] **The governing statistic is win chance alone**, never the widest interval reported.
- [ ] The floor (`AUTO_RUN_FLOOR_FIGHTS = 1 000`) must be reached before `precision` may fire, so an
      auto-run never delivers fewer fights than the manual ladder's smallest rung.
- [ ] `AUTO_RUN_MAX_FIGHTS = 100 000` is internal and unexposed; it degrades an unreachable free-field
      target into the best answer available.
- [ ] **There is no "stop early" checkbox.** Auto-runs are always adaptive; the only switch is
      auto-run off. So no configuration exists in which an auto-run has a fight count.
- [ ] `done.reason` is one of the five labels of §12.4 and is reported with the fight count.
- [ ] Tested against §12.3's arithmetic: `n = z²·p(1−p)/target²`, floored — 2 401 at p = 0.5 and ±2 %,
      floor-bound at p = 0.9 and above.
