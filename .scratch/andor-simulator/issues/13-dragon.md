# The dragon: lives, the card stack, and group-wide effects

Type: grilling
Status: resolved
Blocked by: 03, 04, 11

## Question

How does the Legend 5 dragon fit an engine built for creatures with willpower?

Deliberately last on the map: the dragon is roughly a third of `GAME_RULES.md`, it is the only creature with lives rather than willpower and fixed dice regardless of state, and it is explicitly **not** the template for custom creatures — the map rules a generalised boss framework out of scope. So the question is how to special-case it *well*.

Settle:

- ~~**Lives versus willpower.**~~ **Settled** by [`07`](07-domain-model-and-config.md) (`health.unit: 'lives'`, no dragon type) and [`16`](16-shield-vs-dragon-cards.md) (the card *is* the life; a dragon fight applies no round willpower at all).
- ~~**The card stack**~~ — **shape settled** by [`07`](07-domain-model-and-config.md) (`dragonCards: CardId[] | null`, a queue, duplicates allowed, drawn from the PRNG at configure time and re-drawn by `reseed`) and its rotation by [`16`](16-shield-vs-dragon-cards.md) §5. What is left here is only the **contents**: what a `CardId` denotes and whether the five cards are a fixed table.
- **Card effects on the group.** Strength taken one point at a time from the strongest hero (counting allies, never below 1); willpower given to the hero with the least, never the wizard, ties broken at random; the "raise to 14 / to 10" cards; refilling half-filled brews. These reach across the whole group and mutate heroes in ways nothing else does — decide where that code lives, and what each effect's **option** and **target** rows contain (Q16–Q22).
- ~~**Only heroes still standing**~~ — **struck** by [`16`](16-shield-vs-dragon-cards.md): the dragon can never knock a hero out, so every participating hero is standing when the card resolves. A hero who *left* pre-round (`R1a`) never took part. What remains is Q23: may a **card** knock a hero out.
- **The declined options.** `GAME_RULES.md` deliberately declines two card options — giving up an item, and trading an item for 2 strength points — because they are decisions about the whole legend rather than this fight. The map keeps that as out of scope for the auto-policy, but in **mode C** a human could genuinely want to take them. Decide whether mode C offers them.
- **Toggling the cards off**, which the rules describe as a way to measure what the cards are worth. Is that a user-facing option?

## From the decision-point audit

[`01`](01-decision-point-catalogue.md) found **ten** dragon-card decision points, including an **allocation family** the ticket did not anticipate: cards 1, 3 and 5 require choosing *which hero* is affected, and the rules never name one — only the `Simulator` blocks do. **Superseded in part by [`16`](16-shield-vs-dragon-cards.md):** those ten yields have collapsed into the single **`DP-CARD`**, so what follows is a list of *content* to settle, not of yields to place. §12.1-Simulator's "only heroes still standing" clause is **struck** rather than promoted; its card **timing** survives (the card is turned after the round is settled), but with no round willpower loss to come "on top of".

Answer §5 Q16–Q24 of [`research/decision-points.md`](../research/decision-points.md) here:

- Q16 Card 1 strength allocation — is the distribution genuinely free for the players?
- Q17 Card 1 willpower gain — may it be split across heroes, or must it go to one?
- Q18 Card 3 "up to 2" — may a refill be declined? Must the brew be half-filled?
- Q19 Card 3 raise — is the hero choice free, and may they decline?
- Q20 Card 5 lose, "keep anyone from reaching 0" — read as "reaching 1", or dead text given the strength floor?
- Q21 Promote §12.1's card timing and "only heroes still standing" to rules, or keep as revisitable assumptions?
- Q22 What happens when neither branch of a card can be carried out in full?
- Q23 Can a dragon card knock a hero out — rule, or just prudent policy?
- Q24 Should mode C offer the two options declined by §14 (card 2 "give up an item", card 4 item-for-strength exchange)?

## From the domain model

[`07`](07-domain-model-and-config.md) fixed the stack's *shape*; the behaviour is still this
ticket's:

