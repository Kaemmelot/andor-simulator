# Legends of Andor — the battle rules a simulator has to model

Every game rule and every value a battle simulator needs, in one place.  The
sources are the official Reference Manual (combat, "fighting together", the time
track), the hero boards, the creature display and the legend cards of the game
itself.

This is an **internal design document**.  It is never shipped and never quoted in
an application; it exists so that an implementation can be checked against a
single statement of the rules.

## How to read this document

Each section is **rules text**: what the game says, or what has been adjudicated
where the game leaves a gap.  Rules text is authoritative — an implementation may
not vary it.

Each section is then followed by a **Modelling** subsection: what a simulator has
to add on top of the rules, because the game leaves the choice to the players at
the table.  Every bullet there is tagged:

* **Policy** — a genuine choice.  Any simulator must make one; the choice stated
  here is a *default*, and it must be stated explicitly to its users rather than
  hidden.  Where a program lets a human decide instead, the policy becomes an
  affordance offered to that human.
* **Consequence** — not a choice at all, but a fact that follows from the rules.
  It sits in this subsection only because it is about modelling.  It is not
  tunable.
* **Scope** — something a battle simulator deliberately does not model, with the
  reason.

Where a ruling below departs from the printed wording of the rules, it is marked
**[correction]** and is also listed in the appendix.

---

## 1. The battle round

A fight is fought in battle rounds.  In one round:

1. Every participating hero rolls all the dice his **current** willpower band
   grants him and takes his **highest single die**.
2. The **collective battle value** is the sum of the strength points of all
   participating heroes plus the die value of every one of them.
3. The creature rolls its dice — the number also depends on its **current**
   willpower — and takes its highest die, except that **identical dice are added
   together when that gives a higher value**.  Its strength points are added on
   top.
4. The lower battle value loses the difference between the two values in
   willpower points.
   * If the creature loses, it loses that many willpower points.
   * If the heroes lose, **every participating hero** loses the full difference —
     it is not shared out.
   * A **draw** does nothing at all.

**Step 4 does not apply in a dragon fight [correction].**  Against a creature
whose health is counted in **lives** rather than willpower, no willpower is
applied to either side: the round's outcome selects a dragon-card section instead
(§12).  The difference between the battle values is therefore never used there —
only its **sign** is.

Rulebook examples: a warrior rolling 4/3/3 with 5 strength points reaches 9; with
a helm the two threes are added and he reaches 11.  A troll rolling 3/3/5 with 14
strength points reaches 20 (the two threes beat the five).

### 1.1 The sequence within a round

The rules make several decisions "immediate" (§13), which fixes the order in
which a round has to be resolved:

1. Before anything is rolled, each hero decides whether to **leave** the fight
   (§2).  A hero who leaves takes no further part in this round.
2. Every hero still participating pays his **hour** (§3), including an overtime
   hour where one is due.  A hero who cannot pay withdraws.
3. Each participating hero, in the group's hero order, resolves his own roll:
   * he chooses whether to roll the **rune stones'** large black die instead of
     his own dice (§7) — before he rolls, without seeing anything;
   * his dice land (the **archer** rolls his one at a time and decides after each
     whether to stop, §6.3);
   * the **wizard** may flip one die of that hero's kept dice (§6.4);
   * the hero uses the **helm** *or* a **witch's brew** (§7);
   * the hero may eat a **medicinal herb**, which adds to his strength (§7).
4. The **collective battle value** is totalled (§1 step 2), including any ally
   bonus (§8).
5. The creature rolls and its battle value is totalled (§1 step 3).
6. The two values are compared and the difference is known.  Now — and only now —
   each hero who would take a loss may raise his own **shield** (§7).
7. The loss is applied to the heroes who did not shield, or to the creature.
8. **Knock-outs** are determined (§4).
9. In a dragon fight only: the top **dragon card** is turned and its section for
   this round's outcome is resolved (§12.1), after which knock-outs are
   determined again.

The shield in step 6 is the one decision in a battle round made in hindsight; see
§13.

### Modelling

* **Consequence** — the order in which the heroes roll is part of the group's
  configuration and it matters: the wizard may not flip a die that has not been
  rolled yet (§6.4), so a hero's position decides which flips are available to
  him.
* **Consequence** — a solo fight is the one-hero case of a collective battle.  It
  needs no separate treatment.
* **Policy** — a fight that never resolves has to be cut off.  A **round limit of
  20** is enough: with 7 hours and 3 overtime hours (§3) a legitimate battle
  cannot exceed roughly ten rounds, so the limit is only ever reached by a
  configuration in which neither side can hurt the other.  Reaching it is its own
  reported outcome, **aborted** (§2), never silently a loss.

## 2. Fighting together

Several heroes on the same space may fight one creature together.  They pool
their strength points and each of them adds his own die value, as described
above.  Every participating hero pays one hour for the round, and every
participating hero takes the full willpower loss of a lost round.

Heroes may leave the fight; the others fight on.  A hero who has left — for any
reason — **may not rejoin the same fight**; the following rounds are simply
fought with one hero fewer.

