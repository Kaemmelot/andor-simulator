# Rewrite GAME_RULES.md as an implementation-independent document

Type: task
Status: resolved
Blocked by: 01, 15, 16, 13
Assignee: claude

## Question

Nothing to decide — mechanical work that unblocks every later ticket, because `GAME_RULES.md` is the rules authority for this map and currently describes a *different* program.

Rewrite it so it contains only (a) the rules of the game and (b) guidance on how any simulator can model them. Specifically:

- Remove every concrete path (`andor_sim/battle.py`, `expectations.py`, `dragon.py`), every CLI flag (`--hero`, `--creature`, `items=`, `--items-policy`, `--shield-threshold`, `--players`, `--no-dragon-cards`, `retreat=`, `hours=`, `wp=`, `str=`), and every constant named after that implementation (`SAFETY_ROUND_LIMIT`).
- Rephrase each **Simulator** section as a *policy assumption a simulator must choose*, stating the choice and its rationale without implying a particular program made it. Where the audit found that a section is a policy rather than a rule, label it so.
- Keep the rules content itself unchanged — it is assumed correct.
- Fold in the clarifications settled during charting: heroes cannot rejoin a fight, and a hero cannot die because strength floors at 1.
- Fold in whatever the audit surfaced as a gap, or mark it clearly as open.

Answer records what changed and anything the rewrite exposed.

## From the round-mechanics adjudication

[`15`](15-round-mechanics-adjudication.md) found that "the rules content itself is assumed correct"
does **not** hold as written. Four fixes to the rules body are owed before that premise is true again;
make them as part of this rewrite and mark each as a correction, not a policy relabelling:

1. **§7 shield timing** — the shield does *not* belong in "brew, herb and shield have to be used
   immediately after the hero's own roll, before the creature rolls". Brew and herb keep that timing;
   the **shield is reactive**, raised after the round once the willpower loss is known. Add its second
   use — blocking certain dragon-card effects, declared when the effect executes, one job per use —
   with the per-effect content from [`16`](16-shield-vs-dragon-cards.md).
2. **§7 herb row** — `Medicinal herb | +3 on his value | 2` is wrong on all three counts. There are
   **three herb tokens** — one +3 and two +4 — each usable **once**, and the bonus is added to the
   hero's **strength**, not to his die value. At most one herb per hero per round.
3. **§13-Simulator** — "the only decision that is made with hindsight is the rune stone choice" is
   wrong on both halves. The rune-stone choice is made **per round, blind**; the **shield** is the one
   hindsight decision. Delete §7-Simulator's rune-stone probe-run paragraph with it.
4. **§6.4-Simulator** — "several wizards in one group each get one flip per round" is unreachable:
   each of the four base heroes appears at most once, so there is never more than one wizard.

Also fold in the rulings [`15`](15-round-mechanics-adjudication.md) made where the rules were merely
silent or ambiguous, marking each **rule** or **policy** as that ticket does: the shield protects only
the raising hero; overtime timing is a rule, not policy; the hour is paid at the start of the round and
not refunded on knock-out; a hero who leaves pre-round pays no hour; leaving is pre-round only (policy);
the archer's stop decision precedes the wizard's flip; the wizard may flip any one of a hero's rolled
dice; the 1–14 strength track caps only *permanent* strength, with ally and herb bonuses on top.

## From the domain model

[`07`](07-domain-model-and-config.md) found a **fifth error** in the rules body and two `Simulator`
updates:

- **The ally is a group bonus.** Prince Thorald and the shield dwarves each add 4 strength points to
  the **group's collective battle value**, not to the hero they travel with (ruled by the user).
  Two passages are therefore wrong: §5-Simulator's *"the 4 strength points … come on top of the
  hero's 14"* (there is no hero cap for them to sit on top of — and note
  [`01`](01-decision-point-catalogue.md) had flagged this as one of the eight **mislabelled rules
  facts**, so it is a rules fact *and* wrong), and §12.2-Simulator's *"'strongest' counts Prince
  Thorald and the shield dwarves"*, which is now dead text: on dragon card 1 "strongest" is simply
  the highest strength track.