- **`dragonCards: CardId[]`, a plain array used as a queue** — draw at index 0, remove on a win, move
  to the bottom on a draw or a loss. An immutable order plus a cursor cannot express a rotation.
- **Duplicates are allowed**, so §12.1-Simulator's "filled up with further shuffled copies" for a
  dragon with lives ≠ 5 needs no special case.
- **`null` means the cards are switched off** (`--no-dragon-cards`), so the toggle costs no extra
  field.
- The stack is drawn from the PRNG when the battle is **configured** and re-drawn by `reseed`; its
  length agreeing with `health.current` is a validation **warning**, never an invariant.
- The dragon is not a type: `health.unit === 'lives'` is the whole of its difference, and one life is
  lost per lost round.

## From the auto-policy

[`04`](04-auto-policy.md) ruled the nine non-dragon decision points and explicitly left the **card
allocations** (audit Q16–Q24) here. Two things it fixed that bind this ticket:

- **The auto-policy draws no randomness at all** outside the dragon. Ties in `04`'s decision points break
  by hero order. The card policies' "random tie-break" is therefore the **only** PRNG consumer besides the
  dice and the card shuffle — decide deliberately whether it stays random (unbiased statistics) or becomes
  deterministic (one less stream position to line up on restore).
- **Item locks bind the auto-policy only**, and `itemsPolicy: never` is equivalent to every lock set. Card
  3's brew refill and card 2/4's item options must say how they interact with a locked item.

## From Mode C

[`11`](11-mode-c-ux.md) settled the *shape* of the dragon card in the round sheet, and leaves the
contents here:

- A drawn card is **a row on the round sheet**, carrying the card, a **"different card" picker** and
  the option choice. Card draws are **overrides** exactly as dice are: the app draws, the table may
  replace, and the swap is handled by round **replay** — nothing has to be un-drawn.
- The option choice is a **row affordance**, not a blocking prompt: tappable at any point in the
  round until Apply.
- Still yours: what the stack contains, whether a played card is removed, how lives interact, and
  the group-wide effects.

## From the shield ruling

[`16`](16-shield-vs-dragon-cards.md) settled the shield half and, in doing so, changed the fight this
ticket describes. Four things are now fixed, and three are handed over.

**Fixed:**

- **A dragon fight applies no round willpower to either side** (a sixth rules error, routed to
  [`02`](02-rewrite-game-rules.md)). The round's outcome selects a card section; the difference is used
  only for its sign. So this ticket's "lives versus willpower" question is larger than it looked: the
  dragon is not merely a creature with a different health pool, it suspends §1 step 4 entirely.
- **The card *is* the life.** Removed on a won round; that removal is the life lost. Confirms
  [`07`](07-domain-model-and-config.md)'s schema rather than changing it.
- **The dragon can never knock a hero out**, so §12.1-Simulator's "only heroes still standing" clause is
  dead text and struck. Every participating hero is standing when the card resolves. **This does not
  answer Q23** — whether a *card* may knock a hero out is still yours.
- **One merged yield, `DP-CARD`**, fired once per card resolution and fired **always**, even when
  nothing is left to choose. Answered with `{ kind: 'shield', hero }` or
  `{ kind: 'effect', option?, target? }`. Catalogue 19 → 18.

**Handed to this ticket:**

- **The contents of the card-resolution rows.** The surface is settled: the effect on top, then a
  **shields** row (blockable effects only), an **options** row, and a **targets** row that appears once
  an option is selected and that effect is single-hero. Exactly one selection across shields and
  options; forced choices are rendered pre-selected and disabled; selection and confirmation are two
  separate acts, always both. What goes *in* the options and targets rows — per card, per section — is
  Q16–Q22 and is yours.
