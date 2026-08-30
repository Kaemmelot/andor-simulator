# Mode C: step-by-step battle execution

Type: grilling
Status: resolved
Blocked by: 01, 03, 10
Assignee: claude

## Question

How does a human actually play a battle through this app, one decision at a time?

Mode C replaces the physical battle procedure at the table, so it has to be *faster* than rolling real dice or nobody will use it. Settle:

- **The step granularity.** The brief says single steps *or* multiple at once. What is a step — one hero's roll, one decision, one full round? What does "multiple steps at once" mean when a decision point sits in the middle of them, and does it stop there automatically?
- **How each decision point is presented.** The archer's roll-again-or-stop is a two-button moment repeated up to five times; the wizard's flip must be offered immediately after a die lands and before the next hero rolls; brew, herb and shield come after the hero's own roll and before the creature rolls. What does the screen show at each, and what does it tell the user about the odds without deciding for them?
- **Advice without coercion.** Should the auto-policy's recommendation be shown alongside the human's choice ("the policy would drink the brew here")? It is the app's best feature or its most annoying one.
- **Switching to mode B mid-fight and back**, which the shared live state makes possible — what the user sees when they hand the wheel to the auto-policy for a few rounds.
- **The battle log** — what the user reads back afterwards, and how the decision log renders as something human-legible.
- **Correcting mistakes.** Charting settled that there is no undo; a user returns to a saved history entry instead. Test that against the real failure mode — a mis-tapped die three steps ago, with nothing saved since. Does that hold, or does a bounded auto-snapshot ring need to exist after all?
- **Dice.** Does the app roll, or does the user roll physical dice and enter the results? The brief implies the app rolls, but a table with real dice in hand may want to enter them, and that changes the seeded-PRNG story.

## From the engine architecture

[`03`](03-engine-architecture.md) added mode-C scope the layout must carry:

- **Manual dice entry.** A per-battle **"enter dice manually"** toggle, default off, mode C only.
  While on, *every individual* die — hero and creature alike — suspends with the simulator's own
  roll pre-filled as the default, which the user accepts or overwrites. Per-die, not per-hero,
  because the archer stops between dice. Design the entry affordance for speed: this fires roughly
  15 times a round and is the mode's inner loop.
- **The live battle value.** While the user is typing die values, the hero's or creature's resulting
  attack value must update **live**. The engine exposes a "battle value so far" for this; the ticket
  decides where it sits and how a partially-resolved round reads.
- **Step back a round.** The engine keeps a plain snapshot of every round boundary, so rewinding is
  available for free. Whether mode B and C get a visible button, and what it does to the decision
  log, is this ticket's call — the engine imposes nothing.
- **Mid-battle state editing.** The engine holds no invariants outside the state object: willpower,
  strength, item uses and hours are all legitimately editable mid-fight, each landing as a config
  event in the log. Which of those get UI is decided here.

## From the auto-policy

[`04`](04-auto-policy.md) hands this ticket two **advisories** (see `CONTEXT.md`), both added by the
user, both **opt-in** and off by default:

1. **The wizard-flip hint**, at `DP-WIZARD-FLIP`. The flip is the one decision whose cost is invisible —
   declining spends nothing, so the mistake never announces itself. The hint states the gain the
   auto-policy's threshold demands at this moment (the best gain still expected from the remaining flip
   opportunities this round).
2. **The projected battle value**, displayed live so a human can judge an item use or a retreat: the
   group's strength plus resolved die values plus the *exact expected* die value of every hero still to
   roll, against the creature's expected value. This is the **same arithmetic the `auto` items policy
   runs** — mode C surfaces the policy's own numbers rather than computing its own.

Consequence for the layout: this sits alongside [`03`](03-engine-architecture.md)'s running battle value
(what is on the table *now*) — two numbers that are easy to confuse, and the UI must not.

Consequence for module boundaries: `expectations` and the projection must be callable from the **main
thread**, not only inside the worker.

Also settled by `04` and relevant here: in mode C every policy knob (`retreatThreshold`, `itemsPolicy`,
`shieldThreshold`, `brewThreshold`, the item locks) is **inert and hidden** — the human is the policy.

## Answer

Five grilling rounds with the user, 2026-08-29/30. The ticket asked how a human drives a battle one
decision at a time; the answer is that in **play** the app does not drive at all. It **records and
adjudicates** a round the table has partly or wholly already played.

### 1. The posture, and what it costs

The device is a **mix of one operator and pass-the-phone**: usually one person holds it and enters
what each player decided, sometimes it moves to whoever is rolling. Two consequences run through
everything below. Every prompt **names the hero it belongs to** — the operator is answering for four
heroes and cannot be assumed to know whose turn the screen means. And the app **cannot insist on
being asked first**: the table decides, then tells the app, in whatever order it comes out.