The fight ends when

* the creature is dead — the heroes win, or
* every hero has been knocked out — the heroes are defeated, or
* no hero is left in the battle for any other reason (out of hours, or an own
  decision to stop) — the heroes withdraw.

### Modelling

* **Consequence** — the endings are reported separately (*creature defeated*,
  *heroes defeated*, *withdrawal*), plus **aborted** from §1's round limit.  Only
  *creature defeated* is a success, and *heroes defeated* and *withdrawal* must
  never be added together into a single "loss": they cost the group entirely
  different things.
* **Policy** — a hero leaves **before a round only**, at step 1 of §1.1.  The
  rules say only that "heroes may leave the fight".  Allowing a hero to leave
  after seeing his own roll, or after the creature's, would be strictly stronger
  and is the hindsight §13 forbids everywhere else.
* **Policy** — an automatic decision to leave is expressed as a **retreat
  threshold** per hero: he leaves before any round that would start at or below N
  willpower points.  A threshold of 0 means he fights on until he is knocked out.
  The comparison must look *through* the overtime cost the round is about to
  charge him (§3); a threshold that ignores a cost it already knows about is not
  the threshold the user set.

## 3. Time

A day has **7 hours**, and each battle round costs every participating hero one
hour.  After that a hero may work **up to 3 overtime hours**, each of which costs
him **2 willpower points**.  Overtime may never take a hero down to 0 willpower
points — he has to stop before that.

The hour, and the overtime hour with its willpower cost, are paid at the **start
of the round**, before any dice are rolled.  This is a rule, not a modelling
choice.  Two consequences follow:

* An hour already paid is **not refunded** when the hero is knocked out later in
  that round.
* A hero who **left before the round** (§1.1 step 1) pays nothing: §2 charges the
  hour to *participating* heroes, and he stopped participating first.  Who is
  participating is therefore decided at the start of the round and does not
  change again until the round is over.

A hero who would be taken to 0 or below by the overtime cost does not enter the
round; he **withdraws**.  This is a leave, not a knock-out: he loses no strength
point and is not restored to 3 willpower.

### Modelling

* **Policy** — overtime is taken whenever it is legal.  A simulator has no reason
  to decline it; the retreat threshold (§2) is the knob for stopping earlier.
  Where a human decides, the overtime hour is offered as a real per-round choice:
  take it, or withdraw.
* **Scope** — nothing else on the time track is modelled.  The fight is looked at
  in isolation.

## 4. Knock-out

A hero who is taken to **0 willpower points** is knocked out.  He leaves the
fight, loses **1 strength point** and starts again with **3 willpower points**.
He may not rejoin the same fight.

Reaching 0 willpower is **always** a knock-out, whatever caused it — the round's
loss, or a dragon card (§12).  Heroes cannot die: the strength track floors at 1
(§5), so a hero already at 1 strength point loses nothing.

### Modelling

* **Consequence** — a knock-out is not a value on the willpower scale.  The 3
  willpower points a knocked-out hero is given afterwards say nothing about how
  the fight went, so a hero's **knock-out chance** and his **willpower left** are
  two separate numbers, and the second is averaged only over the fights in which
  he was *not* knocked out — never counted as a 0.
* **Consequence** — the strength point is a permanent cost that outlives the
  fight, so the **expected strength loss** per hero is worth reporting beside the
  two.

## 5. Board limits

| Track | Range |
| --- | --- |
| Hero willpower | 1 – 20 |
| Hero strength | 1 – 14 |
| Creature strength fields | 0, 2, 6, 10, 14, 20, 30, 40, 44, 58 |

Heroes start the game with **1 strength point** and **7 willpower points**.  The
willpower bands of the hero board and of the creature display are **1–6**, **7–13**
and **14–20**.

The **1–14 strength track caps a hero's permanent strength only** — what his
board can carry between fights.  Bonuses that apply within a round are *not*
capped by it and do not sit on the track at all: the ally's 4 points (§8) are
added to the group's battle value, and a medicinal herb's +3 or +4 (§7) is added
to the hero's strength for that round.  A hero at 13 strength travelling with an
ally and eating a +4 herb contributes 13 + 4 + 4 = 21 to the round.

The willpower cap of 20 does apply to gains: willpower given to a hero above 20
is lost.

### Modelling

* **Consequence** — a hero's die-count row (§6) is read from his **willpower**,
  so a willpower bonus can move it while a strength bonus never can.
* **Policy** — a value outside these tracks, and a creature strength that has no
  field on the display, are **warnings, not refusals**.  Custom creatures and
  legend variants this document does not model are real, and a simulator that
  refuses them is refusing questions its user legitimately has.

## 6. Heroes

Every hero gains a die at **7** and again at **14** willpower points; the wizard
always rolls exactly one.

| Hero | 1–6 WP | 7–13 WP | 14–20 WP | Ability |
| --- | --- | --- | --- | --- |
| Warrior | 2 | 3 | 4 | — |
| Archer | 3 | 4 | 5 | rolls one die at a time (6.3) |
| Dwarf | 1 | 2 | 3 | — |
| Wizard | 1 | 1 | 1 | turns one die per round (6.4) |

