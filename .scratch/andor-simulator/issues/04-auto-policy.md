# The auto-policy: default answers to every decision point

Type: grilling
Status: resolved
Blocked by: 01, 03

## Question

What does the auto-policy answer at each decision point, and how is each answer justified?

This is where modes A and B get their numbers, so every rule here is a claim about how a *good* player would play — and each one is an assumption of this application, never a rule of the game. `GAME_RULES.md` proposes answers; this ticket decides whether we adopt them, and pins down what they leave open.

Per decision point, settle:

- **The archer** — stop as soon as a die meets the expected value of the die being rolled (3.5 for a d6, 8.67 for the large black die)? That rule ignores how many dice remain, which is where its value comes from. Is a remaining-dice-aware rule worth the complexity?
- **The wizard** — flip when his gain is at least the best gain still expected from heroes who have not rolled, computed exactly by enumeration and never against dice not yet rolled. Settle how that expectation is computed and cached, and what several wizards in one group do.
- **Brew, herb, shield** — the "auto" items policy: use them only when the heroes' projected battle value falls short of the creature's expected value, and keep going until it doesn't. Settle the projection, the interaction between brew and helm, the "one per round" limits, and the shield rule (use when the hit would knock the hero out, or costs at least the threshold — default 5).
- **Retreat** — how the per-hero retreat threshold interacts with hours, overtime and the collective value.
- **Overtime** — paid at the start of the round, and a hero who would be taken to 0 by it withdraws instead.
- **Rune stones** — the entry choice. `GAME_RULES.md` settles it with a probe run over both variants before the real run; whether that survives contact with streaming and cancellation is currently in the map's fog.

Also settle: which of these are user-configurable (the map already fixes items-policy and shield-threshold as configurable) versus fixed, and how the policy's reasoning surfaces in the decision log so a player can see *why* the simulator drank the brew.

Needs exact expected-value maths as a dependency — decide here whether that is enumerated once at build time as a table or computed at runtime.

## From the decision-point audit

[`01`](01-decision-point-catalogue.md) settled the scope: the auto-policy must answer **18 of the 20** decision points. Only card 2's "give up an item" and card 4's item-for-strength trade are human-only, both declined by §14 as legend-wide judgements. Mode C makes **no** decision point moot — it has *more* yields than A/B; what becomes moot is the *policy configuration* (retreat thresholds, items-policy, shield-threshold, the rune-stone probe run, and every random tie-break).

§4.1 of [`research/decision-points.md`](../research/decision-points.md) lists the **11 `Simulator` sections that are genuine policy** — these are the defaults to design here. §4.3 lists **8 blocks mislabelled as policy that are actually rules**; do not treat those as tunable.

Also answer §5 Q27 here: do the policies' random tie-breaks draw from the seeded PRNG and get logged for replay?

Note: if *Adjudicate the round mechanics* rules the shield **blind** (Q1), §7-Simulator's shield policy is unusable as written and must be redesigned against expected values.

## From the round-mechanics adjudication

[`15`](15-round-mechanics-adjudication.md) settles several things this ticket was holding open:

- **The shield is reactive** (`R5b`), not blind. §7-Simulator's policy — use it when the hit would
  knock the hero out, or when it costs at least `shield-threshold` (default 5) — is computable exactly
  as written and needs **no** expected-value rewrite. The note at the end of the section above is moot.
- **The rune-stone probe run is dead.** The choice is per round (`R3a`), so the policy compares the
  black die's expected value (8.67) against the expected maximum of the hero's current willpower row,
  each round, for each carrier. No probe fights, no cross-run comparison.
- **`DP-HELM-SUM` no longer exists.** The helm resolves automatically as
  `max(highest single die, best identical-dice sum)`. Helm and brew remain mutually exclusive, so
  `DP-BREW` carries the whole trade-off: 2 × highest single die against the helm sum, on a fully-known
  roll.
- **Several wizards cannot happen** — each hero appears at most once. Drop that case.
- **`DP-HERB` is a choice of *which* herb**, not a yes/no: three tokens exist (one +3, two +4), each
  single-use, adding to **strength**, at most one per hero per round. The policy must pick which token
  to spend, not merely whether.

