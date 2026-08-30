# Adjudicate the round mechanics the rules leave contradictory

Type: grilling
Status: resolved
Blocked by: —

## Question

The decision-point audit ([`01`](01-decision-point-catalogue.md), findings at [`research/decision-points.md`](../research/decision-points.md)) found **28 open questions**. Fifteen of them concern the **structure of a single battle round** and must be adjudicated by the user before the engine contract can be written. The rest are routed to *The dragon* (Q16–Q24) and to *The auto-policy* / *Domain model and configuration schema* (Q25–Q28).

Work §5 Q1–Q15 of the findings file with the user, in this order. Each is answerable with a short ruling; the first three are blocking.

**Blocking — the shield contradiction.** §7 says the shield is raised immediately after the hero's own roll, *before the creature rolls*, and §13 confines hindsight to the rune-stone choice. But §7-Simulator's own policy ("use it when the hit would knock the hero out, or costs at least the threshold") is only computable *after* the creature rolls. The rule and its policy cannot both execute.

1. **Shield timing** — blind before the creature rolls (yield `R3g`), or reactive once the loss is known (`R5b`)? If blind, §7-Simulator's policy must be rewritten against expected values and the shield gets much weaker.
2. **Shield scope** — does it prevent only the raising hero's whole loss, or the whole group's for that round?
3. **Shield vs dragon cards** — does a shield raised that round also absorb a card's willpower cost?

**Rune stones and the archer.**

4. **Rune-stone cadence** — chosen once per battle (§13's reading) or fresh each round (§7's wording)? This decides whether `DP-RUNESTONE` sits at `B0` or `R3a`, and whether the probe-run approach is coherent at all.
5. **Archer with rune stones** — one large black die means no stopping decision at all; confirm, or is there an interaction we are missing?

**Leaving.**

6. **When may a hero leave** — pre-round only (§2-Simulator), or also mid-round after seeing his own roll or the creature's? A mid-round exit would be strictly stronger.

**The wizard's flip.** §6.4 + §13 make this a yield after *every* die of *every* hero, so these are unavoidable rather than exotic.

7. **Multiple wizards** — offer order; may the second flip back the die the first just flipped; may both flip different dice in the same round?
8. **Flipping an archer's intermediate die** — permitted? And if the archer then rolls past it, is the flip spent?
9. **Flip vs stop ordering** — after an archer die lands, flip decision first or stop decision first? Both are "immediate" (§6.3, §6.4). Provisionally flip first (`R3c`), so the archer decides against a possibly-flipped die.

**Dice arithmetic.**

10. **Helm as a permission** — is declining the identical-dice sum ever right outside the brew case? If not, the engine can resolve it automatically and never yield `DP-HELM-SUM`.
11. **Helm and herb** — does the herb's +3 stack freely on a helm total? (§7 excludes helm/brew, says nothing about the herb.)
12. **Brew with a helm and three-of-a-kind** — with 4/3/3, does drinking give 2×4 = 8 (highest *single* die) rather than 2×6?

**Hours and overtime.**

13. **Overtime as a decision** — should mode C offer the overtime hour as a real per-round choice? Is "paid at the start of the round, before the dice" a rule or our policy?
14. **Hours and knock-out** — does a hero knocked out during a round still consume that round's hour?
15. **Hours and withdrawal** — does a hero who leaves at `R1a` pay the hour for the round he did not fight?

Record each ruling against its question number, and mark which are **rules readings** (belong in the rewritten rules document) versus **our policy** (belong in the labelled-assumptions list and become mode-C affordances).

## Answer

All fifteen questions are ruled, plus five that the answers opened (Q16–Q23; Q8 dissolved). Each
ruling is marked **[R]** rules reading — belongs in the rewritten rules document — or **[P]** our
policy, which belongs in the labelled-assumptions list and becomes a mode-C affordance.

**The reading convention used throughout:** body text is a rule, a `Simulator` block is our policy,
and where they collide the body wins. That resolved Q9 and Q13 cleanly. It did **not** hold for the
shield: the user overturned §7's body text directly, so `GAME_RULES.md` is authoritative only after
the corrections listed at the end of this answer.

### The shield

1. **Timing — reactive, `R5b`. [R]** The shield is raised *after* the round, once the willpower loss
   is known. §7's body wrongly groups it with brew and herb under "immediately after the hero's own
   roll"; brew and herb keep that timing, the shield does not. §7-Simulator's policy ("use it when the
   hit would knock the hero out, or costs at least the threshold") is therefore computable exactly as
   written and needs **no** expected-value rewrite.
