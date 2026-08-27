# Legends of Andor — the rules behind the simulator

Every game rule and every value the simulator knows about, in one place.  The
sources are the official Reference Manual (combat, "fighting together", the time
track), the hero boards, the creature display and the legend cards of the game
itself.

Each rule is followed by a **Simulator** section wherever the simulator has to
add something the game leaves to the players: a decision a human would make at
the table, a tie-break, or a deliberate simplification.  Everything in such a
section is a choice of this program, not a rule of the game.

---

## 1. The battle round

A fight is fought in battle rounds.  In one round:

1. Every participating hero rolls all the dice his **current** willpower row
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

Rulebook examples: a warrior rolling 4/3/3 with 5 strength points reaches 9; with
a helm the two threes are added and he reaches 11.  A troll rolling 3/3/5 with 14
strength points reaches 20 (the two threes beat the five).

### Simulator

* The heroes roll in the order they are listed on the command line.  A solo
  fight is simply the one-hero case of a collective battle — there is only one
  code path (`andor_sim/battle.py`).
* A fight is aborted after 10 000 rounds (`SAFETY_ROUND_LIMIT`) as a guard
  against a pathological endless fight; this never triggers in practice.

## 2. Fighting together

Several heroes on the same space may fight one creature together.  They pool
their strength points and each of them adds his own die value, as described
above.  Every participating hero pays one hour for the round, and every
participating hero takes the full willpower loss of a lost round.

Heroes may leave the fight; the others fight on.  The fight ends when

* the creature is dead — the heroes win, or
* every hero has been knocked out — the heroes are defeated, or
* no hero is left in the battle for any other reason (out of hours, or an own
  decision to stop) — the heroes withdraw.

### Simulator

* The three endings are reported separately (`creature defeated`, `heroes
  defeated`, `heroes withdrew`).  Only `creature defeated` counts as a
  successful fight.
* `--hero` is repeated once per hero; the order given is the rolling order,
  which matters for the wizard (see 6.4).
* A hero may be told to stop by himself with `retreat=N`: he leaves the fight
  before any round that would start at N willpower points or fewer.  The game
  leaves this decision to the player; `retreat=0` (the default) means he fights
  on until he is knocked out.

## 3. Time

A day has **7 hours**, and each battle round costs every participating hero one
hour.  After that a hero may work **up to 3 overtime hours**, each of which costs
him **2 willpower points**.  Overtime may never take a hero down to 0 willpower
points — he has to stop before that.

### Simulator

* `hours=N` sets the hours a hero still has left for this fight today (default
  7), `overtime=N` the overtime hours available (default 3).
* The overtime cost is paid at the start of the round, before the dice are
  rolled.  A hero who would be taken to 0 or below by it does not enter the
  round; he withdraws instead.
* Nothing else on the time track is modelled — the fight is looked at in
  isolation.

## 4. Knock-out

A hero who is taken to **0 willpower points** is knocked out.  He leaves the
fight, loses **1 strength point** and starts again with **3 willpower points**.
He may not rejoin the same fight.

### Simulator

* The strength track starts at 1, so a hero at 1 strength point loses nothing.
* The 3 willpower points a knocked-out hero is given afterwards say nothing
  about how the fight went, so a knock-out is reported separately (`knocked
  out`) and that game is left out of the "willpower left" average entirely --
  it is not counted in it as a 0. The average therefore reports, for each
  hero, the willpower he ended with in the games where he was *not* knocked
  out.

## 5. Board limits

| Track | Range |
| --- | --- |
| Hero willpower | 1 – 20 |
| Hero strength | 1 – 14 |
| Creature strength fields | 0, 2, 6, 10, 14, 20, 30, 40, 44, 58 |

Heroes start the game with **1 strength point** and **7 willpower points**.  The
willpower rows of the hero board and of the creature display are **1–6**, **7–13**
and **14–20**.

### Simulator

* `str=` and `wp=` refuse anything outside those tracks; a creature strength
  that has no field on the display is refused as well.
* The 4 strength points of Prince Thorald and of the shield dwarves come on top
  of the hero's 14 (see 8).

## 6. Heroes

Every hero gains a die at **7** and again at **14** willpower points; the wizard
always rolls exactly one.

| Hero | 1–6 WP | 7–13 WP | 14–20 WP | Ability |
| --- | --- | --- | --- | --- |
| Warrior | 2 | 3 | 4 | — |
| Archer | 3 | 4 | 5 | rolls one die at a time (6.3) |
| Dwarf | 1 | 2 | 3 | — |
| Wizard | 1 | 1 | 1 | turns one die per round (6.4) |

### 6.3 The archer

The archer rolls his dice **one at a time** and may stop whenever he likes;
**only the last die he rolled counts**, so a good die he rolls past is gone.  He
has to keep the last die of his row whatever it shows.

#### Simulator

He stops as soon as a die reaches the **expected value of the die he is rolling
with** — 3.5 for a d6, 8.67 for the large black die — and otherwise rolls on.

### 6.4 The wizard