New settings this ticket owns:

- **`brew-threshold`, default 3.** Parallel to `shield-threshold`. The policy drinks only when doubling
  gains at least 3 over the alternative — a brew spent for +1 is a brew wasted. Settle whether the herb
  deserves the same treatment, given its bonus is a flat +3/+4 on strength.
- **Locking depletable items.** The user must be able to forbid the auto-policy from spending brew,
  herb and shield in modes A and B, so a run answers "should we take this fight *without* burning our
  consumables?". Settle whether that is one global switch, one per item kind, or per hero per item, and
  how it relates to the existing `items-policy` (`auto` / `always` / `never`) — the two overlap and
  should probably be unified rather than stacked. The helm and the rune stones are permanent and are
  never affected.

## From the domain model

[`07`](07-domain-model-and-config.md) fixed the configuration surface the policy reads:

- **Item locks are per hero, per item kind** — three booleans (`brew`, `herb`, `shield`) on hero
  state, rendered beside each item. They bind the **auto-policy only**; mode C ignores them.
  `itemsPolicy: 'never'` remains the coarse global hammer.
- **The policy must check effect, not configuration.** An **inert item** is legal and representable
  (an archer carrying a helm), so the policy reads `HERO_BOARDS[kind].helmEffective` rather than
  trusting `items.helm`.
- **Herb tokens are `{ bonus: 3 | 4 }` with no id**, held on the hero. The policy's choice is which
  *bonus* to spend, and the two +4s are interchangeable.
- Thresholds live in `policy`: `itemsPolicy`, `shieldThreshold` (5), `brewThreshold` (3).

## Answer

Every one of the nine non-dragon decision points now has a stated default, and each is an
**assumption of this application, never a rule of the game**. The dragon-card allocation policies
(audit Q16–Q24) stay with [`13`](13-dragon.md); this ticket rules everything else and fixes the knobs.

Two rulings depart from `GAME_RULES.md`'s `Simulator` blocks (§6.3, §7 rune stones); both are recorded
below and owed to [`02`](02-rewrite-game-rules.md).

### The archer — exact optimal stopping, not the naive 3.5 rule

§6.3-Simulator's "stop as soon as a die reaches the expected value of the die being rolled" ignores how
many dice remain, which is where the archer's whole value lives. **Replaced by backward induction**,
computed in `expectations` by enumeration:

| dice still to roll, current one included | expected value under optimal play | keep the current die at |
| --- | --- | --- |
| 1 (forced) | 3.500 | anything |
| 2 | 4.250 | ≥ 4 |
| 3 | 4.667 | ≥ 5 |
| 4 | 4.944 | ≥ 5 |
| 5 | 5.130 | ≥ 5 |

So on a 5-die row the archer rolls past everything below 5 until one die is left, then keeps at 4+.
The naive rule differs at exactly one place — it stops on a 4 with three or four dice still to come.

**The archer does not know about the wizard.** A 1 is worth 6 to an unused flip, but
[`15`](15-round-mechanics-adjudication.md) put the stop decision *before* the flip, and betting the
archer's die on a flip he is not promised couples the two policies for a gain that is not there.
Labelled assumption.

### The wizard — gain measured on the hero's value, threshold over every remaining opportunity

§6.4-Simulator leaves two things open; both are now fixed.

1. **Gain is on the hero's final die value, not on the die.** Flipping a warrior's first die from 1 to 6
   gains nothing if his other two dice show a 6. The gain is
   `E[hero's final die value | flipped] − E[… | not flipped]`, taken over that hero's dice still to roll,
   **helm sums and archer stopping included**.
2. **The threshold spans every remaining flip opportunity this round** — the rest of *this* hero's dice
   first, then each later hero's whole roll — not only "heroes who have not rolled yet". Flip when the
   current gain ≥ the best expected gain still available.

Both halves are exact enumerations over at most five dice, cached per (die type, dice count, helm).

**Mode C owes the human an advisory here (user addition).** The flip is the one decision whose cost is
invisible — declining spends nothing, so the mistake never announces itself. Mode C shows, **opt-in**,
what gain the policy's threshold demands at this moment. Routed to [`11`](11-mode-c-ux.md).

