# Which dragon-card effects a shield can block

Type: grilling
Status: resolved
Assignee: Sebastian
Blocked by: —

## Question

[`15`](15-round-mechanics-adjudication.md) established that the shield has a second use the rules
document never records: besides preventing a round's willpower loss, it can **block certain dragon-card
effects**, and it must be raised *at the moment that effect executes*. One shield use does one job —
a hero who shields the round's loss cannot also shield a card that round.

`GAME_RULES.md` §12 is therefore incomplete. Settle, per card effect:

- **Which of the ten card effects are blockable at all.** The willpower costs are the obvious
  candidates; strength losses, willpower *gains*, the "raise to 14 / to 10" effects and the brew
  refills need an explicit yes or no each.
- **What "blocked" means for a group-wide effect.** Card effects reach across the whole group, but
  [`15`](15-round-mechanics-adjudication.md) ruled the shield protects only the hero who raised it.
  Does blocking a group-wide cost exempt just the raising hero, or cancel the effect outright?
- **Whether more than one hero may shield the same card effect**, each spending a use.
- **Where the decision point sits** in the card-resolution sequence, and whether the hero decides
  knowing the full effect (he should — the effect is turned face-up before it resolves).

Record the outcome as **rules text** for §12 of the rewritten rules document, not as policy: this is
game content that is currently missing, not a choice this application gets to make. Then extend the
decision-point catalogue with the resulting `DP-SHIELD-CARD` yields and give the auto-policy a rule
for them (it currently has only `--shield-threshold`, which is expressed in round-loss terms).

## Answer

The ticket asked which of §12's card effects a shield can block. Answering it turned up something
larger: **a sixth error in the rules body**, ruled by the user, which changes what a dragon fight
*is*. Both are recorded here; the shield rulings sit on top of the corrected fight.

### 0. The shield is two items in one

The premise the ticket inherited — that the card block is a second *use* of one mechanism — is wrong.
The shield has **two distinct usages of the same item**, and they differ in almost every respect:

| | Battle round | Dragon card |
| --- | --- | --- |
| What it prevents | the round's willpower loss | the whole card effect |
| Who benefits | **the raising hero only** | **the whole group** |
| How many charges | one **per hero** — each hero shields himself | **one, total** |
| Whose decision | each hero's, independently | the group's: *which* hero spends a charge, if any |

[`15`](15-round-mechanics-adjudication.md) ruling 2 (scope: the raising hero only) is therefore about
the **battle-round** usage exclusively, and does not carry over. Everything below concerns the card
usage. **[R]** throughout — this is rules content §12 is missing, not policy.

### 1. Which effects are blockable — any inflicted loss, 7 of 15 slots **[R]**

Counting draw and lose as separate effects even where the text is identical, the five cards carry
**15 effect-slots**. Seven are blockable:

| Card | Win | Draw | Lose |
| --- | --- | --- | --- |
| 1 | **2 strength** ✓ | willpower gain | willpower gain |
| 2 | **4 WP one hero / 6 WP group** ✓ | **item / 2 strength** ✓ | **item / 2 strength** ✓ |
| 3 | brew refill | raise to 14 | raise to 10 |
| 4 | nothing | exchange (voluntary) | exchange (voluntary) |
| 5 | **3 WP one hero / 5 WP group** ✓ | **1 strength** ✓ | **2 strength** ✓ |

The rule is **any loss inflicted on the group**, willpower or strength — not willpower alone. Card 3
and card 1's draw/lose are *gains*, so there is nothing to block. **Card 4 is excluded not because it
is harmless but because it is an offer**: nobody inflicts it, so no shield is needed to decline it
(§14 declines it anyway). Card 2's draw/lose section is blockable under **either** branch, including
"lose one item" — the shield cancels the section, so the branch is never reached.

### 2. Blocking cancels the section outright **[R]**

One charge removes the effect for **everybody**. There is no allocation to shield, no per-hero
exemption, no re-targeting of a single-hero effect onto the next-eligible hero, and no partial block.
The section simply does not happen.

Rejected: allocate-then-shield-your-own-share, and exempt-then-reallocate. Both are correct for the
*battle-round* usage and wrong here, because the card usage protects the group rather than a hero.

### 3. One hero, one charge, per round **[R]**

Two heroes may **not** each spend a charge on the same effect, and one hero may not spend two. There
is exactly one card resolution per round, so "per effect" and "per round" coincide. This is
unconditional — see ruling 6, which removes the only situation where a second shield use could have
arisen in a dragon fight.

**This amends [`15`](15-round-mechanics-adjudication.md) ruling 3.** Its "one shield use does one job
— a hero who shielded the round's loss cannot also shield a card that round" was framed as a
restriction on the *hero*. The restriction is real but its reason is different: in a dragon fight
there is no round loss to shield in the first place.

### 4. Who may raise it **[R]**