- **Q23** (may a card knock a hero out) and **Q24** (does play offer §14's two declined options) are
  untouched.
- **A validation warning worth adding**: with `dragonCards: null` and no round willpower loss, a dragon
  fight costs the heroes *nothing at all*. The toggle exists to measure what the cards are worth, so
  this is a warning rather than a refusal — but the user should be told.

## Also inherited

Smaller bindings picked up from tickets resolved after this one was written.

- [`10`](10-ui-layout-prototype.md): the creature panel's **dragon card stack is a stub** and was
  routed here, together with the cards-off toggle. The panel is the *configuration* surface (which
  cards, how many, on or off); the round sheet is the *resolution* surface. Also: **strength renders
  above willpower**, and item **locks surface in the notes row**.
- [`12`](12-toolchain-and-pwa.md): the card texts are user-facing prose in **two locales**, and
  multi-paragraph rules copy lives in **per-topic per-locale Markdown**, not the Paraglide catalogue.
  Whichever way card contents are modelled, the German and English wording of each effect has to have
  somewhere to live.
- [`08`](08-persistence.md): `dragonCards` is part of the persisted battle state and **may contain
  duplicates** (lives ≠ 5); it is one of the three fields that make configuration a state with no holes.
- [`06`](06-statistics-and-reporting.md): in a dragon fight, **expected strength loss** and
  **knock-out chance** are produced entirely by the cards. No statistic changes shape.
- [`15`](15-round-mechanics-adjudication.md) / [`07`](07-domain-model-and-config.md): the item shapes
  card 3 and cards 2/4 have to speak to are `brewPortions: 0 | 1 | 2` (so *half-filled* is exactly
  `1`), `herbs: Array<{ bonus: 3 | 4 }>` — **three single-use tokens** adding to **strength**, not the
  "two uses" §12 assumes anywhere — and `shieldUses: 0 | 1 | 2`. Herb locks are **per token**
  ([`10`](10-ui-layout-prototype.md)).
- [`03`](03-engine-architecture.md): the round loop's `health.unit === 'lives'` branch, and the rule
  **"if it can be computed, it is not stored"** — which bears on whether anything about the card
  resolution is kept in the battle state beyond the stack itself.

## What was still open (all answered below)

Everything else above is context. The live questions were:

1. **Card contents** — is a `CardId` an index into a fixed five-card table, and where do the card texts live?
2. **Q16–Q20, Q22** — the option and target rules of each effect: card 1's strength allocation and
   willpower gain, card 2's two win options and its draw/lose branches, card 3's refill and raise,
   card 5's three sections; and what happens when neither branch can be carried out in full.
3. **Q23** — may a card knock a hero out?
4. **Q24** — does **play** offer §14's two declined options (card 2's "give up an item", card 4's
   item-for-strength exchange)?
5. **The random tie-breaks** — §12's card policies are the only place the auto-policy would draw from
   the PRNG. Stay random, or become deterministic in hero order like everything else in [`04`](04-auto-policy.md)?
6. **Where the group-wide mutation code lives** — a `dragon` module under `engine`, or inside `battle`.
7. **The configuration surface** for the stack, and the cards-off validation warning.

## Answer

Ten rulings. Two of them reach well past the dragon: **the cards can never be switched off**, which
deletes a field three other tickets had already specified, and a **copyright direction** that binds
every user-facing surface in the app. Everything else settles the contents of a dragon card.

Two things I got wrong mid-ticket and the user corrected are recorded as such in §2 and §4 — they are
the sharpest parts of the ruling and would read as arbitrary without the correction.

### 1. Effects are data, not code **[R]**

`CardId` is an index into a static **`DRAGON_CARDS`** table in `domain`, beside the hero board. A card
is three **sections** keyed by the round's outcome; a section is

```
{ effects: [Effect] | [Effect, Effect], blockable: boolean }
```

and an `Effect` is a closed vocabulary:

```
| { kind: 'loseStrength';   amount: number; scope: 'group' | 'hero' }
| { kind: 'loseWillpower';  amount: number; scope: 'group' | 'hero' }
| { kind: 'gainWillpower';  amount: number; scope: 'group' }
| { kind: 'raiseWillpower'; to: number }            // card 3 draw / lose
| { kind: 'refillBrew';     upTo: number }          // card 3 win
| { kind: 'loseItem' }                              // card 2 draw / lose, branch (a)
| { kind: 'exchangeItemForStrength'; amount: number } // card 4 draw / lose
| { kind: 'nothing' }                               // card 4 win
```