### 2. Play does not drive the round — the round sheet

The design's centre. `Next step` is not a prompt with two buttons; it is **the current round, in
full, editable** — the **round sheet** (`CONTEXT.md`):

```
Round 3                                    [ Game values | Next step ]

Warrior      ⚄ 5  ⚂ 3            = 8      strength 6      [items ▾]
Archer       ⚀ 1  ⚄ 5  · stopped = 6      strength 4      [items ▾]
Dwarf        — rolling next —
Wizard       …
Creature     …
                          heroes 14 · creature —
```

A **head** (§5), one row per participating hero, the **creature as the last row**, a **foot**
carrying the battle value. Every landed die is tap-to-edit, every item row reachable in place, the
current row highlighted.

The rejected alternative was a **strict prompt queue** — one question on screen in rules order, the
resolved part shown as a summary. It loses because in this posture the operator transcribes four
players' decisions in the order they are shouted, and a queue fights that.

**The user's governing ruling**: the user must be able to see the dice and *then* decide to overwrite
them or spend items, **even where the rules require the item to be committed before the roll**. The
result is fully editable until it is applied.

### 3. Replay is what makes that legal

The mechanism, and a genuine addition to
[`03`](03-engine-architecture.md): a round is **recomputed from its round-start snapshot plus its
ordered answers** whenever one of them changes. Nothing is mutated in place, so nothing has to be
un-rolled.

- The snapshot is already there — `03` made round-boundary snapshots free and
  [`08`](08-persistence.md) already persists **all** of them untrimmed.
- Recomputation is deterministic, so the PRNG stream stays aligned.
- The visible payoff is the **rune stone**: [`15`](15-round-mechanics-adjudication.md) made that
  choice **per round**, so tapping "roll the black die instead" on the dwarf's row *after* his three
  d6 have landed simply recomputes his row with one large black die. A retroactive archer stop
  likewise makes his later dice cease to exist rather than needing to be withdrawn.

### 4. The step unit is a participant row

Charting asked whether a step is a die, a decision or a round. The rule settled first was
**"advance until something needs you"** — which, with the die train off and no archer in the group,
resolves an entire round on one tap. The user rejected that: nobody at a table can follow it.

**`Next` resolves one participant.** The current hero's dice land, the highlight moves down, the
creature is the last row, and the round ends on **Apply**. The original rule survives as the
*reason*: in play, **every participant is a decision**, because each one may want an item, a flip or
a rune stone before you move on.

Blocking moments, therefore, are exactly: **after every row**; the archer's *roll again / stop*
inside his row (he blocks even with the train off, because his next die does not exist until he says
so); **every die when the die train waits**; and **Apply**.

Everything else is an **affordance on a row**, tappable whenever: the brew, each herb token, the
shield, the wizard's flip (tap a landed die → flip; the sheet marks the flip spent for the round),
the rune-stone choice, and the dragon card's option. This closes the map's *"Mode-C affordances for
the labelled assumptions"* fog with a general rule rather than a case list: **every decision point is
a row affordance; the two blocking moments are the row boundary and Apply.**

Play is deliberately **slower per tap than autopilot**. That is the mode's point — it mirrors the
table's own pace, one player at a time.

### 5. The head of the sheet

A **one-line summary** — `Round 3 · 4 heroes · 1 hour each` — that expands on tap, and auto-expands
only when it has something to say (a hero at 0 effective willpower, overtime being charged). It
holds:

- **The round number**, editable — this is [`10`](10-ui-layout-prototype.md)'s first routed setter,
  for a table that ran ahead of the app.
- **Who is taking part**, with the leave / retreat action per hero. Kept expandable rather than shown
  only pre-round, because in this posture a hero's departure is often learned *after* rolling starts.
- **Hours and overtime** paid this round, and each hero's **temporary modifier**.
- **The die train's waiting toggle** (§7) — a property of how *this* table is playing tonight, not a
  global preference, so it lives here and not in Settings.

[`10`](10-ui-layout-prototype.md)'s second routed setter, **which hero rolls next**, needs no UI at
all: **tapping a hero's row makes it the current row**, which is the same gesture as starting die
entry at an arbitrary position.

### 6. Where play lives in the layout

Not a fifth panel and not a takeover. The **rail gains a two-way switch in play and autopilot**:

```
[ Game values | Next step ]
```

*Game values* is the app as [`10`](10-ui-layout-prototype.md) designed it — the two selector rows and
one open panel. *Next step* replaces the panel area with the round sheet. Mid-battle edits to
willpower, strength, hours or an item's remaining uses are therefore made where they always were, in
the hero panel, one tap away.