Each of the four base heroes takes part in a group **at most once**.

### 6.3 The archer

The archer rolls his dice **one at a time** and may stop whenever he likes;
**only the last die he rolled counts**, so a good die he rolls past is gone.  He
has to keep the last die of his row whatever it shows.

An archer who rolls the rune stones' large black die (§7) rolls exactly one die
and keeps it: he has no stopping decision that round.

#### Modelling

* **Policy [correction]** — the stopping rule is **exact optimal stopping**, by
  backward induction over the dice still to come:

  | dice still to roll, current one included | expected value under optimal play | keep the current die at |
  | --- | --- | --- |
  | 1 (forced) | 3.500 | anything |
  | 2 | 4.250 | ≥ 4 |
  | 3 | 4.667 | ≥ 5 |
  | 4 | 4.944 | ≥ 5 |
  | 5 | 5.130 | ≥ 5 |

  On a five-die row the archer therefore rolls past everything below 5 until one
  die is left, then keeps a 4.  The simpler rule "stop as soon as a die reaches
  the expected value of the die being rolled" ignores how many dice remain, which
  is where the archer's whole value lives; the two differ where a 4 lands with
  three or four dice still to come.
* **Policy** — the archer decides **without regard to the wizard**.  A 1 is worth
  a great deal to an unused flip, but the stop decision precedes the flip (§6.4)
  and betting the die on a flip nobody has promised couples two policies for a
  gain that is not there.

### 6.4 The wizard

The wizard may turn **one die per battle round** onto its **opposite face** — his
own die or that of a hero fighting with him.  He has to decide **immediately**
after that die has been rolled, without seeing the dice still to come.

Opposite faces: 1–6, 2–5 and 3–4 on a d6; 6–10, 6–10 and 8–12 on the large black
die.

Two clarifications the rules leave open:

* Within one hero's roll, the **archer's stop decision comes first**; the wizard
  is offered a flip only on a die the hero has **kept**.
* The wizard may flip **any one** of that hero's kept dice, not only the die that
  currently counts.  This matters with a helm: 4/3/3 has a helm value of 6, and
  flipping the 4 to a 3 makes it 9.

There is never more than one wizard in a group [correction], since each base hero
takes part at most once.

#### Modelling

* **Policy** — a flip is only considered when it gains something.
* **Policy** — the gain is measured on the **hero's final die value**, not on the
  die: flipping a warrior's 1 to a 6 gains nothing if another of his dice already
  shows a 6.  The gain is the difference in that hero's expected final value with
  and without the flip, taken over his dice still to roll, with helm sums and
  archer stopping included.
* **Policy** — because he cannot wait, the wizard flips when the current gain is
  at least as large as **the best gain still available this round**: the rest of
  *this* hero's dice first, then each later hero's whole roll.  That expectation
  is computed exactly by enumerating dice combinations, never against the dice
  actually rolled later.

## 7. Items

| Item | Effect | Uses |
| --- | --- | --- |
| Helm | the hero may add identical dice like a creature | permanent |
| Witch's brew | doubles his highest single die value | 2 half portions |
| Medicinal herb | +3 or +4 on his **strength** for the round | one token, once |
| Shield | see 7.1 | 2 |
| Rune stones | three of them: roll one large black die instead of his own dice | permanent |

* The **helm** is not available to the archer or to the wizard, and it cannot be
  combined with a witch's brew: a hero who drinks falls back on his highest
  single die.  With 4/3/3 and a helm, drinking therefore gives 2 × 4 = 8, against
  a helm value of 6 — so for a helm carrier the brew is a genuine per-round
  choice.  Declining *both* is never right: the helm sum is by construction at
  least the highest single die, and a higher battle value never hurts.
* There are exactly **three medicinal herb tokens** in the game [correction] —
  one granting **+3** and two granting **+4** — and each is usable **once**.  A
  token is held by at most one hero, so a group can never field more than three.
  The bonus is added to the hero's **strength**, not to his die value: it is
  therefore never doubled by a brew, never touched by the helm or by the wizard's
  flip, and it stacks freely on whatever die value the hero ended up with.
* **Brew** and **herb** may each be used at most once per hero per round.  The
  herb is added *after* the brew has doubled the die, so the bonus is never
  doubled.
* Three different **rune stones** let a hero roll one large black die instead of
  his own dice.  The choice is made **fresh in every round** [correction], before
  he rolls and knowing nothing about that round.  A carrier who takes the black
  die rolls one die, so he can form no identical-dice sum and, if he is the
  archer, has no stopping decision.
* Items may **not change hands during a fight**.  Between fights they may, which
  is why **carrying an item that is inert for its bearer is legal** — an archer
  may hold a helm.  Somebody has to carry it.
* Brew, herb and shield uses are per **battle**.  Nothing replenishes them except
  dragon card 3 refilling brews (§12.4).