The wizard may turn **one die per battle round** onto its **opposite face** — his
own die or that of a hero fighting with him.  He has to decide **immediately**
after that die has been rolled, without seeing the dice still to come.

Opposite faces: 1–6, 2–5 and 3–4 on a d6; 6–10, 6–10 and 8–12 on the large black
die.

#### Simulator

* A flip is only considered when it actually gains something.
* Because he cannot wait, the wizard flips when his gain is **at least as large
  as the best gain he can still expect** from the heroes who have not rolled yet.
  That expectation is computed exactly by enumerating all dice combinations
  (`andor_sim/expectations.py`), never against the dice actually rolled later.
* Several wizards in one group each get one flip per round.

## 7. Items

| Item | Effect | Uses |
| --- | --- | --- |
| Helm | the hero may add identical dice like a creature | permanent |
| Witch's brew | doubles his die value | 2 half portions |
| Medicinal herb | +3 on his value | 2 |
| Shield | prevents the whole willpower loss of one round | 2 |
| Rune stones | three of them: roll one large black die instead of his own dice | permanent |

* The **helm** is not available to the archer or to the wizard, and it cannot be
  combined with a witch's brew: a hero who drinks falls back on his highest
  single die.
* **Brew** and **herb** may each be used at most once per round.  The herb is
  added *after* the brew has doubled the dice, so the +3 is never doubled.
* Three different **rune stones** let a hero roll one large black die instead of
  his own dice.  He may choose freely which of the two he rolls.
* Items may **not change hands during a fight**.
* Brew, herb and shield have to be used **immediately after the hero's own
  roll**, before the creature rolls.

### Simulator

* `items=helm+brew+herb+shield+runestones`, and `shield=N` to enter a fight with
  only N of the shield's 2 uses left.
* `--items-policy` decides when brew and herb are drunk:
  * `auto` (default) — the hero uses them only when the heroes' battle value,
    projected with the exact expected values of the rolls still to come, falls
    short of the creature's exact expected value.  He keeps using items until
    the projection is good enough or nothing is left.
  * `always` — everything as early as possible.  `never` — nothing at all.
* A brew is only drunk when doubling actually gains something; for a hero who
  used the helm the gain is measured against falling back to his highest single
  die.
* The shield is used when the hit would knock the hero out, or when it costs at
  least `--shield-threshold` willpower points (default 5).
* Rune stones: the simulator plays **both** variants over 2 000 probe fights
  before the real run, keeps the one that wins more often and prints the
  comparison.  With several rune stone carriers all combinations are probed.
* The second use of the shield against fog events is not modelled — it does not
  change a battle value.

## 8. Allies

**Prince Thorald** and the **shield dwarves** each add **4 strength points** to
the hero they travel with.

### Simulator

`prince` and `dwarves` on a hero spec.  They behave like an item: they add
strength and are never lost, whatever the fight does.  Their bonus comes on top
of the hero board's 14 strength points.

## 9. Creatures

A creature's dice depend on its current willpower row.  No creature with black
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

### Simulator

* `--creature name[,str=N][,wp=N][,dice=N]`.  A willpower value that has no
  field on the display for that die is refused unless an explicit `dice=N` is
  given.
* Every simulated fight starts from the same fresh setup, so the recovery of a
  creature after an undecided battle never comes up.
* The reward is only printed, never used — gold and the reward split do not
  change a battle value.

## 10. The dice

| Die | Faces | Opposite faces | Mean |
| --- | --- | --- | --- |
| d6 (hero dice, red creature dice) | 1, 2, 3, 4, 5, 6 | 1–6, 2–5, 3–4 | 3.5 |
| Large black die | 6, 6, 8, 10, 10, 12 | 6–10, 6–10, 8–12 | 8.67 |

The large black die is **not** a 1–6 die: a 6 and a 10 each come up twice as
often as an 8 or a 12, which matters for the rule that identical dice are added
together.  Two black dice therefore average 12.22, and a wardrak (10 strength, 2
black dice) averages 22.22.  A helm with three d6 averages 6.31.

### Simulator

All of these averages are computed exactly, not sampled
(`andor_sim/expectations.py`), and the published values above are checked by the
tests.

## 11. Legend 2 — the skral on the tower

The tower skral has 6 willpower points and 2 red dice; its strength comes from
the legend card:

| | 2 players | 3 players | 4 players |
| --- | --- | --- | --- |
| Easy (green card) | 10 | 20 | 30 |
| Normal (brown card) | 20 | 30 | 40 |

### Simulator

`--players` and `--difficulty` pick the field.  `--players` defaults to the
number of heroes given (clamped to 2–4).  An explicit `str=` on the creature spec
wins over the legend card.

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

The cards carry no number or other reference; the numbering below is only a
handle so that these rules, the code (`andor_sim/dragon.py`) and the tests talk
about the same card.

#### Simulator

* The card is turned over **after** the round has been settled, so anything it
  hands out or takes comes on top of the round's own willpower loss.