The alternative — an opaque id and a hand-written resolver per card per section — was rejected because
[`16`](16-shield-vs-dragon-cards.md) had already ruled the *surface* generic: blockable is "any
inflicted loss", the options row is "the section has two effects", the targets row is "the effect is
single-hero". Under a hand-written resolver that surface is a fiction and every row is bespoke anyway.
Making the fifteen slots data is what lets one component render all of them.

**`blockable` is an explicit boolean on the *section*, not derived** — user-ruled, so a future card can
carry a negative but unblockable effect. It sits on the section rather than the effect because a **card
block** cancels the whole section ([`16`](16-shield-vs-dragon-cards.md) ruling 2): choosing a shield
*is* declining to choose an option, so a per-branch `blockable` would make the shields row appear or
vanish depending on an option the user cannot choose. [`16`](16-shield-vs-dragon-cards.md)'s "any
inflicted loss, 7 of 15 slots" survives as the *principle the table is filled in from*, no longer as
the implementation.

The table may **grow** later (the user wants room for more cards, with five dealt from a larger pool);
`CardId` is therefore a stable identifier, not a position, and nothing may assume the table has exactly
five rows.

### 2. Allocation, discard, and the forced branch **[R]** — Q16, Q17, Q20, Q22

**Every group-wide strength or willpower change is freely splittable across participating heroes.**
Not just card 1's two strength points: the rule is general, and it is the user's, overturning §12's
`Simulator` blocks wholesale as policy rather than rules.

- **Strength floors at 1** and reaching 1 is *not* a knock-out.
- **Willpower floors at 0**, and reaching 0 *is* a knock-out (§3).
- **Discard rule**: the effect must be applied as far as the group can absorb it; whatever cannot be
  absorbed is **discarded**. A group all at strength 1 pays no strength at all.

**Q22 has no separate answer** — "what if neither branch can be carried out in full" dissolves into the
discard rule plus the forced-branch rule below. §12.3-Simulator's *"only if **no** hero has 5 willpower
does it fall back on the second option"* is revealed as pure policy: the *rule* never had an unpayable
case, because an unpayable remainder is simply discarded.

**The forced branch — a correction.** I first ruled that discard applies everywhere, and the user
corrected it: where a section offers **two branches**, an unpayable branch does not shrink, it forces
the other one. Stated exactly:

> A branch is **available** only if it can be carried out **in full**. Where a section offers two
> branches and exactly one is available, that branch is **forced** — rendered pre-selected and disabled
> like any other forced case. Where a section offers one branch, or neither branch is available, the
> discard rule applies and as much as possible is paid.

Reading "can pay 1 of 2 strength" as keeping the strength branch available would let a group buy off an
item for one point, which is plainly not what "or" means. This bites on exactly one section —
**card 2 draw/lose (item *or* 2 strength)**, the only section whose two branches are not both
quantities. Card 2 and card 5's win sections are never fully unpayable, because knock-outs absorb
willpower all the way to 0.

**Q20 specifically**: card 5's *"split over several heroes if that is needed to keep anyone from
reaching 0"* is **dead text** under our floor of 1. It is not reinterpreted as "reaching 1" — that
would forbid taking a hero *to* 1, which §12.6-Simulator explicitly does.

**Q16 / Q17 specifically**: card 1's 2 strength and its 4/3/2 willpower gain are both free allocations;
the gain is capped at 20 per hero. §12.2-Simulator's *"'strongest' counts Prince Thorald and the shield
dwarves"* remains dead text — the ally is a group bonus ([`07`](07-domain-model-and-config.md)), already
routed to [`02`](02-rewrite-game-rules.md).

**The `DP-CARD` answer shape widens.** [`16`](16-shield-vs-dragon-cards.md) §5 fixed it as
`{ kind: 'effect', option?, target?: HeroKind }`, written when every effect was single-hero.
`target?: HeroKind` cannot say "1 point to the dwarf, 1 to the warrior". Amended to:

```
{ kind: 'shield'; hero: HeroKind }
| { kind: 'effect'; option?: 0 | 1; allocation?: Array<{ hero: HeroKind; amount?: number; item?: ItemKind }> }
```

One shape serves all four cases: an amount-split (entries with `amount`), a single target (one entry),
card 3's up-to-two brews (two entries, no `amount`), and the item options (one entry with `item`). The
engine's check that the amounts sum to the effect's total — or to the most the group could absorb — is
the same code as the round sheet's "2 of 2 allocated" counter.

**The targets row gains steppers.** [`16`](16-shield-vs-dragon-cards.md) described it as one chip per
hero, which only works for a single-hero effect. For a `scope: 'group'` effect with an amount above 1
it is **per-hero steppers with a running allocated/total counter**. Chips alone would mean tapping a
hero six times on card 2's group branch.

### 3. Knock-outs, the buffer, and which willpower is read **[R]** — Q23

**A card can knock a hero out.** User-ruled: reaching 0 current willpower is *always* a knock-out, with
the usual strength point and restore to 3 — including on a round the heroes **won** against the dragon
and drew card 2 or card 5. §12.3-Simulator's *"so nobody is knocked out by the card"* is a consequence
of its choice of hero, i.e. policy, not a rule. This is distinct from
[`03`](03-engine-architecture.md)'s ≤ 0 **at round start**, which is a *leave*; both survive.
`R10`'s knock-out re-check therefore stays in the round loop and is load-bearing.

Since [`16`](16-shield-vs-dragon-cards.md) established that the dragon itself can never knock anyone
out, **cards are the only knock-out risk in a dragon fight**, and they arrive on rounds the heroes win.
That is counter-intuitive enough to deserve a line in the rewritten §12.