* **Brew and herb** have to be used **immediately after the hero's own roll**,
  before the creature rolls.  The **shield** does not — see 7.1.

### 7.1 The shield

The shield is **two usages of one item**, and they differ in almost every
respect:

| | In a battle round | Against a dragon card |
| --- | --- | --- |
| What it prevents | the round's willpower loss | the card's whole effect |
| Who benefits | **the raising hero only** | **the whole group** |
| How many charges | one **per hero** — each hero shields himself | **one, total** |
| Whose decision | each hero's, independently | the group's: which hero spends a charge, if any |

**In a battle round** the shield is raised **after the round** [correction], once
the difference is known and the loss can be seen — step 6 of §1.1, before
knock-outs are determined, so it can save a hero.  It prevents the *whole* loss
rather than part of it, and only for the hero who raised it; two heroes may each
spend a charge in the same round.

**Against a dragon card** the shield cancels the effect for everybody; the rules
for that usage are in §12.1, because they are rules about the card.

The two usages can never compete for the same charge: a dragon fight applies no
round willpower loss at all (§1), so the battle-round usage never arises there.

### Modelling

* **Policy** — an **items policy** decides when brew and herb are spent.  Three
  settings are useful:
  * *auto* — spend only what closes the gap between the heroes' **projected**
    battle value (strength and ally bonus, plus die values already rolled, plus
    the exact expected value of the rolls still to come) and the creature's
    expected battle value.  The target is **≥, not >**: an equal battle value is
    a draw and costs nobody anything.  Spending into a gap that cannot be closed
    burns consumables on a round already lost, so it is refused — **except** when
    the projected shortfall would knock a participating hero out.
  * *always* — spend at the first legal opportunity **where the item gains
    anything at all**; the thresholds below are ignored, but an item is never
    spent for zero gain.
  * *never* — spend nothing.
* **Policy** — a **brew threshold**, default 3: drink only when doubling gains at
  least that much over the alternative (the helm sum for a helm carrier, the
  plain highest single die otherwise).  A brew spent for +1 is a brew wasted.
* **Policy** — the herb needs **no threshold**: its bonus is fixed and lands on
  strength, so "is it worth it" is meaningless and the gap test above decides
  whether to spend at all.  What is left is *which token*: spend the **smallest
  token that closes the gap**, so a 3-point shortfall eats the +3 and keeps a +4.
  The two +4s are interchangeable.
* **Policy** — the shield is raised when the hit would knock the hero out, or
  when it costs at least a **shield threshold**, default 5 willpower points.
  Evaluated per hero, in hero order.  Deliberately *not* added: hoarding the
  second charge, or reasoning about the creature being nearly dead — that
  cleverness makes the decision unexplainable afterwards.
* **Policy** — items may be **locked** per hero and per item kind, forbidding an
  automatic policy to spend that hero's brew, herbs or shield.  A lock beats the
  items policy, including *always*: a lock names a specific item of a specific
  hero, and a global setting overriding a specific one is backwards.  *Never* is
  equivalent to every lock being set.  The one place a lock is only a preference
  is §12.3's forced item branch.
* **Consequence [correction]** — the **rune-stone choice is degenerate for every
  row a hero can actually field**.  The exact expected values are:

  | row | plain (highest single) | with helm (best identical sum) |
  | --- | --- | --- |
  | 1 die (wizard) | 3.500 | 3.500 |
  | 2 dice | 4.472 | 5.056 |
  | 3 dice | 4.958 | 6.306 |
  | 4 dice | 5.245 | 7.528 |
  | 5 dice | 5.431 | 8.754 |
  | archer 3 / 4 / 5 dice under optimal stopping | 4.667 / 4.944 / 5.130 | — (§7: never a helm) |

  against the large black die's **8.667**.  Only the five-dice helm row beats it,
  and that is the archer's row, from which §7 bars the helm.  So the carrier
  always takes the black die.  An implementation should still make the
  *comparison* rather than hard-coding the answer, so that the assumption becomes
  visible if a row ever changes.  (The one case where the black die is worse:
  needing 13 or more from a single hero, where a helmed warrior has a 3.3 %
  chance and the black die none.)
* **Consequence** — there is no **probe run**.  Playing both rune-stone variants
  over a few thousand fights and keeping the winner is not merely made impossible
  by the per-round cadence; it answers a question that arithmetic answers exactly.
* **Policy, with a named bias** — items are decided inside each hero's own roll
  window, and §13 forbids waiting, so the first hero tests the gap knowing only
  *expectations* for the heroes after him.  If he closes it with his brew, a
  later hero's cheaper herb is never consulted.  A group-optimal allocation would
  need hindsight the rules refuse.  The consequence must be said out loud rather
  than buried: **heroes early in the hero order burn the group's consumables
  first**, and the user controls that order.
* **Policy** — ties break **by hero order**, never at random.  Ties here are rare
  and cosmetic (two interchangeable +4 tokens, two heroes equally able to close a
  gap), and every random draw is a position in the random stream that has to line
  up again when a battle is restored mid-fight.