- **The safety round limit is 20**, not 10 000 (§1-Simulator). A legitimate battle cannot exceed
  ~10 rounds; hitting the limit yields the **aborted** outcome.
- **An off-display creature strength is a warning, not a refusal** (§9-Simulator). Custom creatures
  and unmodelled legend variants are real.

One rules fact the document never states and should: **carrying an item that is inert for its bearer
is legal** — an archer may hold a helm — because items pass between heroes outside a fight.

## Two further corrections, from the auto-policy

[`04`](04-auto-policy.md) overturned two `Simulator` policies, on top of the five errors already owed:

6. **§6.3-Simulator — the archer's stopping rule is wrong.** "Stop as soon as a die reaches the expected
   value of the die being rolled" ignores the dice remaining. Replace with exact optimal stopping:
   expected values `3.50 / 4.25 / 4.67 / 4.94 / 5.13` for 1–5 dice still to roll, i.e. keep at ≥ 4 with
   one die left and ≥ 5 otherwise.
7. **§7-Simulator — the rune-stone probe run is pointless, not merely dead.**
   [`15`](15-round-mechanics-adjudication.md) already killed it by making the choice per round;
   `04` showed by enumeration that **no row a hero can field reaches the black die's 8.667** (best is a
   helm warrior at 7.53; the 8.75 five-dice row belongs to the archer, whom §7 bars from the helm). State
   the comparison, not a probe.

## A sixth error and the missing §12 rules, from the shield ruling

[`16`](16-shield-vs-dragon-cards.md) found the sixth and largest error in the rules body, and supplies
the §12 content this rewrite was waiting on.

8. **§12 — a dragon fight costs no round willpower.** The user ruled that §1 step 4 does **not** apply
   in a dragon fight, to either side: the round's outcome selects a card section instead of a willpower
   loss, and the removed card *is* the dragon's life. State this in §12's body, and **strike** two
   passages of §12.1-Simulator that assume otherwise — *"so anything it hands out or takes comes on top
   of the round's own willpower loss"*, and *"A hero the dragon has just taken to 0 willpower points is
   out of the group"* together with its "only heroes still standing" clause, which is dead text once the
   dragon cannot knock anyone out. Note in passing that this makes the *difference* between the battle
   values unused in a dragon fight; only its sign matters.

**§7's shield row** needs more than correction 1's timing fix. The shield is **two usages of one item**
and the table's single line cannot carry both:

- **In a battle round** — prevents the round's willpower loss, for **the raising hero only**, one
  charge per hero, each hero deciding independently. (Correction 1's reactive timing applies here.)
- **Against a dragon card** — cancels the **whole effect for the whole group**, and only **one hero may
  spend one charge** per round. Any hero who took part in the round may raise it, victim or not.

**New §12 rules text** (currently absent entirely):

- The shield can block **any loss a card inflicts**, willpower or strength: card 1's win section, all
  three of card 2, and all three of card 5 — 7 of the 15 effect-slots. Gains, the raise-to-14/10
  effects and the brew refill are not losses; card 4's exchange is an *offer*, so there is nothing to
  block.
- Blocking **cancels the section outright**. No partial block, no per-hero exemption, and a shielded
  single-hero effect does **not** re-target onto another hero.
- A shielded effect does **not** change the card's fate: it is still removed on a hero win and still
  goes to the bottom on a draw or a loss, and the dragon still loses that life.
- The decision is made with the card **face up** and the section known, which is not the hindsight §13
  forbids.

Note that corrections 1 and 8 interact: because a dragon fight has no round willpower loss, the
battle-round usage never arises there, and the two usages can never compete for the same charge.

## §12's card contents, from the dragon ruling

[`13`](13-dragon.md) settled what the cards *do*, and in doing so found that most of §12's `Simulator`
blocks are policy dressed as rules, plus three more passages that are dead text. Nothing here is a
seventh error in the rules **body**; §12.2–§12.6's rules text stands as written, apart from correction
12 below.

9. **Strike three more `Simulator` passages.** §12.1-Simulator's `--no-dragon-cards` bullet (the cards
   can never be switched off — a dragon fight without them makes no sense and is not modelled), its
   *"if the dragon is given a number of lives other than 5 (`wp=N`), the stack is cut down or filled up
   with further shuffled copies"* (there are always five cards and five lives at battle start, and the
   stack is always a subset of distinct cards, never a multiset), and all four *"ties are broken at
   random"* clauses (the auto-policy draws no randomness at all; ties break by hero order).