2. **Scope — the raising hero only. [R]** "The whole willpower loss of one round" contrasts with a
   *partial* loss, not with an individual one.
3. **Dragon cards — a shield use does one job. [R]** The shield can also block certain card effects,
   but only by being raised *when that effect executes*; a hero who shielded the round's loss cannot
   also shield a card that round. Which effects are blockable is missing from §12 entirely and is now
   [`16`](16-shield-vs-dragon-cards.md).
16. **Sequencing within the round. [R]** Creature rolls → the difference is computed → every hero who
   would lose may raise his own shield (so two heroes may each spend a use in the same round) → the
   loss is applied to the unshielded → knock-outs are determined. The shield resolves **before**
   knock-out is evaluated, so it can save a hero.

### Rune stones

4. **Cadence — per round, `R3a`. [R]** §7's body attaches the choice to the roll; §13's "a choice
   about how to *enter* the fight" sits inside a `Simulator` block and is policy, not rule.
   **`DP-RUNESTONE` moves from `B0` to `R3a`, and the probe run dies** — the auto-policy simply
   compares the black die's expected value (8.67) against the expected maximum of the hero's current
   willpower row each round. This removes the probe run from the worker protocol entirely.
5. **Archer with rune stones — no stopping decision. [R]** One large black die, rolled once, kept.
   `DP-ARCHER-STOP` does not fire for a rune-stone archer that round.

### Leaving, hours and overtime

6. **Pre-round only, at `R1a`. [P]** Before any hour or overtime is paid and before any die. A
   mid-round exit would be the hindsight §13 forbids everywhere else.
13. **Overtime — both the existence *and* the timing are rules. [R]** Paid at the start of the round,
   before the dice; a hero who would be taken to 0 or below withdraws instead. Mode C offers it as a
   real per-round choice (take the hour, or withdraw); the auto-policy takes it whenever legal and the
   retreat threshold has not fired.
14. **The hour is consumed at the start of the round, before any die, and is not refunded on
   knock-out. [R]**
15. **A hero who leaves at `R1a` pays no hour. [R]** He stopped participating before the round, and
   §2 charges the hour to *participating* heroes. Together with Q14 this fixes "participating" as
   decided at `R1a` and unchanged for the rest of the round.

### The wizard and the archer

7. **Multiple wizards — moot. [R]** Each of the four base heroes exists at most once per group, so
   there is never more than one wizard. §6.4-Simulator's "several wizards in one group each get one
   flip per round" is dead text.
9. **The archer's stop decision comes first, then the flip.** [R] The wizard is offered the flip only
   on a die the archer has *kept*.
8. **Dissolved by Q9.** An intermediate die the archer rolls past is discarded before any flip is
   offered, so the case cannot arise and no ruling is needed.
17. **Which die, and the per-hero sequence. [R]** The wizard may flip **any one** of that hero's
   rolled dice, not only the one that currently counts — which matters with a helm, where 4/3/3 has a
   helm value of 6 and flipping the 4 to a 3 makes it 9. The per-hero sequence is:
   **dice land → archer stop decision → wizard flip → helm *or* brew → herb**.

### Dice arithmetic and items

18. **Helm and brew stay mutually exclusive. [R]** §7's body is correct as written and needs no
   correction: a hero uses one or the other, never both, and chooses which. The auto-policy takes
   whichever yields more.
12. **Brew with a helm and 4/3/3 → 8. [R]** Drinking falls back on the highest *single* die
   (2 × 4 = 8); the helm sum of 6 is the alternative. On that roll the brew wins, which is what makes
   `DP-BREW` a genuine per-round choice for a helm carrier.
10/19. **`DP-HELM-SUM` is deleted — 20 decision points become 19. [R]** A hero with a helm resolves to
   one of three values: the helm sum, the brew (2 × highest single), or the plain highest single die.
   The third is never better than the first, since the helm sum is by construction ≥ the highest
   single die, and a higher battle value is never bad. Declining the helm sum while also declining the
   brew is strictly dominated, so the engine resolves the helm automatically as
   `max(highest single die, best identical-dice sum)` and `DP-BREW` absorbs the entire trade-off.
   Mode C never asks about the helm; it asks about the brew and shows both candidate values.
   **A `brew-threshold` setting, default 3. [P]** Parallel to `shield-threshold` (default 5): the
   auto-policy drinks only when doubling gains at least 3 over the alternative, since a brew spent for
   +1 is a brew wasted. Routed to *The auto-policy*.
