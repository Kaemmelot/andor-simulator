# 05: The auto-policy and `validate`

**What to build:** the two pure, UI-facing modules that let a battle run with nobody at the keyboard
and let a configuration be criticised as it is typed. With this ticket a fight plays itself from
round 0 to an outcome, and every answer it gave can be explained in structured terms.

Spec: §6, §7 (all), §13.10's validation-rendering contract (data side only).

**Blocked by:** 04.

**Status:** ready-for-agent

- [ ] `policy` is a pure function `(decisionPoint, state) → answer + rationale`. **The engine does not
      import it.** Every rule is an assumption of this application, never a rule of the game.
- [ ] The archer: **exact optimal stopping** from the §7.1 table, not the naive expected-value rule.
      The archer does not know about the wizard.
- [ ] The wizard: gain measured on the hero's **final die value**, and the threshold spans every
      remaining flip opportunity **this round** — the rest of this hero's dice, then each later hero's
      whole roll. Both exact enumerations.
- [ ] `itemsPolicy: auto` = §7.3's projection: projected group value vs the creature's, both exact,
      target is **`≥`**, spend only what closes the gap, with the one carve-out for a projected
      knock-out.
- [ ] Brew ≥ `brewThreshold` over the alternative; **no herb threshold** — spend the smallest token
      that closes the gap; shield on a knock-out **or** a loss ≥ `shieldThreshold`, evaluated against
      **effective** willpower.
- [ ] Retreat looks **through** the overtime cost it is about to pay. Overtime always taken when legal.
- [ ] The rune stone is implemented as the **comparison**, not as a constant.
- [ ] Allocation is greedy in hero order, with the early-hero consumable bias accepted and recorded as
      a stated assumption (its UI obligation lands in ticket 14).
- [ ] **Every tie breaks by hero order. The policy draws no randomness at all.**
- [ ] `itemsPolicy` `always` spends at the first legal opportunity **where the item gains anything at
      all**; `never` is defined as every lock set. Locks beat `itemsPolicy` including `always`. The
      policy checks **effect, not configuration** (`HERO_BOARDS[kind].helmEffective`, never
      `items.helm` alone).
- [ ] `validate` is a **separate module**, pure, imported by neither the engine nor the worker. Plain
      `number` everywhere, **no branded types**.
- [ ] `Issue` carries `severity`, `code`, `params` and a **structured `target`** — never a
      stringly-typed path, never a message. Errors and warnings exactly as §6 enumerates them.
- [ ] Validation is a pure function over the state, runnable on **every** change rather than on submit.
- [ ] **Inert items are legal and produce a distinct warning code** ("no effect for this hero"), never
      a refusal; a second Prince Thorald stays structurally unrepresentable.