* **Consequence** — items never change hands during a fight, so there is no
  transfer decision at all: item assignment is configuration.
* **Scope** — the shield's second use against fog events is not modelled; it does
  not change a battle value.

## 8. Allies

**Prince Thorald** and the **shield dwarves** each add **4 strength points to the
group's collective battle value** [correction] — not to the strength track of the
hero they travel with.  At most one of each takes part in a battle, and neither
is ever lost, whatever the fight does.

### Modelling

* **Consequence** — because the bonus is the group's, it is never capped by a
  hero's 1–14 strength track (§5), and "the strongest hero" (§12) is decided on
  strength tracks alone, with allies playing no part.

## 9. Creatures

A creature's dice depend on its current willpower band.  No creature with black
dice ever reaches the top row, so that field does not exist on the display.

| Die | 1–6 WP | 7–13 WP | 14–20 WP |
| --- | --- | --- | --- |
| Red die (d6) | 2 | 3 | 3 |
| Large black die | 1 | 2 | — |

| Creature | Strength | Willpower | Dice | Reward |
| --- | --- | --- | --- | --- |
| Gor | 2 | 4 | 2 red | 2 |
| Skral | 6 | 6 | 2 red | 4 |
| Wardrak | 10 | 7 | 2 black (1 below 7 WP) | 6 |
| Troll | 14 | 12 | 3 red (2 below 7 WP) | 6 |
| Tower skral (Legend 2) | legend card | 6 | 2 red | 4 |
| Dragon (Legend 5) | legend card | 5 lives | always 3 black | — |

Creatures always add identical dice when that gives a higher value.

### Modelling

* **Consequence** — every creature is the same kind of thing: a strength value, a
  table of how many dice of which type it rolls per willpower band, and a health
  pool.  The dragon's "always 3 black dice" is a table whose three bands happen to
  be identical, not an exception; its **lives** are the only genuine difference
  (§12).
* **Policy** — a willpower value with no field on the display for that die, or a
  strength with no field at all, is a **warning**, not a refusal (§5).
* **Scope** — the reward is not modelled: gold and the reward split do not change
  a battle value.
* **Scope** — the recovery of a creature after an undecided battle is not
  modelled; each simulated fight starts from its own fresh configuration.

## 10. The dice

| Die | Faces | Opposite faces | Mean |
| --- | --- | --- | --- |
| d6 (hero dice, red creature dice) | 1, 2, 3, 4, 5, 6 | 1–6, 2–5, 3–4 | 3.5 |
| Large black die | 6, 6, 8, 10, 10, 12 | 6–10, 6–10, 8–12 | 8.67 |

The large black die is **not** a 1–6 die: a 6 and a 10 each come up twice as
often as an 8 or a 12, which matters for the rule that identical dice are added
together.  Two black dice therefore average 12.22, and a wardrak (10 strength, 2
black dice) averages 22.22.  A helm with three d6 averages 6.31.

### Modelling

* **Consequence** — every expected value in this document is computed **exactly**,
  by enumerating the possibilities, never sampled.  They are facts about the
  dice, and a simulator can assert them in its tests.

## 11. Legend 2 — the skral on the tower

The tower skral has 6 willpower points and 2 red dice; its strength comes from
the legend card:

| | 2 players | 3 players | 4 players |
| --- | --- | --- | --- |
| Easy (green card) | 10 | 20 | 30 |
| Normal (brown card) | 20 | 30 | 40 |

### Modelling

* **Consequence** — the number of players and the difficulty select a strength
  value **when the fight is set up**.  They are inputs to the configuration, not
  facts a battle reads while it runs: nothing during a round needs to know how
  many people are playing.
* **Policy** — the player count defaults to the number of heroes in the group,
  clamped to 2–4, and is separately overridable; a strength entered by hand wins
  over the legend card.

## 12. Legend 5 — the dragon

The dragon **always** rolls 3 large black dice, whatever has happened to it, and
its strength comes from the legend card:

| | 2 players | 3 players | 4 players |
| --- | --- | --- | --- |
| Easy (green card) | 20 | 30 | 40 |
| Normal (brown card) | 30 | 44 | 58 |

Instead of willpower points the dragon has **five lives**, represented by **five
cards**.  It loses exactly **one life per lost round**, however large the
difference between the battle values, so the heroes need at least five won
rounds.

**A dragon fight applies no round willpower loss to either side** [correction].
§1 step 4 does not run: the round's outcome selects a section of the turned card
instead, and the removed card *is* the life the dragon loses.  The difference
between the battle values is used only for its sign.  Three things follow, and
they are counter-intuitive enough to be worth stating plainly:

* the dragon itself can **never** knock a hero out;
* every knock-out in a dragon fight therefore comes from a **card**, and cards
  arrive with damage on the rounds the heroes **win**;
* a hero can carry a shield through the whole fight without ever meeting the
  round-loss usage of it (§7.1).

### 12.1 The dragon cards