10. **§12's allocation rules are policy, not rules.** *"One at a time from the strongest hero"*,
    *"all to the hero with the least willpower"*, *"never the wizard"*, *"the hero with the least
    willpower who still has at least 5"* — every one of these is a simulator's choice. The **rule** is
    that any group-wide strength or willpower change may be **split freely** across participating
    heroes. State that in §12's body and relabel the `Simulator` blocks accordingly. Two rules-level
    facts go with it: the effect is applied as far as the group can absorb it and the **remainder is
    discarded**; and where a section offers **two branches**, a branch is available only if it can be
    carried out **in full**, so an unavailable branch **forces** the other rather than shrinking. That
    last rule bites only on card 2's draw/lose section (item *or* 2 strength).

11. **A card can knock a hero out — and only on a round the heroes won.** §12.3-Simulator's *"so nobody
    is knocked out by the card"* is a consequence of its choice of hero, not a rule. Reaching 0
    willpower is always a knock-out. Combined with correction 8, this makes cards the *only* knock-out
    risk in a dragon fight, arriving on the rounds the heroes **win** — counter-intuitive enough that
    §12 should say it outright.

12. **§12.2's 4/3/2 gain must not be stated as a lookup on player count.** The rules may keep the
    table, but should present the figure as a value fixed when the fight is set up, not one read during
    it — a simulator's battle state never needs to know how many people are playing.

Two more `Simulator` clauses are dead text for reasons already recorded elsewhere: §12.2's *"'strongest'
counts Prince Thorald and the shield dwarves"* (correction 5 — the ally is a group bonus), and §12.6's
*"split over several heroes if that is needed to keep anyone from reaching 0"* (the strength floor is 1,
so "reaching 0" is unreachable; do **not** rewrite it as "reaching 1", which would wrongly forbid taking
a hero *to* 1).

## Answer

`GAME_RULES.md` is rewritten: 446 lines → 869, and it is now the authority the map assumed it was.
The premise "the rules content is assumed correct" **holds again** — all eight corrections owed by
[`15`](15-round-mechanics-adjudication.md), [`07`](07-domain-model-and-config.md),
[`04`](04-auto-policy.md), [`16`](16-shield-vs-dragon-cards.md) and [`13`](13-dragon.md) are made, and
each is marked **[correction]** in place and listed in a new appendix.

### What the document is now

- **Every `Simulator` heading is gone.** Each section carries a **Modelling** subsection whose bullets
  are tagged **Policy** (a genuine choice, stated as a default any simulator must make and disclose),
  **Consequence** (follows from the rules, not tunable) or **Scope** (deliberately not modelled). The
  three-way split is exactly [`01`](01-decision-point-catalogue.md) §4's, with its **mislabelled
  rules facts** moved into the rules body where they belong and its CLI trivia deleted outright.
- **No implementation survives**: no file paths, no flags (`--hero`, `--items-policy`,
  `--shield-threshold`, `--players`, `--no-dragon-cards`, `retreat=`, `hours=`, `wp=`, `str=`,
  `items=`, `shield=N`), no `SAFETY_ROUND_LIMIT`. Where a knob is real it is named in prose
  ("a **brew threshold**, default 3") and collected in a closing appendix, *What a simulator must
  choose*, split into settings worth exposing and assumptions to state rather than tune.