* A card only ever applies to the heroes who took part in that round and are
  **still standing** afterwards.  A hero the dragon has just taken to 0 willpower
  points is out of the group and neither pays nor profits.
* Cards can be switched off with `--no-dragon-cards`, which leaves only the rule
  that the dragon loses one life per lost round — useful for measuring what the
  cards are worth.
* If the dragon is given a number of lives other than 5 (`wp=N`), the stack is
  cut down or filled up with further shuffled copies of the five cards.

### 12.2 Card 1

* **Win:** the hero group loses **2 strength points** in total.
* **Draw:** the hero group gains willpower points — **4** with 2 players, **3**
  with 3 players, **2** with 4 players.
* **Lose:** the same as the draw.

#### Simulator

* The 2 strength points are taken **one at a time from the strongest hero**, so a
  single strongest hero pays both of them and two equally strong heroes end up
  paying one each.  "Strongest" counts Prince Thorald and the shield dwarves;
  the point itself always comes off the hero's own strength track and never
  takes him below 1 strength point.
* The willpower points all go to **one** hero: the one with the **least
  willpower**, but **never the wizard** (he is the last hero the group wants to
  keep in the fight for his willpower).  Ties are broken at random.  The
  willpower track ends at 20, so anything above that is lost.
* If the group consists only of wizards, a wizard does get the points.

### 12.3 Card 2

* **Win:** one hero loses **4 willpower points**, *or* the hero group loses **6
  willpower points** in total.
* **Draw:** the hero group loses **one item** *or* **2 strength points** in total.
* **Lose:** the same as the draw.

#### Simulator

* Of the two win options the simulator always takes the first: the hero with the
  **least willpower who still has at least 5** pays the 4 points, so nobody is
  knocked out by the card.  Ties are broken at random.
* Only if **no** hero has 5 willpower points does it fall back on the second
  option and spread 6 points over the group, always taking the next point from
  the hero who currently has the most, and never taking anyone below 1.
* Of the two draw options the simulator always takes the strength: losing an item
  is not modelled, because which item a group would give up depends on the whole
  legend, not on this fight.  The 2 strength points are taken exactly as on card
  1 — from the strongest hero, split between two equally strong ones.

### 12.4 Card 3

* **Win:** up to **2 half-filled witch's brews** are refilled.
* **Draw:** a hero with less than **14 willpower points** is raised to 14.
* **Lose:** the same, but only to **10 willpower points**.

#### Simulator

* A witch's brew has two half portions, so "half filled" means exactly one
  portion left.  Full and empty brews are left alone.  If more than two heroes
  carry a half-filled brew, two of them are picked at random.
* The hero raised to 14 (or 10) is the one with the **least willpower** among
  those actually below that value, and **never the wizard**, for the same reason
  as on card 1.  Ties are broken at random.
* Nobody is ever pushed *down* to the card's value, and if no hero is below it
  the card does nothing.

### 12.5 Card 4

* **Win:** nothing.
* **Draw:** a hero may exchange an arbitrary item for **2 strength points**.
* **Lose:** the same as the draw.

#### Simulator

The exchange is never used — giving up an item for good is a decision about the
rest of the legend, not about this fight, so the card does nothing in all three
cases.  It is still part of the stack: turning it over costs the round, and
winning against it still removes a life.

### 12.6 Card 5

* **Win:** one hero loses **3 willpower points**, *or* the hero group loses **5
  willpower points** in total.
* **Draw:** one hero loses **1 strength point**.
* **Lose:** one hero loses **2 strength points**, split over several heroes if
  that is needed to keep anyone from reaching 0.

#### Simulator

* As on card 2, the first win option is used: the hero with the **least
  willpower who still has more than 3** pays the 3 points.  Only if no hero has
  4 willpower points does the group pay 5, spread from the hero with the most
  willpower downwards and never below 1.
* The strength points are taken exactly as on card 1: one at a time from the
  strongest hero, which automatically splits the loss when two heroes are equally
  strong, and which automatically stops at 1 strength point.

## 13. Decisions have to be made at once

Every in-fight decision has to be made the moment the dice hit the table: the
wizard flips immediately after a die is rolled, without seeing the rolls still to
come, and brew and herb are used immediately after the hero's own roll, before
the creature rolls.

### Simulator

The simulator therefore compares every roll against the **exact expected values**
of what is still to come (`andor_sim/expectations.py`) — never against the
creature's actual roll or against dice that have not been rolled yet.  The only
decision that is made with hindsight is the rune stone choice (see 7), which is a
choice about how to *enter* the fight and is settled by a separate probe run.

## 14. Not modelled

Out of scope because it does not change a battle value:

* the second use of the shield against fog events;
* bow and falcon (reach, not power), wineskin and telescope;
* gold and the reward split;
* the narrator and everything on the time track outside the fight;
* the recovery of a creature after an undecided battle — every simulated fight
  starts fresh anyway;
* the heroes of the expansions;
* the two dragon card options the simulator deliberately declines: giving up an
  item (card 2) and exchanging an item for 2 strength points (card 4).