The five cards are **shuffled face down** at the start of the fight, so their
order is different in every fight.  Each battle round the **top card** is turned
over and the section that matches the outcome of that round is carried out:

* the heroes **win** the round → the card's **win** section is carried out and
  the card is **removed** from the stack; that is the life the dragon loses;
* the round is a **draw** → the **draw** section is carried out and the card goes
  to the **bottom** of the stack;
* the heroes **lose** the round → the **lose** section is carried out and the
  card goes to the **bottom** of the stack.

The stack therefore shrinks only when the heroes win, and the dragon is dead when
the last card has been removed.

The cards carry no number, no name and no other reference; the numbering below is
only a handle so that this document and an implementation talk about the same
card.  It is an internal handle and has nothing to show a player: a card is
identified by all of its effects together.

**The card is turned after the round has been settled**, and it applies to the
heroes who took part in that round.  Since the dragon can knock nobody out, every
participating hero is still standing when the card resolves.  A hero who left
before the round (§1.1 step 1) took no part and is neither affected nor entitled
to anything.

#### Resolving a card

1. The round is settled: battle values compared, outcome determined.  **No
   willpower is applied to either side.**
2. The top card is turned **face up**.
3. The section matching the round's outcome is selected.
4. The group decides: either **one hero raises a shield**, or the effect is
   taken, with the group choosing the option and the allocation where the section
   offers them.
5. The effect, if it was not shielded, is applied; knock-outs are determined.
6. The card is removed (hero win) or sent to the bottom (draw or loss).

Step 4 is made with the card face up and the section known.  That is not the
hindsight §13 forbids: the card is turned before it resolves, which is the rules'
own sequence.

#### Blocking a card with a shield

* A shield can block **any loss a card inflicts**, willpower **or** strength.
  Across the five cards that is **7 of the 15 sections**: card 1's win, all three
  of card 2, and all three of card 5.  Willpower *gains*, the raise-to-14/10
  effects and the brew refill are not losses; card 4 is an **offer** rather than
  something inflicted, so there is nothing to block.
* Blocking **cancels the section outright**, for everybody.  There is no partial
  block, no per-hero exemption, and a shielded single-hero effect does **not**
  re-target onto another hero.
* **One hero, one charge, per card.**  Two heroes may not both spend a charge on
  the same card, and one hero may not spend two.  There is exactly one card per
  round, so "per card" and "per round" coincide.
* **Any hero who took part in the round may raise it**, whether or not the effect
  touches him.  Under group-cancel semantics the raiser is not protecting
  himself, so requiring him to be a victim would produce the perverse case where
  a card targets the one hero *without* a shield and the group may not use the two
  shields it holds.
* A shielded effect does **not** change the card's fate: it is still removed on a
  hero win and still goes to the bottom on a draw or a loss, and the dragon still
  loses that life.  The shield buys off the effect, never the outcome.

#### How a card's effect is applied

The rules name the **group**, not a hero, wherever a card takes or gives strength
or willpower.  The rule is therefore:

* **Any group-wide change is split freely** across the participating heroes — any
  distribution the group likes.  Naming a particular hero ("the strongest", "the
  one with the least willpower") is a *policy*, not a rule.
* The effect is applied **as far as the group can absorb it**, and whatever cannot
  be absorbed is **discarded**.  A group entirely at 1 strength pays no strength
  at all.
* Strength floors at **1** and reaching 1 is not a knock-out.  Willpower floors at
  **0** and reaching 0 **is** a knock-out (§4), on a round the heroes won.
* Where a section offers **two branches**, a branch is available only if it can be
  carried out **in full**.  If exactly one branch is available, that branch is
  **forced**; the discard rule applies only where a section offers one branch, or
  where neither branch is available.  Reading "we can pay 1 of the 2 strength" as
  keeping the strength branch alive would let a group buy off an item for one
  point, which is not what "or" means.  This bites on exactly one section: card
  2's draw/lose, item *or* 2 strength.
* A willpower gain is capped at 20 per hero (§5); anything above that is lost.

### Modelling

* **Scope** — the cards can **never be switched off**.  A dragon fight without
  them costs the heroes nothing at all — no round willpower loss and no card
  effects — so it is not a fight, and modelling it would only invite a
  meaningless number.
* **Consequence** — the stack always holds **five distinct cards** at the start of
  a fight and its length *is* the dragon's remaining lives.  There is no second
  place to store them, and a "dragon with three lives" is a stack of three
  distinct cards, never three copies of one.
* **Policy** — a table that has watched the fight knows which cards are gone and,
  after one pass, their exact order; since which cards remain swings the odds
  hard, a simulator should let the user state the remaining stack.  A stated stack
  must survive being re-seeded for a new simulated fight, while an unstated one
  must be reshuffled for each fight — otherwise ten thousand fights all share one
  shuffle.
* **Policy** — ties in the card policies below break **by hero order**, not at
  random (§7).  The dice and the initial shuffle are then the only draws in a
  dragon fight.
* **Policy** — an automatic shield decision: block when the effect would knock a
  hero out, or when the effect's **group-total** willpower cost reaches the shield
  threshold (§7, default 5), or when it costs **any** strength at all (a separate
  **strength threshold**, default 1).  Testing the group total rather than the
  largest single loss is what separates card 2's two win options: 6 willpower
  spread over the group is worth a charge, 4 on one hero is not.  The charge is
  spent by the first hero in hero order holding an unlocked shield.

### 12.2 Card 1

* **Win:** the hero group loses **2 strength points** in total.
* **Draw:** the hero group gains willpower points — **4** with 2 players, **3**
  with 3 players, **2** with 4 players.
* **Lose:** the same as the draw.

Both are free group allocations (§12.1).  The gain is a value fixed when the
fight is set up, exactly like the dragon's strength (§11): a battle never reads a
player count while it runs.

#### Modelling

* **Policy** — the 2 strength points are taken **one at a time from the strongest
  hero**, so a single strongest hero pays both and two equally strong heroes pay
  one each, stopping at 1.  "Strongest" is decided on strength tracks alone;
  allies are a group bonus (§8) and count for nothing here.
* **Policy** — the willpower goes to the hero with the **least willpower**, but
  **never the wizard** — he is the last hero the group wants to lose.  If the
  group is only wizards, a wizard gets it.  This is policy, so a human may
  perfectly well give the points to the wizard.

### 12.3 Card 2

* **Win:** one hero loses **4 willpower points**, *or* the hero group loses **6
  willpower points** in total.
* **Draw:** the hero group loses **one item** *or* **2 strength points** in total.
* **Lose:** the same as the draw.

The draw and lose sections are where §12.1's forced-branch rule bites: a group
that cannot pay 2 strength in full **must** give up an item.

#### Modelling

* **Policy** — of the two win options, prefer the one that **avoids a knock-out**
  and then touches the fewest heroes: give the 4 points to the lowest-willpower
  hero who can still afford them; if nobody can, take the group option and spread
  from the **highest** willpower downwards, which absorbs the most before anyone
  reaches 0; if a knock-out is unavoidable either way, take whichever knocks out
  fewer heroes, preferring the single-hero option on a tie.
* **Policy** — of the two draw options, prefer the **strength**: which item a
  group would give up depends on the whole legend, not on this fight.  A human
  deciding may well prefer the item, and should be offered it.
* **Policy, when the item branch is forced** — give up an **unlocked** item before
  a locked one; among unlocked, an **inert** item first (§7), then the depletable
  with the fewest uses left, then by kind `herb → brew → helm → rune stones →
  shield`, hero order breaking ties.  The shield is last because in a dragon fight
  it is the most valuable item on the board: it is the only thing that can cancel
  a card.  This is the single place where an item lock is a **preference** rather
  than a veto — the alternative is a card that cannot resolve.
* **Consequence** — an item can therefore leave the group permanently mid-fight,
  which is a cost that outlives the battle.  The **chance of losing at least one
  item** is worth reporting for dragon fights, since card 2 is the only thing in
  the game that can take one.

### 12.4 Card 3

* **Win:** up to **2 half-filled witch's brews** are refilled.
* **Draw:** a hero with less than **14 willpower points** is raised to 14.
* **Lose:** the same, but only to **10 willpower points**.

"Half filled" is exactly one portion left; a full and an empty brew are both left
alone.  Neither gain may be declined — "up to 2" is a cap, not a permission — and
where fewer than two brews qualify, or no hero is below the raise value, the card
simply does less.  Nobody is ever pushed *down* to the card's value.  An item
lock (§7) does not prevent a refill: a lock forbids spending, and refilling is
its opposite.

#### Modelling

* **Policy** — the hero raised is the one with the **least willpower** among those
  actually below the value, and **never the wizard** (as on card 1).  Refills go
  in hero order where more than two brews qualify.

### 12.5 Card 4

* **Win:** nothing.
* **Draw:** a hero may exchange an arbitrary item for **2 strength points**.
* **Lose:** the same as the draw.

The exchange is an **offer**, so there is nothing for a shield to block.  The
strength goes to the same hero who gave the item up ("a hero may exchange") and is
permanent, capped at 14 — so a hero already at 14 may still make the trade and
gains nothing by it.  The card is part of the stack whatever happens: turning it
over costs the round, and winning against it still removes a life.

#### Modelling

* **Policy** — an automatic policy **declines** the exchange: giving up an item
  for good is a decision about the rest of the legend, not about this fight.  A
  human at the table has exactly the information the policy lacks and should be
  offered it.

### 12.6 Card 5

* **Win:** one hero loses **3 willpower points**, *or* the hero group loses **5
  willpower points** in total.
* **Draw:** one hero loses **1 strength point**.
* **Lose:** one hero loses **2 strength points**.

The printed "split over several heroes if that is needed to keep anyone from
reaching 0" is **dead text** under §5's floor of 1: strength cannot reach 0.  It
must not be re-read as "reaching 1" either, which would wrongly forbid taking a
hero *to* 1.

#### Modelling

* **Policy** — the win section is decided exactly as card 2's (avoid the
  knock-out, then touch fewer heroes).
