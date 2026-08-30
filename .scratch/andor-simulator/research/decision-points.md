# Decision points and rules-gap audit

Research findings for ticket `01-decision-point-catalogue`.

**Sole authority:** `GAME_RULES.md` (assumed correct). Section numbers below refer to it.
The `vibe-coded` branch was **not** consulted. Terminology follows `CONTEXT.md`.

**Reading convention used throughout:**

- **Rule** — stated in the body of a `GAME_RULES.md` section (outside a `Simulator` block).
- **Policy** — stated inside a `Simulator` block. §Intro (lines 8–11) says explicitly:
  *"Everything in such a section is a choice of this program, not a rule of the game."*
  We take that at face value; §4 lists the consequences.
- **Silent** — the document does not address it. Flagged as an open question, never invented.

Two points are already **settled by the user** and are recorded here as fact, not raised as
questions: a hero who leaves a battle **cannot rejoin** (§4 states this for knock-out; the
user extends it to every form of leaving), and a hero **cannot die** — strength floors at 1
(§5 board limit, §4 Simulator).

---

## 1. The catalogue

Every decision point carries a stable ID. "Knows / Does not know" is governed by §13:
*"Every in-fight decision has to be made the moment the dice hit the table."*

A universal item of information every decider **always** has: the full battle state
(§CONTEXT "battle state") — every hero's current willpower and strength, remaining item
uses, hours and overtime, who is still participating, the creature's strength, its current
willpower/lives and therefore its dice count (§1.3, §9), and the round number. A decider
**never** has: the creature's roll for this round, and any hero die not yet rolled (§13).
Deviations from this baseline are noted per decision point.

### 1.1 DP-RETREAT — a hero leaves before the round

- **Who decides:** the hero (his player). Per hero, independently.
- **When:** before the round starts, before any hour or overtime is paid and before any
  die is rolled. §2: *"Heroes may leave the fight; the others fight on."* §2-Simulator
  frames it as *"he leaves the fight before any round that would start at N willpower
  points or fewer"* — i.e. a **pre-round** decision.
- **Knows:** the complete state at the top of the round, including how many dice he and the
  creature will roll this round and how many hours/overtime he has left.
- **Does not know:** this round's dice, and — because §2-Simulator anchors it before the
  round — the round's outcome.
- **Options:** stay in the battle, or stop participating (a **withdrawal** contribution).
- **Consequences:** he is no longer a participating hero; he adds neither strength nor a die
  from now on, pays no further hours, and takes no further willpower loss. He **cannot
  rejoin** (settled). If he was the last participating hero, the battle ends as a
  **withdrawal** (§2, third bullet).
- **Gap:** the rules never say *when* a hero may leave. See Q6.

### 1.2 DP-OVERTIME — spend an overtime hour