**Any hero who took part in the round**, whether or not the effect touches him. Under group-cancel
semantics the raiser is not protecting himself, so requiring him to be a victim would produce the
perverse case where card 2's win section targets the one hero *without* a shield and the group is
barred from using the two shields it holds.

§12.1-Simulator's "still standing" qualifier is **struck** — see ruling 6, under which no hero can be
knocked out before the card resolves. A hero who **left** pre-round (`R1a`) did not take part and may
not raise it.

### 5. Where the decision sits — one merged yield, `DP-CARD` **[R]**

The user's design collapses the option choice, the shield and the target choice into **one
selection**, so `DP-CARD-OPTION` and `DP-SHIELD-CARD` cannot remain two yields. They are replaced by
a single **`DP-CARD`**, which fires **once per card resolution, always** — including for gains and for
effects with no choice at all, where it is the explicit proceed step. **The catalogue moves 19 → 18.**

Answer shape:

```
{ kind: 'shield', hero: HeroKind }
| { kind: 'effect', option?: 0 | 1, target?: HeroKind }
```

**Amended by [`13`](13-dragon.md):** every group-wide strength or willpower change turned out to be a
*free split*, which `target?: HeroKind` cannot express. `target` widens to
`allocation?: Array<{ hero: HeroKind; amount?: number; item?: ItemKind }>`, one shape serving
amount-splits, single targets, card 3's up-to-two brews and the item options. One yield, one confirm,
richer answer.

Card-resolution sequence, replacing §12.1's single line:

1. The round is settled: battle values compared, outcome determined. **No willpower is applied to
   either side** (ruling 6).
2. The top card is turned **face up**.
3. The section matching the round's outcome is selected.
4. **`DP-CARD` fires.** The group either raises one shield or takes the effect, choosing the option
   and the target where the section offers them.
5. The effect (if not shielded) is applied; knock-outs are determined.
6. The card is removed (hero win) or sent to the bottom (draw or loss).

Full knowledge at step 4 is the rules' own default: the card is face up before it resolves, so this is
not the hindsight §13 forbids.

### 6. Sixth error in `GAME_RULES.md` — a dragon fight costs no round willpower **[R]**

**Ruled by the user, overturning the document.** In a dragon fight, §1 step 4 does not apply to either
side. The round's outcome selects a card section instead:

- the heroes **win** → the card's win section resolves and the card is **removed** — *the removed card
  **is** the dragon's life*;
- **draw** or **lose** → that section resolves and the card goes to the bottom.

The **difference** between the battle values is therefore never used in a dragon fight; only its sign
is. Two passages of §12.1-Simulator are struck as part of this correction:

- *"so anything it hands out or takes comes **on top of the round's own willpower loss**"* — there is
  no round willpower loss;
- *"A hero the dragon has just taken to **0 willpower points** is out of the group"* — the dragon can
  never take a hero to 0, so this and the "only heroes still standing" clause are dead text.

Four consequences, all confirmed by the user:

1. **The dragon can never knock a hero out.** The only willpower costs in the stack are card 2's and
   card 5's **win** sections, so the sole knock-out risk in the fight arrives on rounds the heroes
   *win*. §12.3/§12.6-Simulator's existing "so nobody is knocked out by the card" policy makes even
   that near-unreachable — whether a card *may* knock a hero out is audit Q23, still
   [`13`](13-dragon.md)'s.
2. **`DP-SHIELD` (`R5b`) never fires in a dragon fight.** The shield has exactly one usage there, the
   card block. This is what makes ruling 3 unconditional rather than a special case.
3. **The engine branches on `health.unit`.** Under `'lives'` the round applies no willpower to either
   side; it removes a life on a hero win and resolves the card. New requirement on
   [`03`](03-engine-architecture.md), which currently applies the difference unconditionally.
4. **Statistics**: for a dragon fight, *expected strength loss* and *knock-out chance* are driven
   entirely by the cards. Nothing in [`06`](06-statistics-and-reporting.md) changes shape; the numbers
   simply come from elsewhere.