* **Policy** — the strength points are taken one at a time from the strongest
  hero, as on card 1, which splits the loss between equally strong heroes by
  itself and stops at 1.

## 13. Decisions have to be made at once

Every in-fight decision has to be made the moment the dice hit the table: the
wizard flips immediately after a die is kept, without seeing the rolls still to
come, and brew and herb are used immediately after the hero's own roll, before the
creature rolls.  The rune-stone choice is made before the hero rolls at all, and
made fresh every round.

**The one decision made in hindsight is the shield** [correction], which is raised
after the round's loss is known (§7.1).  A dragon card's decision is not hindsight:
the card is face up before it resolves (§12.1).

### Modelling

* **Consequence** — an automatic policy therefore compares every roll against the
  **exact expected values** of what is still to come, never against the creature's
  actual roll or dice that have not been rolled.
* **Policy** — where a human decides instead, the same projection is the honest
  thing to show him: the arithmetic the policy would use, not a second calculation
  of it.

## 14. Not modelled

Out of scope because it does not change a battle value:

* the second use of the shield against fog events;
* bow and falcon (reach, not power), wineskin and telescope;
* gold and the reward split;
* the narrator and everything on the time track outside the fight;
* the recovery of a creature after an undecided battle — every simulated fight
  starts fresh anyway;
* the heroes of the expansions.

The two dragon-card options that trade items away — card 2's "give up an item"
and card 4's exchange — are **no longer excluded**.  An automatic policy declines
them (§12.3, §12.5), because judging them needs legend-wide information it does
not have; a human deciding has that information, so they are offered to him, and
card 2's item branch can in any case be forced (§12.1).

---

## Appendix: corrections to the printed reading

Eight places where this document departs from the wording it previously carried,
each ruled deliberately and each marked **[correction]** where it appears.

| # | Section | What was wrong | What it says now |
| --- | --- | --- | --- |
| 1 | §7 / §7.1 | the shield was grouped with brew and herb under "immediately after the hero's own roll, before the creature rolls" | brew and herb keep that timing; the shield is **reactive**, raised once the loss is known, and has a second usage against dragon cards |
| 2 | §7 | "Medicinal herb \| +3 on his value \| 2" — wrong on the value, the count and the target | **three tokens**, one +3 and two +4, each usable **once**, added to **strength** |
| 3 | §13 | "the only decision made with hindsight is the rune stone choice" | wrong on both halves: the rune stone is chosen **per round, blind**, and the **shield** is the one hindsight decision.  The rune-stone probe run goes with it |
| 4 | §6.4 | "several wizards in one group each get one flip per round" | unreachable — each base hero takes part at most once, so there is never more than one wizard |
| 5 | §5 / §8 | the ally's 4 strength points "come on top of the hero's 14" | the ally is a **group** bonus, added to the collective battle value, never to a hero's track |
| 6 | §6.3 | "stop as soon as a die reaches the expected value of the die being rolled" | exact **optimal stopping**: 3.50 / 4.25 / 4.67 / 4.94 / 5.13 |
| 7 | §7 | the rune-stone probe run, "play both variants over 2 000 probe fights" | the comparison is exact and one-sided: **no fieldable row reaches 8.667**, so the carrier always takes the black die |
| 8 | §1 / §12 | a dragon fight was treated as an ordinary round with cards on top | **§1 step 4 does not apply** in a dragon fight to either side; the outcome selects a card section, the removed card *is* the life, and the difference is used only for its sign |

Passages struck as **dead text** rather than corrected: the card-timing claim that
a card's effect comes "on top of the round's own willpower loss"; "a hero the
dragon has just taken to 0 willpower points is out of the group", with its "only
heroes still standing" clause; the cards-off switch; cutting or padding the stack
for a life count other than five; the four "ties are broken at random" clauses;
"'strongest' counts Prince Thorald and the shield dwarves"; and card 5's "split
over several heroes if that is needed to keep anyone from reaching 0".

## Appendix: what a simulator must choose

Everything tagged **Policy** above is a choice.  Collected, so that an
implementation can show its users the whole list rather than one setting at a
time:

**Worth exposing as settings**: the per-hero retreat threshold (default 0, never);
the items policy (*auto*); the brew threshold (3); the shield threshold (5); the
strength threshold for blocking a card (1); the per-hero item locks for brew, herb
and shield.

**Fixed, and stated rather than tuned**: the archer's stopping table; the wizard's
flip threshold; the rune-stone answer; the herb's smallest-sufficient-token rule;
the greedy hero-order allocation, with its bias towards early heroes; overtime
taken whenever legal; hero-order tie-breaks throughout; and every §12 card policy
(strongest-hero strength losses, lowest-willpower non-wizard gains, the knock-out
avoiding win options, declining card 4's exchange, and the forced-item ordering).

Where a human answers the decisions instead, every one of these becomes something
he is offered rather than something the program decides — including the ones this
document calls degenerate, since a player is entitled to make a bad choice.