- **Who decides:** the hero. Only arises when his normal hours for the day are exhausted.
- **When:** at the start of the round, before the dice are rolled (§3-Simulator: *"The
  overtime cost is paid at the start of the round, before the dice are rolled"*).
- **Knows:** the top-of-round state; his remaining overtime hours (max 3, §3).
- **Does not know:** this round's dice or outcome.
- **Options:** pay 2 willpower points and take the round, or stop participating.
  The option to pay is **illegal** when it would take him to 0 or below (§3:
  *"Overtime may never take a hero down to 0 willpower points"*) or when all 3 overtime
  hours are used — then withdrawal is forced, not chosen.
- **Consequences:** −2 willpower before rolling (which can move him down a willpower row and
  cost him a die, §6), or withdrawal as in DP-RETREAT.
- **Rules status:** the *existence* of the choice is a rule (§3, "may work up to 3 overtime
  hours"). Its *timing within the round* is **policy** (§3-Simulator). See Q13.

### 1.3 DP-RUNESTONE — which die a rune-stone carrier rolls

- **Who decides:** the hero carrying three different rune stones.
- **When:** **ambiguous.** §7 (rule): *"Three different rune stones let a hero roll one large
  black die instead of his own dice. He may choose freely which of the two he rolls."* — no
  cadence given. §13 (Simulator) calls it *"a choice about how to enter the fight"* and
  settles it with a probe run, i.e. **once per battle, before round 1**. The rule text is
  equally compatible with a per-round choice. See **Q4** — this is the one decision point
  whose *position in the round* the document does not fix.
- **Knows (as an entry choice):** the full starting configuration, no dice at all.
- **Does not know:** everything about the battle's course.
- **Options:** roll his own willpower-row dice (§6), or roll one large black die (§10).
- **Consequences:** changes the shape of his die value for the whole battle (or the round).
  Notably it interacts with the archer (a single black die leaves nothing to stop between —
  see Q5), with the helm (one die can never show identical dice) and with the wizard's flip
  table (black-die opposite faces 6–10, 6–10, 8–12, §6.4/§10).
- **§13 explicitly exempts this decision from the "decide at once" rule** — it is the only
  decision the document allows to be made with hindsight, precisely because it is a
  pre-battle choice rather than an in-fight one.

### 1.4 DP-ARCHER-STOP — the archer stops between dice

- **Who decides:** the archer.
- **When:** immediately after each of his dice lands, except the last die of his willpower
  row, which he must keep (§6.3: *"He has to keep the last die of his row whatever it
  shows"*). So for a 3-die row there are 2 yields, for 4 dice 3, for 5 dice 4.
- **Knows:** the die just rolled; every die he has already rolled and rolled past; how many
  dice he has left in his row; the battle state; the die values of heroes who rolled before
  him in the **hero order** (§2-Simulator: the listed order is the rolling order).
- **Does not know:** the die he would roll next; the dice of heroes later in the order; the
  creature's roll.
- **Options:** stop (locking in the die just rolled), or roll on.
- **Consequences:** §6.3 — *"only the last die he rolled counts, so a good die he rolls past
  is gone."* Rolling on discards the current die irrevocably. His contribution to the
  **collective battle value** is that single final die (§1.2).
- **Note:** the archer never has a helm (§7), so there is no identical-dice interaction.

### 1.5 DP-WIZARD-FLIP — the wizard turns a die onto its opposite face

- **Who decides:** the wizard. **One flip per wizard per battle round** (§6.4-Simulator:
  *"Several wizards in one group each get one flip per round"*).
- **When:** **immediately after any single die is rolled** — §6.4: *"He has to decide
  immediately after that die has been rolled, without seeing the dice still to come."*
  §13 repeats this. So the engine must yield this decision after **every** die roll by
  **every** participating hero, including the wizard's own die and including each
  intermediate archer die, for as long as any wizard still holds an unused flip this round.
- **Knows:** the die just rolled and every die rolled before it this round; the battle state.
- **Does not know:** any die not yet rolled — including dice of the same hero — and the
  creature's roll (§6.4, §13). This is the sharpest information constraint in the game and
  the reason §13 exists.
- **Options:** flip that die to its opposite face, or decline and keep the flip for a later
  die this round. Opposite faces (§6.4/§10): d6 1–6, 2–5, 3–4; large black die 6–10, 6–10,
  8–12. He may flip **his own die or that of a hero fighting with him** — never a creature
  die (§6.4 names only heroes).
- **Consequences:** irreversibly changes that die's face; the flip is spent for the round.
  Declining is also irreversible in the sense that the rolled die may be superseded.
- **Gaps:** ordering and stacking with multiple wizards, and the interaction with the
  archer's discarded dice — Q7, Q8, Q9.

### 1.6 DP-HELM-SUM — adding identical dice

- **Who decides:** a hero carrying a helm (not the archer, not the wizard — §7).
- **When:** after all of his own dice have been rolled and all flips on them have been
  resolved, before brew/herb.
- **Knows:** all of his own dice; the battle state; earlier heroes' die values.
- **Does not know:** later heroes' dice, the creature's roll.
- **Options:** §7 phrases it as a permission — *"the hero **may** add identical dice like a
  creature"* — so formally: take the highest single die, or the sum of a set of identical
  dice. §1's worked example (a warrior rolling 4/3/3 reaches 11 with a helm rather than 9)
  shows the sum is used when it is larger.
- **Consequences:** determines his die contribution to the collective battle value.
- **Practical status:** this is a **degenerate decision point** — taking the maximum is never
  worse — *except* that §7 makes the helm and a witch's brew mutually exclusive
  (*"a hero who drinks falls back on his highest single die"*). The real judgement call is
  therefore folded into DP-BREW. We recommend the engine resolve DP-HELM-SUM automatically
  as `max(highest single, best identical sum)` and **not** yield it, and yield only the
  brew decision, which carries the trade-off. See Q10 and Q12.

### 1.7 DP-BREW — drinking a half portion of witch's brew

- **Who decides:** the hero carrying the brew, for his own die value only.
- **When:** §7: *"Brew, herb and shield have to be used **immediately after the hero's own
  roll**, before the creature rolls."* So: after this hero's dice are all rolled and all
  flips resolved, and before the next hero rolls. §13 repeats the constraint.
- **Knows:** his own final die value; the die values of heroes earlier in the rolling order;
  the battle state, including the creature's strength and its dice count.
- **Does not know:** the dice of heroes later in the rolling order, and the creature's roll.
- **Options:** drink a half portion, or not. **At most once per round** (§7) and at most
  twice per battle (2 half portions, §7 table).
- **Consequences:** *"doubles his die value"* (§7 table). If he carries a helm, drinking
  **forfeits the identical-dice sum**: he *"falls back on his highest single die"* (§7), so
  the gain is measured against that fallback, not against the helm total. A half portion is
  consumed permanently (unless a dragon card 3 win refills it, §12.4).
- **This is the point where the brew/helm exclusivity is actually decided.**

### 1.8 DP-HERB — eating a medicinal herb

- **Who decides:** the hero carrying the herb, for his own die value only.
- **When:** same window as DP-BREW (§7, §13), and **after** the brew decision, because §7
  fixes the arithmetic order: *"The herb is added after the brew has doubled the dice, so
  the +3 is never doubled."*
- **Knows / does not know:** exactly as DP-BREW, plus whether he drank this round.
- **Options:** eat one, or not. At most once per round (§7), 2 uses per battle (§7 table).
- **Consequences:** +3 on his value, never doubled. A use is consumed permanently — nothing
  in the document refills herbs (contrast card 3 for brews).

### 1.9 DP-SHIELD — raising a shield

- **Who decides:** the hero carrying the shield.
- **When:** **contradicted by the document.** §7 rule text puts it with brew and herb:
  *"Brew, herb and shield have to be used immediately after the hero's own roll, before the
  creature rolls."* §13 reaffirms that only the rune-stone choice is made with hindsight.
  But §7-Simulator's policy is *"The shield is used when the hit would knock the hero out, or
  when it costs at least `--shield-threshold` willpower points"* — which is only computable
  **after** the creature has rolled and the difference is known. The rule and the policy
  cannot both be executed. This is the single most important gap in the document for the
  engine. See **Q1**.
- **Knows (under the §7 reading):** his own final die value and those of earlier heroes;
  the battle state; the creature's strength and dice count, and therefore the *expected*
  creature battle value — but not its actual roll, and not the dice of heroes still to come.
- **Knows (under the §7-Simulator reading):** the exact willpower loss he is about to take.
- **Options:** raise the shield, or not. 2 uses per battle (§7 table); §7-Simulator's
  `shield=N` lets a battle start with fewer.
- **Consequences:** *"prevents the whole willpower loss of one round"* (§7 table). Whose
  loss — his own, or the whole group's — is **not stated**; see **Q2**. Whether it also
  blunts a dragon card's willpower cost in the same round is **not stated**; see **Q3**.
  A prevented loss also prevents the knock-out it would have caused (§4).
- §7-Simulator/§14 note that the shield's *second* use, against fog events, is out of scope.

### 1.10 The dragon-card decisions (§12.1–§12.6)

All of these share a timing: §12.1-Simulator — *"The card is turned over **after** the round
has been settled, so anything it hands out or takes comes on top of the round's own
willpower loss"* — and a scope — *"A card only ever applies to the heroes who took part in
that round and are **still standing** afterwards. A hero the dragon has just taken to 0
willpower points is out of the group and neither pays nor profits."* Note that both of
those statements sit inside a `Simulator` block and are therefore, by the document's own
convention, **policy** — yet they are load-bearing rules-level facts. See §4 and Q21.

Information available at every card decision: everything about the round just fought,
including its outcome (win/draw/lose) and every die. The deciders **do not** know the
remaining card order (§12.1: the five cards are *"shuffled face down"* and only the top card
is turned), nor how many rounds the battle still has to run. This is the one family of
decisions where §13's "at the instant the dice land" constraint does not bite: the dice have
already been settled.

Common consequence for every willpower or strength change: strength never goes below 1
(§5, and settled by the user); willpower above 20 is lost (§5 track, §12.2-Simulator).

#### 1.10.1 DP-CARD1-STRENGTH — card 1, win: allocate 2 strength points of loss

- **Rule (§12.2):** *"the hero group loses 2 strength points in total."* Which heroes pay is
  **not stated** — so it reads as a free group decision. See Q16.
- **Options:** any distribution of 2 points over the still-standing participating heroes.
- **Policy (§12.2-Simulator):** one at a time from the strongest hero, so a single strongest
  hero pays both and two equally strong heroes pay one each; "strongest" counts Prince
  Thorald and the shield dwarves, but the point always comes off the hero's own strength
  track and never below 1.

#### 1.10.2 DP-CARD1-WP — card 1, draw or lose: allocate the willpower gain

- **Rule (§12.2):** *"the hero group gains willpower points — 4 with 2 players, 3 with 3
  players, 2 with 4 players."* Recipient(s) **not stated**; whether the gain may be split is
  **not stated**. See Q17.
- **Policy (§12.2-Simulator):** all points to **one** hero — the one with the least
  willpower, but **never the wizard**; random tie-break; capped at 20; if the group is all
  wizards, a wizard does receive them.

#### 1.10.3 DP-CARD2-WIN — card 2, win: choose between two costs

- **Rule (§12.3):** *"one hero loses **4 willpower points**, *or* the hero group loses **6
  willpower points** in total."*
- **Options:** (a) pick one hero to lose 4; (b) distribute 6 over the group. Both the option
  and the allocation are decisions.
- **Policy (§12.3-Simulator):** always option (a) — the hero with the least willpower who
  still has at least 5 pays, so nobody is knocked out by the card; random tie-break. Only if
  **no** hero has 5 does it fall back to (b), taking each next point from the hero who
  currently has the most, never below 1.
- **Gap:** what happens when neither option can be carried out in full — Q22; and whether a
  card *may* knock a hero out at all — Q23.

#### 1.10.4 DP-CARD2-DL — card 2, draw or lose: item or strength

- **Rule (§12.3):** *"the hero group loses **one item** *or* **2 strength points** in total."*
- **Options:** (a) give up one item — which hero, which item; (b) 2 strength points.
- **Policy (§12.3-Simulator):** always (b), *"because which item a group would give up
  depends on the whole legend, not on this fight"*; allocation exactly as card 1.
  §14 lists the declined item option as explicitly out of scope.

#### 1.10.5 DP-CARD3-REFILL — card 3, win: refill up to two half-filled brews

- **Rule (§12.4):** *"up to **2 half-filled witch's brews** are refilled."* The words
  *"up to"* imply both a cap and, arguably, the option to refill fewer. Which brews, when
  more than two qualify, is **not stated**. See Q18.
- **Policy (§12.4-Simulator):** *"half filled"* means exactly one portion left; full and
  empty brews are untouched; if more than two heroes carry a half-filled brew, two are picked
  at random.

#### 1.10.6 DP-CARD3-RAISE — card 3, draw or lose: raise a hero's willpower

- **Rule (§12.4):** draw — *"a hero with less than 14 willpower points is raised to 14"*;
  lose — the same but only to 10. Which hero is **not stated**. See Q19.
- **Policy (§12.4-Simulator):** the hero with the **least** willpower among those actually
  below the value, never the wizard, random tie-break; nobody is pushed *down*; if no hero is
  below the value the card does nothing.

#### 1.10.7 DP-CARD4-EXCHANGE — card 4, draw or lose: trade an item for 2 strength

- **Rule (§12.5):** *"a hero **may** exchange an arbitrary item for **2 strength points**."*
  Explicitly optional in the rule text — the only card option worded as a permission.
- **Options:** decline; or pick a hero and one of his items and trade it away permanently.
- **Policy (§12.5-Simulator) / §14:** never used — *"giving up an item for good is a decision
  about the rest of the legend, not about this fight"* — so card 4 does nothing in all three
  sections. It still occupies a place in the stack: turning it over costs the round, and
  winning against it still removes a life.

#### 1.10.8 DP-CARD5-WIN — card 5, win: choose between two costs

- **Rule (§12.6):** *"one hero loses **3 willpower points**, *or* the hero group loses **5
  willpower points** in total."*
- **Policy (§12.6-Simulator):** first option — the hero with the least willpower who still
  has **more than 3** pays. Only if no hero has 4 does the group pay 5, spread from the hero
  with the most willpower downwards, never below 1.

#### 1.10.9 DP-CARD5-DRAW — card 5, draw: one hero loses 1 strength point

- **Rule (§12.6):** *"one hero loses 1 strength point."* Which hero is **not stated**.
- **Policy (§12.6-Simulator):** taken from the strongest hero, stopping at 1.

#### 1.10.10 DP-CARD5-LOSE — card 5, lose: 2 strength points

- **Rule (§12.6):** *"one hero loses 2 strength points, split over several heroes if that is
  needed to keep anyone from reaching 0."* The strength track's floor is **1** (§5), so
  "reaching 0" cannot happen and the clause as written is unreachable. See **Q20**.
- **Policy (§12.6-Simulator):** one at a time from the strongest hero, which *"automatically
  splits the loss when two heroes are equally strong, and which automatically stops at 1
  strength point."*

### 1.11 Decision points the rules imply that the ticket did not list

Found by working through the round; each is argued from the text.

1. **DP-OVERTIME** (§1.2 above) — §3's *"may work up to 3 overtime hours"* is a permission,
   not an obligation. `GAME_RULES.md` converts it to an automatic payment in a `Simulator`
   block, which means the *rule* leaves a real choice that the auto-policy silently answers.
2. **DP-HELM-SUM** (§1.6) — §7's *"the hero **may** add identical dice"* is worded as a
   permission. Degenerate in isolation, load-bearing in combination with the brew.
3. **The whole dragon-card allocation family** (§1.10.1, .2, .5, .6, .9, .10) — the ticket
   listed "dragon-card options", which naturally reads as the explicit either/or choices on
   cards 2, 4 and 5. But cards 1, 3 and 5 also require the group to pick **which hero** is
   affected, and the rules do not name one. These are decision points of exactly the same
   kind and the document answers them only in `Simulator` blocks.
4. **DP-RUNESTONE's cadence** — if the per-round reading of §7 is correct (Q4), this becomes
   a per-round in-fight decision rather than a setup choice, and its position in the round
   ordering changes.

### 1.12 Things that are *not* decision points

Recorded so the engine does not yield them:

- **The creature's identical-dice addition.** §9: *"Creatures always add identical dice when
  that gives a higher value"* — mandatory maximisation, no judgement.
- **The creature's dice count.** Derived from its current willpower row (§1.3, §9).
- **A hero's dice count.** Derived from his current willpower row (§6); the wizard always
  rolls exactly one (§6).
- **The order of brew before herb.** Fixed by §7's arithmetic.
- **Which side loses and how much.** §1.4 is pure arithmetic.
- **Knock-out.** §4 is automatic at 0 willpower: leave the battle, −1 strength (floored at 1),
  restored to 3 willpower afterwards, no rejoining.
- **Dragon card placement.** §12.1 fixes it: removed on a win, to the bottom on a draw or a
  loss.
- **The reward.** §9-Simulator: printed, never used.
- **Which heroes join the battle and in what order.** Configuration (§2-Simulator,
  `CONTEXT.md` "hero order"), not an in-battle decision — though the order is load-bearing
  for the wizard.

---

## 2. Ordering — the exact sequence of yields in one battle round

Modes A and B answer each `YIELD` from the auto-policy; mode C puts each to the human.
`—` marks a step with no decision. Hero iteration always follows the configured **hero
order** (§2-Simulator).

```
BATTLE START (once, before round 1)
  B0  YIELD DP-RUNESTONE            per rune-stone carrier   [§7; cadence ambiguous, Q4]
      (under the entry-choice reading of §13; under the per-round reading this moves to R3a)

ROUND N
  R1  for each participating hero, in hero order:
        R1a YIELD DP-RETREAT        stay or leave            [§2, §2-Simulator]
        R1b — if hours remain: spend one hour                [§2, §3]
            else YIELD DP-OVERTIME  pay 2 WP or withdraw     [§3, §3-Simulator]
            (option illegal if WP <= 2 or no overtime left -> forced withdrawal, §3)
  R2  — if no participating hero remains: BATTLE ENDS = withdrawal   [§2]

  R3  for each participating hero, in hero order:
        R3a (YIELD DP-RUNESTONE here instead, if the per-round reading wins — Q4)
        R3b determine dice count from his current willpower row      [§6]
        R3c for each of his dice, one at a time:
              roll the die
              YIELD DP-WIZARD-FLIP  for each wizard with an unused flip this round
                                                             [§6.4, §13; ordering Q7]
              if hero is the archer and this is NOT the last die of his row:
                YIELD DP-ARCHER-STOP                          [§6.3; vs flip order Q9]
        R3d — resolve his die value: max(highest single, best identical sum if helm)
              (DP-HELM-SUM resolved automatically; see §1.6 and Q10)   [§1, §7]
        R3e YIELD DP-BREW           doubles; forfeits the helm sum    [§7, §13]
        R3f YIELD DP-HERB           +3, applied after the doubling    [§7, §13]
        R3g YIELD DP-SHIELD         *** under the §7 reading ***      [§7, §13; Q1]

  R4  — creature rolls all dice for its current willpower row; highest die, or the sum of
        identical dice when larger; plus its strength points                 [§1.3, §9]

  R5  — collective battle value = sum of participating heroes' strength + each of their die
        values; compare with the creature's                                  [§1.2, §1.4]

  R5b YIELD DP-SHIELD               *** under the §7-Simulator reading ***   [Q1]
        (mutually exclusive with R3g — the engine emits it in exactly one of the two places)

  R6  — apply the willpower loss: the creature loses the difference, or EVERY participating
        hero loses the full difference (not shared out)                      [§1.4]
  R7  — knock-outs: every hero at 0 WP leaves, loses 1 strength (floor 1), is restored to 3
        WP; cannot rejoin                                                    [§4, settled]
  R8  — creature death check: willpower <= 0, or (dragon) the last card removed [§9, §12]

  R9  DRAGON ONLY — turn over the top card and carry out the section matching the outcome,
      applying to participating heroes still standing after R7    [§12.1, §12.1-Simulator]
        card 1 win        YIELD DP-CARD1-STRENGTH
        card 1 draw/lose  YIELD DP-CARD1-WP
        card 2 win        YIELD DP-CARD2-WIN      (option + allocation)
        card 2 draw/lose  YIELD DP-CARD2-DL       (item vs strength + allocation)
        card 3 win        YIELD DP-CARD3-REFILL
        card 3 draw/lose  YIELD DP-CARD3-RAISE
        card 4 draw/lose  YIELD DP-CARD4-EXCHANGE (declined by policy; §12.5-Sim, §14)
        card 5 win        YIELD DP-CARD5-WIN      (option + allocation)
        card 5 draw       YIELD DP-CARD5-DRAW
        card 5 lose       YIELD DP-CARD5-LOSE
      — then: remove the card on a win (that is the life lost), otherwise send it to the
        bottom of the stack                                                  [§12.1]
  R10 — re-check knock-outs caused by card effects, if cards can knock out at all  [Q23]

  R11 — end conditions: creature dead -> heroes win; every participating hero knocked out ->
        heroes defeated; nobody left for any other reason -> withdrawal      [§2]
        otherwise ROUND N+1
```

Two ordering facts worth calling out because they are easy to get wrong:

- **DP-WIZARD-FLIP is not a once-per-round yield at a fixed place.** It is offered after
  *every single die*, across all heroes, until spent (§6.4, §13). With an archer in the group
  it fires on discarded intermediate dice too — unless Q8 resolves otherwise.
- **The dragon card is turned after the round is fully settled, knock-outs included**
  (§12.1-Simulator), so R9 strictly follows R7. A hero the dragon knocked out this round
  neither pays nor profits from the card.

---

## 3. Which decision points the auto-policy must answer

### 3.1 The auto-policy must answer these (modes A and B)

Every one of these fires in an unattended run and must have a stated default.
`GAME_RULES.md` proposes an answer for each; adopting them is ticket `04-auto-policy`.

| ID | Proposed answer | Source |
| --- | --- | --- |
| DP-RETREAT | leave before any round starting at ≤ `retreat` WP; default 0 = never | §2-Simulator |
| DP-OVERTIME | always pay when legal; otherwise withdraw | §3-Simulator |
| DP-RUNESTONE | probe both variants over 2 000 fights, keep the winner | §7-Simulator, §13 |
| DP-ARCHER-STOP | stop as soon as a die meets the expected value of the die being rolled (3.5 d6, 8.67 black) | §6.3-Simulator |
| DP-WIZARD-FLIP | flip when the gain is ≥ the best gain still expected from heroes who have not rolled, by exact enumeration | §6.4-Simulator |
| DP-HELM-SUM | always maximise (resolved without a yield) | §1 example, §7 |
| DP-BREW | `--items-policy auto`: use when the projected value falls short of the creature's expected value; only when doubling actually gains, measured against the helm fallback | §7-Simulator |
| DP-HERB | same items policy | §7-Simulator |
| DP-SHIELD | when the hit would knock the hero out, or costs ≥ threshold (default 5) | §7-Simulator (**but see Q1**) |
| DP-CARD1-STRENGTH | strongest hero first, one point at a time, floor 1 | §12.2-Simulator |
| DP-CARD1-WP | all to the least-willpower hero, never the wizard, random tie-break | §12.2-Simulator |
| DP-CARD2-WIN | option (a); least-WP hero with ≥ 5; fallback to spreading 6 | §12.3-Simulator |
| DP-CARD2-DL | always the 2 strength points | §12.3-Simulator |
| DP-CARD3-REFILL | up to 2 half-filled brews, random pick beyond two | §12.4-Simulator |
| DP-CARD3-RAISE | least-WP hero below the value, never the wizard | §12.4-Simulator |
| DP-CARD5-WIN | option (a); least-WP hero with > 3; fallback to spreading 5 | §12.6-Simulator |
| DP-CARD5-DRAW | strongest hero | §12.6-Simulator |
| DP-CARD5-LOSE | strongest hero first, splitting automatically | §12.6-Simulator |

Note that four of these — DP-RETREAT, DP-RUNESTONE, and the items policy behind DP-BREW /
DP-HERB / DP-SHIELD — are **parameterised** policies with user-visible knobs (`retreat`,
`--items-policy`, `--shield-threshold`), not fixed constants.

### 3.2 Decision points that only ever arise for a human

Only two, and both for the same reason: the rules deliberately hand them to considerations
outside this battle.

- **DP-CARD2-DL, option (a) — give up one item.** §12.3-Simulator: *"losing an item is not
  modelled, because which item a group would give up depends on the whole legend, not on
  this fight."* §14 lists it as out of scope.
- **DP-CARD4-EXCHANGE — trade an item for 2 strength points.** §12.5-Simulator and §14, same
  reasoning. In modes A and B this card is inert in all three sections.

Both are still genuine rule options. Ticket `13-dragon` already asks whether mode C should
offer them; this catalogue's position is that it should, because a human at the table has
exactly the legend-wide information the auto-policy lacks. That requires a model of "an
item leaving the battle permanently" that modes A and B never exercise. **Q24.**

### 3.3 What becomes moot in mode C

Strictly speaking **no decision point disappears** in mode C — the human answers all of them,
including the ones the auto-policy answers silently today (DP-OVERTIME, DP-HELM-SUM, and
every dragon-card allocation). Mode C in fact has *more* yields than modes A and B, not
fewer, since it also reaches the two §3.2 options.

What does become moot in mode C is the **policy configuration** built to stand in for a
human — these should be hidden or disabled when the human provider is active:

- the `retreat` threshold per hero (the human decides each round);
- `--items-policy` (`auto` / `always` / `never`) and `--shield-threshold`;
- the rune-stone **probe run** (§7-Simulator) — the human simply picks; the 2 000-fight
  probe is a device for choosing without a human and has no meaning here;
- every **random tie-break** in the dragon-card policies (§12.2, §12.3, §12.4, §12.6
  Simulator blocks) — the human picks the hero directly, so the tie-break never runs;
- the *reasoning* half of the decision log: in modes A and B the log records why the policy
  chose; in mode C it records what the human chose (`CONTEXT.md`, "decision log").

---

## 4. Which "Simulator" sections are policy choices

§Intro is explicit: *"Everything in such a section is a choice of this program, not a rule of
the game."* Taking that literally, the list below is the full inventory. It is worth
separating them, because they are not all the same kind of thing — and the third group is a
problem.

### 4.1 Genuine policy: default answers to decision points

These become **explicitly-labelled assumptions** in modes A and B, and **UI affordances** in
mode C.

| § | Policy |
| --- | --- |
| §2-Simulator | `retreat=N`, and its default 0 ("fights on until knocked out") |
| §3-Simulator | overtime paid at the start of the round; a hero who would be taken to ≤ 0 withdraws |
| §6.3-Simulator | the archer's expected-value stopping rule |
| §6.4-Simulator | the wizard's flip rule; consider only gaining flips; several wizards each flip once |
| §7-Simulator | `--items-policy` (auto/always/never); the brew-gain test against the helm fallback; `--shield-threshold` default 5; the rune-stone probe run |
| §12.2-Simulator | card 1 strength allocation; willpower recipient; "never the wizard"; random tie-breaks; the all-wizard exception |
| §12.3-Simulator | card 2 win option (a) and its ≥ 5 WP guard; the fallback spread; declining the item option |
| §12.4-Simulator | card 3 "half filled" = one portion; random pick beyond two; raise recipient; "never pushed down" |
| §12.5-Simulator | card 4 declined entirely |
| §12.6-Simulator | card 5 win option (a) and its > 3 WP guard; strength allocation |
| §13-Simulator | comparing every roll against exact expected values, never against later or actual rolls |

### 4.2 Not policy at all — implementation, CLI surface, reporting and scope

These carry no rules weight and mostly do not survive into a browser PWA.

| § | Content |
| --- | --- |
| §1-Simulator | hero rolling order = command-line order; one code path for solo and group; `SAFETY_ROUND_LIMIT` of 10 000 rounds |
| §2-Simulator | the three reported endings; `--hero` repetition |
| §3-Simulator | `hours=`/`overtime=` flags; nothing else on the time track is modelled |
| §4-Simulator | knock-outs reported separately and excluded from the "willpower left" average |
| §5-Simulator | `str=`/`wp=` validation |
| §7-Simulator | `items=` syntax, `shield=N` |
| §8-Simulator | `prince`/`dwarves` on a hero spec |
| §9-Simulator | `--creature` syntax; every fight starts fresh; the reward is printed only |
| §10-Simulator | averages computed exactly, not sampled |
| §11-Simulator | `--players`/`--difficulty`; explicit `str=` wins over the legend card |
| §12.1-Simulator | `--no-dragon-cards`; stack cut/extended for a non-default life count |

Note that the *hero rolling order matters at all* is a rule consequence (§6.4 — the wizard
cannot see later dice), even though the mechanism for *setting* it is CLI trivia.

### 4.3 Mislabelled — `Simulator` blocks that are load-bearing rules facts

**These are the dangerous ones.** They sit in `Simulator` blocks, so the document's own
convention says they are our choice, yet they determine outcomes and read as statements
about how the game works. The engine must either promote them to rules or own them as
assumptions — deliberately, not by accident.

| § | Statement | Why it matters |
| --- | --- | --- |
| §4-Simulator | *"The strength track starts at 1, so a hero at 1 strength point loses nothing."* | This is the no-death floor. Follows from §5's rule-level track, so it is a **rule consequence**, not a choice — and the user has settled it. |
| §5-Simulator | *"The 4 strength points of Prince Thorald and of the shield dwarves come on top of the hero's 14."* | Decides whether allies bypass the strength cap. Directly changes battle values. See Q30. |
| §12.1-Simulator | *"The card is turned over after the round has been settled."* | Fixes R9's position in the round ordering. |
| §12.1-Simulator | *"A card only ever applies to the heroes who took part in that round and are still standing afterwards."* | Decides whether a hero knocked out this round is hit by the card. Changes outcomes materially. |
| §12.2/§12.3/§12.6-Simulator | *"never takes him below 1 strength point"* / *"never below 1"* | Same no-death floor, restated as policy. Settled. |
| §12.2-Simulator | *"The willpower track ends at 20, so anything above that is lost."* | Rule consequence of §5, correctly derived. |
| §12.5-Simulator | *"It is still part of the stack: turning it over costs the round, and winning against it still removes a life."* | A rules statement about card 4, not a choice. |
| §7-Simulator | the shield rule, which **contradicts** §7's rule-level timing | See Q1 — this is a rules question wearing a policy hat. |

---

## 5. Open questions for the user

Each is phrased so it can be answered yes/no or with a short ruling. **Q1–Q3 are blocking**
for the engine contract; the rest can be answered in a batch.

1. **Shield timing.** §7 says the shield must be raised *"immediately after the hero's own
   roll, before the creature rolls"*, and §13 says only the rune-stone choice is made with
   hindsight — but §7-Simulator's policy (*"when the hit would knock the hero out, or costs
   at least the threshold"*) can only be evaluated *after* the creature rolls and the
   difference is known. Which is it: does the shield go up blind (R3g), or reactively once
   the loss is known (R5b)? If it is blind, the auto-policy rule in §7-Simulator has to be
   rewritten against expected values, and the shield becomes far weaker.
2. **Shield scope.** §7 says a shield *"prevents the whole willpower loss of one round"*.
   Does it protect only the hero who raised it, or the whole participating group for that
   round? ("Whole" reads to us as *the entire loss rather than part of it*, i.e. one hero —
   but the wording admits the group reading, which would change the item's value enormously.)
3. **Shield vs dragon cards.** Dragon-card effects land after the round is settled
   (§12.1-Simulator) and come *"on top of the round's own willpower loss"*. Does a shield
   raised that round also absorb the card's willpower cost, or only the round's loss?
4. **Rune-stone cadence.** §7 says a carrier *"may choose freely which of the two he rolls"*,
   with no cadence. §13 treats it as a choice about *entering* the fight, settled once. Is
   the choice made once per battle, or fresh every battle round? (This decides whether
   DP-RUNESTONE sits at B0 or R3a, and whether the probe-run approach is coherent at all.)
5. **Archer with rune stones.** A rune-stone carrier rolls exactly one large black die. Does
   that mean an archer using rune stones has no stopping decision at all (one die, kept), or
   does his "one at a time" ability interact with the black die in some way we are missing?
6. **When may a hero leave?** §2 says only *"Heroes may leave the fight"*. §2-Simulator
   restricts it to before a round. May a hero also stop mid-round — after seeing his own
   roll, or after seeing the creature's roll but before the loss is applied? (We assume
   pre-round only; please confirm, because a mid-round exit would be strictly stronger.)
7. **Multiple wizards, one die.** With two wizards in the group, after a die lands: in what
   order are they offered the flip, may the second flip the die the first just flipped
   (returning it to its original face for a net cost of two flips), and may both flip
   different dice in the same round? (§6.4-Simulator only says each gets one flip per round.)
8. **Wizard flipping an archer's intermediate die.** May a wizard flip a die the archer has
   just rolled but may still roll past? If he does and the archer rolls on, is the flip
   spent for the round? (§6.4 forces the wizard to decide immediately, which makes this
   unavoidable rather than exotic.)
9. **Flip vs stop, ordering.** After an archer die lands, does the wizard's flip decision
   come before or after the archer's stop decision? Both are "immediate" (§6.3, §6.4), and
   the order changes the information each has. We have provisionally put the flip first
   (R3c), so the archer decides against a possibly-flipped die.
10. **Helm as a permission.** §7 says the hero *"may"* add identical dice. Is there ever a
    reason to decline other than drinking a brew? If not, may the engine resolve the helm
    automatically as a maximum and never yield a decision for it?
11. **Helm and herb.** §7 excludes the helm/brew combination but says nothing about the herb.
    We assume herb (+3) stacks freely on a helm total. Confirm?
12. **Brew with a helm and three-of-a-kind.** §7: a hero who drinks *"falls back on his
    highest single die"*. With 4/3/3 and a helm, drinking gives 2×4 = 8, not 2×6 = 12.
    Confirm that the doubling applies to the highest **single** die, not to the identical-dice
    sum.
13. **Overtime as a decision.** §3 says a hero *"may"* work up to 3 overtime hours;
    §3-Simulator makes it automatic at the start of the round. Should mode C offer the
    overtime hour as a real per-round choice (take it, or withdraw)? And is "paid at the
    start of the round, before the dice" a rule or our policy — could a hero instead decide
    after seeing the round shape?
14. **Hours and knock-out.** Does a hero who is knocked out during a round still consume the
    hour (or overtime hour) for that round?
15. **Hours and withdrawal.** A hero who leaves at R1a before the round: does he pay the hour
    for the round he did not fight? (§2: *"Every participating hero pays one hour for the
    round"* — but he stopped participating first.)
16. **Card 1 strength allocation.** §12.2 says only *"the hero group loses 2 strength points
    in total"*. Confirm that the distribution is genuinely free for the players (so
    "strongest first" is our policy, not a rule).
17. **Card 1 willpower gain.** §12.2 says *"the hero group gains willpower points"*. May the
    gain be **split** across several heroes, or must it all go to one? (§12.2-Simulator gives
    it all to one, which is a policy choice only if splitting is legal.)
18. **Card 3, "up to 2".** May the group **decline** a refill (e.g. to keep a brew half-full
    for a later card)? And does a refill require a *half-filled* brew, or could an empty one
    be refilled — §12.4-Simulator's "full and empty brews are left alone" is stated as policy.
19. **Card 3 raise.** Is the choice of which hero is raised to 14 (or 10) free for the
    players, and may they decline it entirely?
20. **Card 5 lose, "keep anyone from reaching 0".** §12.6's wording assumes a strength floor
    of 0, but §5's track floors at 1 and the user has settled that heroes cannot die. Should
    we read the clause as *"split to keep anyone from reaching 1"*, or is it simply dead text
    and the loss is taken 2-from-the-strongest with a floor of 1 (which is what
    §12.6-Simulator does)?
21. **Card timing and standing heroes.** §12.1-Simulator puts *"the card is turned over after
    the round has been settled"* and *"only heroes still standing"* inside a `Simulator`
    block, which by the document's own convention makes them our choices. Should they be
    promoted to rules-level facts, or do you want them treated as assumptions we could
    revisit?
22. **Unsatisfiable card effects.** What happens when neither branch of a card can be carried
    out — e.g. card 2 win with no hero at ≥ 5 willpower *and* a group that cannot absorb 6
    without someone hitting 0? Does the card do as much as it can, or nothing?
23. **Can a dragon card knock a hero out?** The policies are all built to avoid it
    (§12.3, §12.6-Simulator). Is "cards never knock out" a rule, or just a good policy —
    i.e. if a card *would* take a hero to 0, does §4 fire in full (leaves the battle,
    −1 strength, cannot rejoin)?
24. **Mode C and the declined options.** Should mode C offer DP-CARD2-DL option (a) (give up
    an item) and DP-CARD4-EXCHANGE (trade an item for 2 strength)? Both are real rules
    options that §14 puts out of scope only because the auto-policy cannot judge them. If
    yes, the battle state needs items that can leave permanently mid-battle — which modes A
    and B never exercise.
25. **Allies.** §5-Simulator says the allies' 4 strength points come *on top of* the hero's
    14. May a single hero travel with **both** Prince Thorald and the shield dwarves (+8)?
    May two heroes in the same group each have the same ally? (§8 says only that each adds
    4 to *"the hero they travel with"*.)
26. **Item uses across a battle.** Confirm that brew, herb and shield uses are per **battle**
    (not per day), that nothing replenishes them except a card 3 win for brews, and that
    §7's *"Items may not change hands during a fight"* means the engine never needs a
    transfer decision point.
27. **Random tie-breaks and the seed.** Several policies break ties *"at random"* (§12.2,
    §12.3, §12.4-Simulator). Confirm these draws come from the same seeded PRNG as the dice
    and are recorded in the decision log, so a battle replays identically.
28. **The safety limit.** §1-Simulator aborts a fight after 10 000 rounds. With the hour and
    overtime limits in §3, can a battle even reach that many rounds? If not, should the
    limit exist at all, and what outcome does it report if it fires?