### `itemsPolicy auto` — the projection and what it aims at

**Projected group value** = `Σ (strength + ally bonus) over participating heroes + resolved die values +
E[die value] for heroes not yet rolled`, against the creature's `strength + E[die value]`, both exact.
The target is **≥, not >**: an equal battle value is a draw and nobody loses willpower.

**Spend only what closes the gap.** §7-Simulator's "keeps using items until the projection is good
enough *or nothing is left*" burns the group's consumables on a round it loses anyway; items keep their
value for a winnable round. **One carve-out**: spend anyway when the projected shortfall would knock a
participating hero out, since the shield may not be there to catch it.

Rejected: spending into an unclosable gap for the loss-reduction it buys (a smaller shortfall *is* a
smaller loss for every hero). That argument is real but already served by the shield's reactive rule,
which prices the actual loss rather than an expected one.

### Brew, herb, shield

- **`brewThreshold`, default 3.** Drink only when doubling gains ≥ 3 over the alternative — the helm sum
  for a helm carrier ([`15`](15-round-mechanics-adjudication.md): 4/3/3 with a helm is 8 drunk against 6
  helmed), the plain highest single die otherwise.
- **No herb threshold.** The herb's bonus is fixed and lands on **strength**, so a worth-it test is
  meaningless; whether to spend at all is the gap test above. The choice is **which token**:
  **spend the smallest token that closes the gap**, so a 3-point shortfall eats the +3 and keeps a +4.
  Spend none if the gap needs more than the hero can supply. The two +4s are interchangeable.
- **Shield — §7-Simulator adopted as written**, now that [`15`](15-round-mechanics-adjudication.md) made
  it reactive (`R5b`): raise when the hit would knock the hero out, or when it costs at least
  `shieldThreshold` (default 5) willpower. Per hero, in hero order, evaluated against **effective
  willpower** so a willpower modifier acting as a buffer counts before the knock-out test. Two carriers
  may each spend a use in the same round.
  Deliberately **not** added: hoarding the second use, or lookahead about the creature being nearly dead.
  That cleverness makes the decision log unexplainable.

### Greedy allocation, in hero order — a stated bias

Items are decided inside each hero's own roll window (`R3e`/`R3f`) and §13 forbids waiting, so hero 1
tests the gap knowing only *expectations* for heroes 2–4. If he closes it with his brew, hero 4's
cheaper herb is never consulted. A group-optimal allocation needs hindsight the rules refuse.

Accepted as an assumption, with its consequence named: **heroes early in the hero order burn consumables
first.** The user controls hero order, so this is load-bearing for more than the wizard and must be said
out loud in the UI copy and in the spec.

### Retreat and overtime

- **`retreatThreshold`, per hero, default 0 = never.** Compared against **effective** willpower at `R1a`,
  and it **looks through the overtime cost it is about to pay**:
  `effectiveWillpower − (overtime due ? 2 : 0) ≤ threshold` → leave. A threshold that ignores a cost it
  already knows about is not the threshold the user set. (Without this, a hero at 3 with `retreat=2`
  stays, pays 2, and enters the round at 1.)
- **Overtime: always taken when legal**, withdraw when it is not. The auto-policy has no reason to
  decline; `retreatThreshold` is the knob for that.

### The rune stones — degenerate, and the probe run is not merely dead but unnecessary

Exact expected die value per row, by enumeration, against the large black die's **8.667**:

| row | plain (highest single) | with helm (best identical sum) |
| --- | --- | --- |
| 1 die (wizard) | 3.500 | 3.500 |
| 2 dice | 4.472 | 5.056 |
| 3 dice | 4.958 | 6.306 |
| 4 dice (warrior, top band) | 5.245 | **7.528** |
| 5 dice | 5.431 | 8.754 |
| archer 3 / 4 / 5 dice under optimal stopping | 4.667 / 4.944 / 5.130 | — (§7: never a helm) |

**No row a hero can actually field reaches 8.667.** The only row that beats it needs five dice *and* a
helm — the archer's row, and §7 bars him from the helm. The black die also dominates on distribution up
to a needed value of 12: it can never roll below 6, where four plain dice fall short of 6 nearly half
the time.