Deliberately rejected: mirroring the pending prompt into the rail so it is answerable from any panel.
The switch makes the two views exclusive on purpose — you are either playing or editing.

### 7. The die train

The entry affordance, and the mode's inner loop (~15 dice a round). The dice of the current row are
stepped one at a time, the current one highlighted, its **legal faces offered as chips**:

- a **d6** gets six chips;
- the **large black die** gets **four** — `6, 8, 10, 12` — because its faces are `6, 6, 8, 10, 10, 12`.

**Number keys map to chip position**, so `1`–`6` on a d6 and `1`–`4` on a black die: one finger habit
for both. A **skip** keeps the drawn value; tapping any die starts the train from there.

**The per-battle toggle from [`03`](03-engine-architecture.md) survives, redefined.** Since every die
on the sheet is editable anyway, it no longer controls *whether* you may override — it controls
whether the train **waits**. Off: the app rolls the row and moves on, overwrite if you notice. On:
the sheet stops on every die with the drawn value pre-filled and waits for accept-or-type. That is
the real difference between a table with dice in hand — which wants the app to wait, or the sheet
races ahead of the physical dice — and a table without, which never wants fifteen confirmations.
**Overriding needs no arming in either case.**

### 8. Overrides and config events

Generalised from the dice at the user's request — the goal is that *a real board game can be entered
into the app exactly as it is played on the board*. `CONTEXT.md`'s **Die override** becomes
**Override**:

> **Anything the application draws at random, the table may replace.** Exactly two things are drawn:
> **every individual die**, and **every card draw**. The app draws regardless, so the seed still
> describes the battle.

A drawn **dragon card** is therefore a row on the sheet with a *different card* picker beside its
option choice, and swapping it replays exactly as a retyped die does. What the stack contains, what
each card does, and whether a played card is removed belong to [`13`](13-dragon.md) and
[`16`](16-shield-vs-dragon-cards.md); this ticket rules only the shape.

Everything else the table wants to change is a **config event** — and the user corrected the
glossary here: **using an item is not a config event.** Drinking the brew is `DP-BREW`, a decision
point; setting the brew back to two halves is a config event. `CONTEXT.md`'s entry conflated the two
and has been amended.

**A mid-round config event is replayed in position** (§3): it sits in the round's sequence at the
point it was made, so dice already rolled stand and the new value governs from there. The retroactive
reading — "we misread his board, that value was wrong all along" — needs no second mechanism: **step
back a round**, fix it in the head, replay. Asking which of the two was meant, on every edit, was
rejected.

### 9. Assistance without enforcement

The rules require the brew and the herb to be committed before the dice land (§13);
[`15`](15-round-mechanics-adjudication.md) ruled only the **shield** reactive. §2 lets you drink the
brew after seeing all five archer dice, which the rules do not.

The app **remarks, and does not enforce**. A **notes-row remark** on the sheet — the pattern
[`10`](10-ui-layout-prototype.md) established for inert items — states *"by the rules the brew is
drunk before the dice"*, blocks nothing, and needs no dismissal. Silence was rejected as quietly
turning the app into a way to cheat without knowing it; a confirm dialog was rejected as punishing
the mode's whole premise.

This creates a **third category of remark**, beside `validate()`'s error and warning: a **rules
remark**, produced by the play surface about an *action*, not by validation about a *state*. It stays
out of `validate()` entirely.

### 10. The two battle values, and the advisories

`CONTEXT.md` warns that the **battle value** (what is on the table now) and the **projected battle
value** (what it is expected to come to) are easy to confuse. **They are never shown side by side.**

- The foot **always** carries the committed line, counting only what has landed:
  `heroes 14 · creature —`. This is [`03`](03-engine-architecture.md)'s live running value, updating
  as you type.
- With the **projected** advisory on, a **visually subordinate second line** appears beneath it:
  `expected to reach 24 · creature expected 21`. The word *expected* and the subordinate position are
  the entire distinction — and with the advisory off, the confusion cannot arise, because only one
  number exists.

The **wizard-flip hint** belongs nowhere near the foot: it concerns one die, so it renders **on the
flip affordance itself**, which carries the gain the policy's threshold demands at that moment and is
silent when the advisory is off.

### 11. Win chance stays live in play — a user overturn

The recommendation was to make the rail's win chance a **third opt-in advisory**, on the argument
that a number recomputing beside a decision nudges exactly as the other two do, and that
[`04`](04-auto-policy.md) had already fixed *opt-in, off by default* as the rule for that category.

**Overturned.** The rail behaves **identically in all three modes**: win chance is always live in
play, recomputed on every die entered and every item spent, because watching it move is what the user
wants to see. It is therefore **not an advisory** — there remain exactly two of those.