**Which willpower each step reads** (the user's ruling, sharper than the recommendation put to them):

| Step | Reads |
| --- | --- |
| Card 3's eligibility test (*below 14 / below 10*) | **current** |
| "the hero with the least willpower" (target ranking) | **effective** |
| Applying a willpower loss | **effective** — the temporary-modifier buffer is depleted first, then current |
| Knock-out test | **current === 0** |

So a hero at current 12 with a +3 buffer still qualifies for the raise to 14 (the raise sets a
permanent value), while a hero at current 2 with a +3 buffer absorbs a 4-point card loss down to
current 1 and is not knocked out.

**The buffer is cleared at the close of the round**, after the card resolves and after the knock-out
re-check — one clearing step, no dragon special case. This pins down what
[`03`](03-engine-architecture.md) and `CONTEXT.md` left as "cleared each round". In a dragon fight the
buffer reaches the card **completely unspent every round**, because there is no round willpower loss to
eat it first.

### 4. Card 3, and the two options play offers **[R]** — Q18, Q19, Q24

**Card 3 (Q18, Q19): neither gain is declinable, both targets are free.** "Up to 2" is a cap, not a
permission; refusing a pure gain has no strategic content in a single fight, so the options row never
offers "decline". *Half-filled* is exactly `brewPortions === 1` — 0 and 2 are untouched. **An item lock
does not block a refill**: a lock forbids *spending*, and refilling is its opposite. Where fewer than
the cap qualify, or none does, the row renders pre-selected and disabled and `DP-CARD` still fires as
the confirm step.

**Q24: play offers both options §14 declines** — card 2 draw/lose's *"give up an item"* and card 4's
*"exchange an item for 2 strength points"*. This **redraws the map's scope boundary**: its Out-of-scope
section read *"the two dragon-card options that trade items away"*, and that line is struck. The
justification is the audit's: a human at the table has exactly the legend-wide information the
auto-policy lacks, and entering the round the table actually played is the whole premise of `play`.

- **Eligible items**: any item a hero currently holds in a non-absent state — helm, rune stones, a brew
  with 1 *or* 2 portions, a shield with 1 *or* 2 uses, one herb token. Partially spent items count and
  are lost with whatever is left in them. **Inert** items count (giving away the archer's useless helm
  is the obvious play). Chosen as a **(hero, item)** pair.
- **Locks are ignored in play**, as everywhere.
- **Card 2 takes from any hero** (it is the group's loss); **card 4 gives the 2 strength to the same
  hero** who gave the item up (*"a hero may exchange"*). Card 4's +2 is **permanent strength capped at
  14**, so a hero already at 14 can still make the trade and it buys him nothing — rendered rather than
  hidden.

**A correction that follows.** I told the user in round 1 that this left `odds` and `autopilot`
untouched. That is **wrong**, and the user caught it: by §2's forced-branch rule, a group that cannot
pay card 2's 2 strength **must** give up an item, and `auto` has no way to decline. So modes A and B
need the "an item leaves the battle permanently" model after all. It is rare — it needs the whole group
at strength 1 — but it is reachable, and it changes the fight *after* this one.

### 5. The auto-policy for `DP-CARD`'s effect branch **[P]**

[`16`](16-shield-vs-dragon-cards.md) §8 already ruled the **shield** branch (block when the group's
willpower cost ≥ `shieldThreshold` 5, or any strength cost ≥ `strengthThreshold` 1; raiser first in
hero order among unlocked shields). This is what `auto` does when it does not block, or has no charge
left.

- **No PRNG draws at all.** §12's four *"ties are broken at random"* clauses become **hero order**,
  making [`04`](04-auto-policy.md)'s rule unconditional and leaving the dice and the card shuffle as
  the only PRNG consumers in the app. The cost is the same early-heroes-first bias
  [`04`](04-auto-policy.md) already accepted and stated.
- **Gains** (card 1 draw/lose, card 3's raise): all to the **lowest-willpower non-wizard**; the wizard
  exclusion is policy, not rule, so `play` may hand him the points. §12.2's *"if the group consists
  only of wizards"* special case dissolves into the policy's fallback when no non-wizard is eligible.
- **Strength losses**: §12's one-at-a-time-from-the-strongest rule, which self-splits between equally
  strong heroes and stops at 1.
- **Willpower losses (card 2 and 5 win)**: **avoid the knock-out first, then touch fewer heroes.** Take
  the single-hero branch and give it to the lowest-willpower hero who can still afford it; if nobody
  can, take the group branch and spread from the **highest** willpower downwards, which absorbs the
  most before anyone reaches 0; if a knock-out is unavoidable either way, take the branch that knocks
  out fewer heroes, ties to the single-hero branch. This is §12.3-Simulator's intent restated so it
  still has an answer in the cases §12 assumed away.
- **Refills**: never declined; targets in hero order.
- **Card 4's exchange**: always declined, as §14 has it.
- **Card 2's item branch, when forced**: **unlocked items before locked ones**, so a lock keeps its
  item as long as possible without ever making a card unresolvable. Among unlocked: **inert items
  first**, then the depletable with the **fewest remaining uses** (a 1-portion brew before a 2-portion
  one), then by kind `herb → brew → helm → rune stones → shield`, hero order breaking ties. The shield
  is last because in a dragon fight it is the most valuable item on the board — it is the only thing
  that can cancel a card outright.

**This makes an item lock a preference rather than a veto, for the first time.** Everywhere else
([`04`](04-auto-policy.md), [`16`](16-shield-vs-dragon-cards.md)) a locked item is simply invisible to
`auto`. Here it can still be taken, because the alternative is a card that cannot resolve. The same
applies to `itemsPolicy: never`, defined as equivalent to every lock being set.

### 6. The stack: no toggle, five cards, and a pinnable order

**The cards can never be switched off.** User-ruled: *"a dragon fight without cards makes no sense; we
should neither allow nor model such a case."* This deletes `dragonCards: null` and with it three
settled rulings — [`07`](07-domain-model-and-config.md)'s *"`null` means the cards are switched off, so
the toggle costs no extra field"*, [`16`](16-shield-vs-dragon-cards.md)'s cards-off corollary and its
proposed validation warning, and this ticket's own "is the toggle user-facing?" question.
§12.1-Simulator's `--no-dragon-cards` passage joins the dead text going to
[`02`](02-rewrite-game-rules.md). **`DP-CARD` now fires on every round of every dragon fight,
unconditionally.**

**Always five lives at battle start, and never duplicates.** §12.1-Simulator's *"if the dragon is given
a number of lives other than 5 (`wp=N`), the stack is cut down or filled up with further shuffled
copies"* is dead text, routed to [`02`](02-rewrite-game-rules.md) along with the `wp=` flag it is
written in terms of. The stack is always a **subset** of distinct cards dealt from `DRAGON_CARDS`,
never a multiset. Duplicates stay a validation **warning** rather than becoming unrepresentable,
because the lenient reader must tolerate an old saved state that has them.

**Schema:**

- `dragonCards: CardId[]` — always present, empty for a willpower creature, top of stack first. Not
  nullable and not optional: one shape, no third state. The lenient reader coerces a missing or `null`
  field to `[]` with a warning.
- `dragonCardsPinned: boolean` — **new**. `reseed` reshuffles the stack **iff** it is false.
- `health.current` for a `'lives'` creature is **derived from the stack length**, not stored beside it.
  With "the card *is* the life" and no cards-off case left, they are the same fact with no exception,
  so [`07`](07-domain-model-and-config.md)'s stack-length-≠-lives warning is removed along with the
  field it guarded. This is [`03`](03-engine-architecture.md)'s "if it can be computed, it is not
  stored", applied once more.

**Why pinning is necessary.** [`07`](07-domain-model-and-config.md) has the stack re-drawn by `reseed`,
and [`05`](05-worker-protocol.md) runs every fight as `reseed(template, deriveFightSeed(runSeed, i))` —
so a user-specified stack would be reshuffled away in all ten thousand fights, exactly the runs the
feature exists to make correct. Never reshuffling is equally wrong: a *fresh* dragon fight's card order
must vary per fight or the run is conditional on one shuffle. One boolean gives both, and the user
chooses between them by whether they actually know the order.

**The stack editor** (the user's proposal, and the strongest idea in this ticket). The remaining stack
is *knowable to a real table*: every turned card is seen — removed face up on a win, sent to the bottom
otherwise — so after one pass the players know the exact order, and before that they know what is gone.
Which cards are gone swings the odds hard, because cards 1 and 4 cost almost nothing while 2 and 5
carry every knock-out in the fight. Without the editor, mid-fight dragon odds answer a different
question than the one asked.

- Lives is **not** a separately editable field; the stack is the thing you set.
- The editor lives in the **creature panel behind an advanced disclosure**, collapsed, appearing only
  for `health.unit === 'lives'` — not in the Settings card, which is otherwise app- and run-level and
  would orphan it from the lives count it replaces. It fills [`10`](10-ui-layout-prototype.md)'s stub.
- Contents: the cards as **reorderable rows, three lines each** (win / draw / lose, in our own wording
  per §7, plus an emoji per effect kind), with a present/removed toggle per card. Reuses
  `svelte-dnd-action`, already committed for hero order.
- Confirming the editor **pins** the stack. A **Reshuffle** action unpins and re-deals. Setting only
  "lives remaining: N" without opening the editor leaves it **unpinned**, dealing a random N-of-5 per
  fight — the honest reading of *"two are gone and I don't remember which"*.
- **Not shown by default, revealed on request.** My round-2 "never show the stack, it would spoil the
  fight" was too strong: [`11`](11-mode-c-ux.md)'s "different card" picker already lists every card,
  and a user who deliberately opens an editor is not being spoiled.

### 7. What the app may say about a card — a copyright direction **[map-level]**

User-ruled, and **explicitly a direction rather than a complete answer**; this map will not close the
legal question.

- **In**: game mechanics, and our own explanations of the rules and of UI elements (the ~30 help
  modals are *not* affected — explaining how a battle round works is fine).
- **Out**: printed prose, never copied and never recreated. The dragon cards' text will never appear in
  the simulator. More broadly, **story content is out** — it is the core of the game, whereas
  simulating a battle is an addition to it.
- **Artwork**: emoji where they fit, nothing else.
- **Names**: real game terms are fine (the app already says "warrior", "witch's brew", "large black
  die"). **The dragon cards have no official name**, so there is nothing to show: a card is identified
  **by all of its effects combined**, rendered in our own mechanical wording. `CardId` and the 1–5
  numbering are internal handles and are **never shown to the user** — §12.1 says as much itself.

`GAME_RULES.md` is unaffected: it is an internal design document, never shipped.

### 8. Statistics: one new number **[P]**

Item loss is now reachable in simulated fights (§4), and it is a permanent cost that outlives the
fight — the same reasoning that made [`06`](06-statistics-and-reporting.md) add *expected strength
loss*. User-ruled: report the **chance of losing at least one item**, group-level, not per hero, with
**no distinction between one item and several** for now.

It is an estimate, so it carries a Wilson 95 % interval and one decimal place like every other
proportion, sits in [`06`](06-statistics-and-reporting.md)'s **third tier**, and appears only for a
dragon fight, since card 2 is the only thing in the game that can take an item. Item losses are also
recorded in the **decision log**, so `play` and `autopilot` show them on the sheet.

Otherwise no statistic changes shape: in a dragon fight *knock-out chance* and *expected strength loss*
are simply produced entirely by the cards.

### 9. Where the code lives — no new seam

The map rules a generalised boss framework out of scope, and this does not need a home of its own:

- **`domain`** — the `DRAGON_CARDS` table and the `Effect` vocabulary, beside the hero board.
- **`battle`** — resolution, as `R9` of the round loop, under the existing `health.unit === 'lives'`
  branch.
- **`policy`** — `auto`'s answers to `DP-CARD`, with every other decision point.
- **`rng`** — the shuffle.

[`12`](12-toolchain-and-pwa.md)'s import matrix is unchanged. The dragon stays a branch in the round
loop rather than a subsystem, which is the shape the out-of-scope ruling asked for.

### 10. Routed out of this ticket

- [`02`](02-rewrite-game-rules.md) — **three more `Simulator` passages struck as dead text**:
  `--no-dragon-cards`, the `wp=N` stack cut/fill, and §12's four "ties are broken at random" clauses.
  Plus: §12's `Simulator` allocation rules are **policy, not rules** (the rule is a free split with a
  discard remainder, and a two-branch section's unpayable branch forces the other); a card **can**
  knock a hero out, on a round the heroes won; and card 1's 4/3/2 gain must be stated without
  reference to a player count the engine never reads.
- [`07`](07-domain-model-and-config.md) — `dragonCards` loses its `null`; gains `dragonCardsPinned`;
  `reseed` reshuffles only when unpinned; `health.current` derived from stack length for a `'lives'`
  creature and its disagreement-warning removed; **new** `cardWillpowerGain: number` on the creature,
  preset-filled from player count (§2 above), keeping "the engine never reads player count" intact.
- [`03`](03-engine-architecture.md) — the temporary modifier is cleared at the **close of the round**,
  after card resolution and the knock-out re-check; `R10` is load-bearing.
- [`16`](16-shield-vs-dragon-cards.md) — `DP-CARD`'s answer shape widens from `target` to `allocation`;
  `blockable` becomes explicit section data rather than the derived "any inflicted loss"; the targets
  row gains steppers; the cards-off corollary and its proposed warning are deleted.
- [`04`](04-auto-policy.md) — §5's card policies; and **item locks become a preference rather than a
  veto** in the one forced case.
- [`06`](06-statistics-and-reporting.md) — the item-loss chance, third tier, dragon fights only.
- [`10`](10-ui-layout-prototype.md) — the creature panel's stack stub is filled: an advanced
  disclosure holding the reorderable stack editor, no cards-off toggle.
- [`01`](01-decision-point-catalogue.md) — audit Q16–Q24 all answered; **Q22 dissolves** rather than
  being ruled; Q21 resolves as *card timing is a rules fact, "only heroes still standing" is struck*.
- **The map** — the copyright direction into Notes; the two traded-away card options struck from
  Out of scope; the legal question narrowed in Not yet specified.