Verified while checking §12 and needing **no** correction: the dragon's strength table (easy
20 / 30 / 40, normal 30 / 44 / 58 for 2 / 3 / 4 players), its fixed **three large black dice**
regardless of state, and identical dice being added together (§1 step 3's general creature rule).

### 7. The card-resolution surface **[R for the shape, UI for the rendering]**

Ruled by the user, and general to *every* card effect rather than only the blockable ones. The card
row of the **round sheet** shows the effect at the top, then up to three rows:

1. **Shields** — one chip per hero holding a shield with a charge left. Present only for a blockable
   effect (the seven of ruling 1).
2. **Options** — one chip per branch of the section, for the four slots that offer a choice.
3. **Targets** — one chip per hero the effect could be applied to. Appears only once an option in
   row 2 is selected **and** that effect is single-hero. **Amended by [`13`](13-dragon.md):** for a
   group-wide effect of more than 1 point the row is **per-hero steppers** with a running
   allocated/total counter, since chips would mean tapping a hero six times on card 2's group branch.
   `blockable` also becomes explicit section data rather than being derived from ruling 1's "any
   inflicted loss", which survives as the principle the card table is filled in from.

**Exactly one element across rows 1 and 2 may be selected**: choosing a shield *is* declining to
choose an option. Where there is no choice to make — an effect with one branch, one legal target, or
none at all (card 4's win) — the row is still shown, **pre-selected and disabled**, so it reads as a
summary of what is about to happen.

**Selection and confirmation are two separate acts, always both.** Even a fully forced outcome
requires an explicit confirm before it is applied, so the table can follow what the card did. This is
a **play** surface; in `odds` and `autopilot` the auto-policy answers `DP-CARD` with no confirm step.

What goes *in* rows 2 and 3 — the option semantics and the target rules of each card — is
[`13`](13-dragon.md)'s, as is whether play offers §14's two declined options (audit Q24).

### 8. Auto-policy for `DP-CARD`'s shield branch **[P]**

**Two thresholds, either sufficient.** `auto` raises a shield when the effect would knock a hero out,
**or** when either test passes:

- **willpower** — the effect's **group total** ≥ `shieldThreshold` (default **5**, the existing
  setting, reused);
- **strength** — the effect's total strength cost ≥ `strengthThreshold` (**new**, default **1**, so
  any strength loss is worth a charge).

Testing the *total* rather than the largest single hero's loss is what makes card 2's two win options
come out differently — 6 willpower spread over the group is blocked, 4 willpower on one hero is not —
which is correct, because the shield buys off the group's whole bill. Resulting behaviour at the
defaults: card 1 win blocked, card 2 all three blocked (its win section only on the group option),
card 5 draw and lose blocked, card 5 win blocked on the group option only.

The name is deliberately **`strengthThreshold`**, not `cardStrengthThreshold`: the user wants it
available to other strength-cost decisions later. It joins `config.ts` beside `shieldThreshold` and
`brewThreshold`.

**Which hero's charge**: the **first in hero order** holding an unlocked shield with a charge left.
Consistent with [`04`](04-auto-policy.md)'s universal hero-order tie-break and its "no PRNG draws at
all" rule, and with its stated early-heroes-burn-consumables-first bias. **Item locks bind `auto`
only** — a locked shield is invisible to it, and if every shield is locked the effect is taken.
`itemsPolicy: never` is equivalent to every lock set, as always. Play ignores locks entirely.

### 9. Corollaries

- **A shielded effect does not change the card's fate.** The card is still removed on a hero win and
  still goes to the bottom on a draw or a loss, and the dragon still loses that life. The shield buys
  off the effect, never the outcome.
- **`DP-CARD` is the only place the card shield exists.** Fog-event blocking is out of scope (§14), so
  the group-cancel usage fires nowhere but a dragon fight.
- ~~**Cards off (`dragonCards: null`)** removes `DP-CARD` entirely…~~ **Struck by
  [`13`](13-dragon.md)**, user-ruled: a dragon fight without cards costs the heroes nothing at all, so
  it is neither allowed nor modelled. There is no toggle, `dragonCards: null` is gone, the proposed
  validation warning is unnecessary, and **`DP-CARD` fires on every round of every dragon fight,
  unconditionally**.
- **"The cards are the lives"** confirms [`07`](07-domain-model-and-config.md)'s schema rather than
  changing it: stack length and `health.current` are the same fact. **[`13`](13-dragon.md) went
  further** — with the cards-off case gone there is no exception left, so `health.current` is *derived*
  from the stack length and the disagreement warning is removed with the field it guarded.

### Routed out of this ticket

- [`02`](02-rewrite-game-rules.md): **error six** (ruling 6, with the two struck §12.1-Simulator
  passages), the §12 rules text for the card shield (rulings 1–5), and the amendment to §7's shield row.
- [`15`](15-round-mechanics-adjudication.md): ruling 3 amended — the constraint is one charge for the
  group, and its reason is ruling 6, not "one use one job".
- [`03`](03-engine-architecture.md): the `health.unit === 'lives'` branch in the round loop, and
  `DP-CARD` replacing two yields.
- [`01`](01-decision-point-catalogue.md): 19 → **18** decision points; `DP-CARD` supersedes
  `DP-CARD-OPTION` and `DP-SHIELD-CARD`; §12.1's two mislabelled "rules facts" are struck rather than
  promoted.
- [`13`](13-dragon.md): the contents of rows 2 and 3, audit Q23 (may a card knock a hero out) and Q24
  (does play offer §14's declined options).
- [`04`](04-auto-policy.md): `strengthThreshold`, and the shield branch of `DP-CARD`.