The machinery exists ([`05`](05-worker-protocol.md): debounced, superseded results left visibly
stale, one run in flight), and play takes **no special tuning** — same fight count, same auto-run
delay. Neither a smaller default for play (guessing before measuring) nor running once per row
(contradicts the ruling) was taken.

Two consequences to carry forward:

- **[`17`](17-performance-budget.md) gains a workload it did not have**: *a full run restarted on
  every keystroke, on a phone, while a sheet re-renders* — roughly 15 restarts a round at 10 000
  fights. If it proves too slow the lever is the fight-count setting that already exists.
- **[`05`](05-worker-protocol.md)'s held run seed matters more here than anywhere else.** Without
  common random numbers, watching win chance across a round would be watching ±1 pp of sampling noise
  and reading meaning into it.

### 12. Correcting mistakes — the ring already exists

Within a round the sheet is fully editable, so the ticket's worried case ("a mis-tapped die three
steps ago, nothing saved since") **dissolves**: you tap the die and retype it.

Across the boundary, **Step back a round**, in play and autopilot, **unbounded**. It restores the
previous round-boundary snapshot and reopens that round's sheet; the log records the rewind rather
than erasing the round. It costs nothing to build — the engine snapshots every boundary and
[`08`](08-persistence.md) persists them all — and any bound would be arbitrary.

**No bounded auto-snapshot ring is needed. The round snapshots are the ring**, which answers the
charting question outright. Direct editing survives as the honest repair for a mistake noticed five
rounds later, when re-fighting the intervening rounds would be worse than patching the numbers.

### 13. Handing the wheel to the auto-policy

The **mode toggle** is the whole mechanism — no play-local "let the policy take this round" button,
which would duplicate the policy's authority in two places. **Autopilot gains** *Advance one round*
and *Advance to the end*, sitting where play's `Next` sits.

**Autopilot uses the same round sheet**, filled in by the policy instead of by the user, every
affordance inert, each answered row noting that the policy chose it. Handing over therefore changes
nothing on screen except who fills in the rows, "what did it do while I wasn't deciding" is
answerable without leaving the mode, and the mode switch is genuinely just *who answers* — which is
what `CONTEXT.md` already claims autopilot is.

### 14. The battle log is the sheets

No second rendering. **An applied round freezes into exactly the sheet you were looking at**,
read-only, collapsed to a one-line result (`Round 3 — heroes 24, dragon 21, dragon loses a life`) and
expandable to the full sheet. Config events and rewinds render as marginal lines inside the round they
happened in. It lives **below the current sheet, in the same scroll**, so the fight reads downward as
one document.

A separate narrative rendering was rejected: it is a second presentation of the same data to build,
translate and keep in step, and the sheet is already legible because the user learned it by playing.
One set of German strings rather than two.

### 15. The end of a fight

The sheet is replaced by an **outcome block** at the foot of the log: what happened, each hero's final
willpower and strength, hours and overtime spent. It must show the aftermath **as an aftermath** — a
knocked-out hero restored to 3 willpower and down a strength point, not silently applied and
presented as numbers nobody recognises.

Two user rulings on the save:

- **The battle is autosaved the moment it ends**, so a finished fight cannot be lost by not saving it.
  This is a **second autosave trigger** for [`08`](08-persistence.md), which had only adoption; it
  takes the same `origin: 'auto'` and the same `AUTOSAVE_KEEP` ring.
- **The name field is not focused.** On a phone, focusing it opens the keyboard and hides the outcome
  the user came to read. The primary action is a **button** — *Name this fight* — which promotes the
  existing autosave to a named entry rather than writing a second one, keeping
  [`08`](08-persistence.md)'s "naming is the keep-this gesture" intact.

### 16. Glossary changes made

- **Die override** → **Override**, covering dice *and* card draws.
- **Config event** amended: an item's *remaining uses* is a config event; *using* the item is a
  decision point.
- **Die train**, **Round sheet** and **Replay** added.

### Routed onward

- **[`13`](13-dragon.md)**: the card row's shape is settled (drawn card + *different card* picker +
  option choice, override-and-replay); the stack's contents are its call.
- **[`17`](17-performance-budget.md)**: the per-keystroke run workload of §11.
- **[`08`](08-persistence.md)**: the end-of-fight autosave trigger of §15.
- **[`03`](03-engine-architecture.md)**: within-round replay from the round-start snapshot, and
  positioned config events, are now requirements rather than options.
- **Accessibility** (map fog): the die train supplies its own keyboard model — chip-position number
  keys, a skip key — which is a real contribution to the track-and-roster keyboard question, not a
  replacement for it.