11/20/21. **The herb adds to the hero's *strength*, not to his die value. [R]** So it is never doubled
   by a brew (consistent with §7), never touched by the helm or the wizard's flip, and stacks freely on
   whatever die value the hero ended up with. The 1–14 strength track caps only a hero's **permanent**
   strength — what a token can sit on. Both the ally's +4 and a herb's bonus layer on top of it, so a
   hero at 13 strength with an ally and a herb contributes 13 + 4 + 4 = 21. The cap is enforced on the
   *configured* value only; the engine never polices it mid-round. Die-count breakpoints are untouched,
   since those hang off willpower.
22. **One herb per round. [R]** Even holding several. §7's "brew and herb may each be used at most once
   per round" caps the *action*; reading it per token would make it vacuous, since each token is
   single-use.
23. **Three herb tokens exist: one +3 and two +4, each usable once. [R]** A fixed supply shared out
   among the heroes — each of the three is either unassigned or held by exactly one hero, so a group
   can never field more than three herbs and never two +3s. §7's table row
   (`Medicinal herb | +3 on his value | 2`) is wrong on the value, the use count *and* the target.
   The **configuration surface** for assigning them is routed to
   [`07`](07-domain-model-and-config.md).

### Corrections owed to `GAME_RULES.md`

The map's "rules are assumed correct" premise holds *after* these four fixes, which are now
[`02`](02-rewrite-game-rules.md)'s to make:

1. **§7 shield timing** — remove the shield from "brew, herb and shield have to be used immediately
   after the hero's own roll"; it is reactive, after the round's loss is known. Add its dragon-card
   use (content from [`16`](16-shield-vs-dragon-cards.md)).
2. **§7 herb row** — one +3 and two +4 tokens, each single-use, adding to **strength**.
3. **§13-Simulator** — "the only decision that is made with hindsight is the rune stone choice" is
   wrong on both halves: the rune stone is a per-round choice made blind, and the **shield** is the one
   hindsight decision. §7-Simulator's rune-stone probe-run paragraph goes with it.
4. **§6.4-Simulator** — "several wizards in one group" is unreachable; each hero exists at most once.

### Catalogue changes owed to the decision-point audit

- `DP-HELM-SUM` **deleted** (20 → 19).
- `DP-RUNESTONE` moves `B0` → `R3a`.
- `DP-SHIELD` moves to `R5b`, plus a second family (`DP-SHIELD-CARD`) at card resolution, pending
  [`16`](16-shield-vs-dragon-cards.md).
- `DP-ARCHER-STOP` now precedes `DP-WIZARD-FLIP` within a hero's roll.
- `DP-HERB` becomes "which herb, if any" rather than a yes/no.

### New scope raised by the user during this ticket

Not part of the round mechanics, routed rather than ruled here:

- **Locking depletable items** — the user must be able to forbid the auto-policy from spending brew,
  herb and shield in modes A and B. Routed to [`04`](04-auto-policy.md),
  [`07`](07-domain-model-and-config.md) and [`10`](10-ui-layout-prototype.md).
- **Temporary modifiers** — a free integer adjustment (positive or negative) to each hero's strength
  and willpower, added on top of the permanent values and reset to 0 after every battle round, so
  unknown items from newer editions can be represented without modelling them. Routed to
  [`03`](03-engine-architecture.md), [`07`](07-domain-model-and-config.md) and
  [`10`](10-ui-layout-prototype.md).

## Amendment, from the shield-versus-cards ruling

[`16`](16-shield-vs-dragon-cards.md) resolved the question this ticket's ruling 3 opened, and in doing
so corrected the ruling's framing.

**Ruling 2 (scope — the raising hero only) is about the battle-round usage exclusively.** The shield
turns out to be **two usages of one item**: in a battle round it is a personal absorber, per hero, each
hero shielding his own loss; against a dragon card it cancels the whole effect for the **whole group**,
and only **one hero may spend one charge**. Ruling 2 does not carry over to the card usage.

**Ruling 3 ("one shield use does one job") is restated.** The constraint is real — one charge for the
group per card — but its reason is not a limit on the hero. In a dragon fight there is **no round
willpower loss at all** (a sixth rules error, routed to [`02`](02-rewrite-game-rules.md)), so `DP-SHIELD`
at `R5b` never fires there and the two usages can never compete for the same charge. The "a hero who
shielded the round's loss cannot also shield a card that round" clause describes a situation that
cannot occur.

**Ruling 16's sequencing is unaffected** for ordinary creatures.