So: **the carrier always rolls the black die**, every band, every round. Implemented as the *comparison*,
not as a constant, with a test asserting it comes out black for every shipped row — so the assumption
becomes visible the moment a row changes.

The one exception, recorded rather than acted on: needing **≥ 13** from a single hero, a helm warrior has
a 3.3 % chance and the black die none. A gap-aware variant was rejected — it buys a tail in rounds
already lost, and would make the rune stone the only policy reading the group's gap at `R3a`, before
anyone has rolled. Mode C offers the genuine choice.

Consequences already settled elsewhere and confirmed here: a rune-stone archer has no stop decision
(one die, kept), and a rune-stone carrier forfeits helm sums (one die is never identical dice).

### Tie-breaks: deterministic, no PRNG draws

Every tie in this ticket's decision points breaks **by hero order**. Ties here are rare and cosmetic (two
interchangeable +4 tokens; two heroes equally able to close a gap), and each PRNG draw is a stream
position that must line up when a battle is restored mid-fight. Audit **Q27 is answered for this ticket:
the auto-policy draws no randomness at all.** The genuinely random tie-breaks — the dragon-card
allocations, where randomness keeps the statistics unbiased — stay with [`13`](13-dragon.md) and will
draw from the same seeded stream.

### `itemsPolicy` versus the item locks

**Locks always win, including over `always`.** A lock is the user naming a specific hero's specific item;
a global setting overriding a specific one is backwards.

**One exception, from [`13`](13-dragon.md).** Dragon card 2's draw/lose section offers *item or 2
strength*, and where the group cannot pay the strength in full, the item branch is **forced** — `auto`
has no way to decline. There a lock is only a **preference**: `auto` gives up unlocked items first and
takes a locked one only when nothing else can be given, because the alternative is a card that cannot
resolve. `itemsPolicy: never` behaves the same way, being defined as every lock set. This is the only
place in the app where a lock is not a veto. That ticket also supplies the ordering among candidates
(inert first, then fewest remaining uses, then `herb → brew → helm → rune stones → shield`, hero order
breaking ties) and the §12 card policies generally — including the ruling that §12's four "ties are
broken at random" clauses become **hero order**, which finally makes this ticket's "no PRNG draws at
all" unconditional.

| `itemsPolicy` | meaning |
| --- | --- |
| `auto` (default) | the gap test above |
| `always` | spend at the first legal opportunity **where the item gains anything at all** — the brew still needs ≥ 1 over the helm fallback, the shield still needs a non-zero loss to prevent; `brewThreshold` and `shieldThreshold` are ignored |
| `never` | equivalent to every lock set |

`always` is a "what if we burn everything" instrument, not a licence to spend a use for zero gain.
The helm and the rune stones are permanent and no lock touches them.

### The knob inventory

**Configurable**: `retreatThreshold` (per hero, 0), `itemsPolicy` (`auto`), `shieldThreshold` (5),
`brewThreshold` (3), and the three per-hero item locks (`brew`, `herb`, `shield`).

**Fixed, labelled as assumptions, not tunable**: the archer's stopping table, the wizard's flip
threshold, the rune-stone answer, the herb's smallest-sufficient-token rule, the greedy hero-order
allocation, and overtime-always.

In **mode C** every configurable one is inert and hidden — the human *is* the policy — exactly as
[`research/decision-points.md`](../research/decision-points.md) §3.3 predicted.

### Audit Q26, confirmed

Brew, herb and shield uses are per **battle**; nothing replenishes them except a card-3 win refilling
brews; and §7's "items may not change hands during a fight" means there is **no transfer decision
point** — item assignment is configuration only.

### Expected values: runtime, memoised in `expectations`

Computed by enumeration at runtime, lazily memoised at module level, keyed by (die type, dice count,
helm). [`03`](03-engine-architecture.md) ruling 7 forbids memoisation **inside the engine** — a mid-battle
edit must never hit a stale cache — but `expectations` is a pure function of a row shape, not of battle
state, and ruling 13 already names it cacheable. A build-time generated table was rejected: a build step
and a second source of truth for numbers a test can assert directly.