- **A new §1.1, "The sequence within a round"** — the nine-step order the whole map has been working
  against, written as rules text because §13's immediacy rule is what forces it. This is the one place
  the rewrite adds structure rather than fixing wording: the old document stated the timing rules
  scattered across §1, §3, §6.3, §6.4, §7 and §12.1 and never in one order.
- **A new §7.1, "The shield"**, carrying the two-usages table from
  [`16`](16-shield-vs-dragon-cards.md) — the single table row could not hold both.
- **§12 roughly doubles.** New rules text for the card block (which sections, cancel-outright, one
  hero one charge, who may raise, the card's fate unchanged), the card-resolution sequence, and
  *How a card's effect is applied* — free split, discard the remainder, the forced branch, the
  floors. The per-card `Simulator` blocks become per-card **Policy** bullets, and each one now says
  what a human deciding instead may do.

### The corrections, all eight

Numbered as in the appendix: shield timing (1), the three herb tokens on strength (2), the hindsight
claim (3), "several wizards" (4), the ally as a group bonus (5), the archer's optimal-stopping table
(6), the rune-stone comparison in place of the probe run (7), and **no round willpower in a dragon
fight** (8). Struck as dead text rather than corrected: the "on top of the round's own willpower
loss" clause, "only heroes still standing", the cards-off switch, the stack cut/fill for a life count
≠ 5, the four "ties are broken at random" clauses, "'strongest' counts Prince Thorald and the shield
dwarves", and card 5's "keep anyone from reaching 0".

Also folded in as rules text, from rulings the tickets made where the document was merely silent: no
rejoining and the floor of 1 (§2, §4); the hour paid at round start, not refunded, not owed by a hero
who left (§3); the 1–14 track capping **permanent** strength only, with ally and herb on top (§5);
each base hero at most once (§6); helm/brew mutual exclusion with the 4/3/3 worked example and the
proof that declining both is dominated (§7); the rune stone as a per-round blind choice, and a
rune-stone archer having no stop decision (§6.3, §7); **carrying an inert item is legal** (§7); item
uses being per battle with card 3 the only refill (§7); a card **can** knock a hero out, on a round
the heroes won (§4, §12); and card 1's 4/3/2 gain stated as a setup value rather than a lookup on
player count (§12.2).

### What the rewrite exposed

Three things, none of them a new decision:

1. **The dragon-fight correction reaches §1, not only §12.** Error 8 was written as a §12 fix, but §1
   step 4 is where the willpower loss is stated, so the exception has to be declared there and
   cross-referenced from §12. A reader who only ever opens §1 must not come away believing the
   difference is applied.
2. **"Not modelled" (§14) had to be rewritten, not trimmed.** Removing the two traded-away card
   options leaves a section that reads as though those options simply do not exist; it now says
   explicitly that an automatic policy declines them, that a human is offered them, and that card 2's
   item branch can be **forced** — the case [`13`](13-dragon.md) found after
   [`14`](14-assemble-spec.md)'s scope was already drawn.
3. **The policy inventory is longer than any one ticket saw.** Collecting every **Policy** bullet
   produced six exposed settings and eight fixed-but-stated assumptions. The count is the argument for
   [`10`](10-ui-layout-prototype.md)'s ~30 help modals: the app has to explain roughly that many
   choices it makes on the user's behalf, and the spec should carry this list as the checklist for
   them.

No question in [`research/decision-points.md`](../research/decision-points.md) §5 is left unanswered
in the document, and nothing is marked open: Q25's ally question is settled by §8 (at most one of
each, group bonus), Q26 by §7's per-battle item uses, Q27 by hero-order tie-breaks, Q28 by §1's
round limit of 20 reporting **aborted**.

The document remains internal — a header line now says so, per [`13`](13-dragon.md)'s copyright
direction — so nothing in it constrains what the app may display.

### Routed out of this ticket

- **The map** — Notes' "the premise holds again once *Rewrite GAME_RULES.md* has made those
  corrections" is now simply true; the override clause is dropped.
- [`14`](14-assemble-spec.md) — unblocked as far as this ticket goes, and inherits the policy
  inventory as the source list for the spec's assumptions section.