### The decision log

[`03`](03-engine-architecture.md) ruling 9 fixed the entry shape; this ticket fills in the rationale
union, one variant per decision point, structured so it renders in German and English:

| decision point | rationale carries |
| --- | --- |
| `DP-RETREAT` | effective willpower, overtime cost looked through, threshold |
| `DP-OVERTIME` | hours left, overtime left, willpower after the cost |
| `DP-RUNESTONE` | black-die expectation vs the hero's row expectation |
| `DP-ARCHER-STOP` | the die, dice remaining, the stopping value it was tested against |
| `DP-WIZARD-FLIP` | gain of this flip, best gain still expected, where that best gain sits |
| `DP-BREW` | doubled value, helm-sum alternative, gain, `brewThreshold` |
| `DP-HERB` | token spent, shortfall it closed, tokens retained |
| `DP-SHIELD` | loss prevented, whether it was a knock-out, `shieldThreshold` |
| gap-test refusals | projected group value, creature's expected value, shortfall, why nothing was spent |

Mode A writes no log. The refusal row matters: "why did it *not* drink" is the harder question and the
policy must be able to answer it.

### Routed elsewhere

- **[`11`](11-mode-c-ux.md) — two mode-C advisories, both user additions, both opt-in:**
  1. the **wizard-flip hint** (§ above) — what gain the threshold demands, shown at `DP-WIZARD-FLIP`;
  2. the **expected final battle value** — the same projection the `auto` policy computes (group value
     with exact expectations for rolls still to come, against the creature's expected value), displayed
     so a human can judge an item or a retreat. Mode C gets the policy's *own* arithmetic surfaced, not a
     second calculation of it — which means `expectations` and the projection must be callable from the
     main thread, not only inside the worker. That constrains [`12`](12-toolchain-and-pwa.md)'s module
     layout and [`05`](05-worker-protocol.md).
- **[`02`](02-rewrite-game-rules.md) — two more `Simulator` corrections**, on top of the five it already
  owes: §6.3-Simulator's naive stopping rule is replaced by the optimal-stopping table, and
  §7-Simulator's rune-stone probe run is not merely dead (per [`15`](15-round-mechanics-adjudication.md))
  but pointless — no fieldable row beats 8.667.
- **[`10`](10-ui-layout-prototype.md)** — the hero-order consumable bias needs to be visible where hero
  order is set, not buried in a spec.
- **[`13`](13-dragon.md)** — owns the card allocations and the only random tie-breaks in the app.


## Amendment, from the shield-versus-cards ruling

[`16`](16-shield-vs-dragon-cards.md) gave the auto-policy the dragon-card shield rule this ticket left
open, and added one tunable.

**`DP-CARD`, shield branch.** `auto` raises a shield when the effect would knock a hero out, **or**
when either of two independent tests passes:

- the effect's **group-total willpower** cost ≥ `shieldThreshold` (default **5** — the existing
  setting, reused unchanged);
- the effect's **total strength** cost ≥ `strengthThreshold` (**new**, default **1**, so any strength
  loss is worth a charge).

Testing the group total rather than the largest single hero's loss is what separates card 2's two win
options: 6 willpower spread over the group is blocked, 4 willpower on one hero is not. At the defaults,
`auto` blocks card 1's win, all three sections of card 2, card 5's draw and lose, and card 5's win only
on its group option.

**`strengthThreshold`** is deliberately not named `cardStrengthThreshold`: the user wants it reusable
by other strength-cost decisions later. It lives in `config.ts` beside `shieldThreshold` and
`brewThreshold`.

**Which hero spends the charge** — the **first in hero order** holding an unlocked shield with a charge
left. Consistent with this ticket's universal hero-order tie-break, its "no PRNG draws at all" rule, and
its stated early-heroes-burn-consumables-first bias. **Locks bind `auto` only**: a locked shield is
invisible to it, and if every shield is locked the effect is simply taken. `itemsPolicy: never` remains
equivalent to every lock set.

Note that the shield's *battle-round* policy is untouched, and never applies in a dragon fight — see
[`16`](16-shield-vs-dragon-cards.md) ruling 6.
