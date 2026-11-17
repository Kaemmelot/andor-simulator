# Andor Battle Simulator

A browser-only PWA that simulates and executes battles from the board game *Legends of Andor*. It answers "should we take this fight?" statistically, and can stand in for the physical battle procedure at the table.

## Language

### The fight

**Battle**:
One complete fight between a hero group and a single creature, from its starting state until the creature is defeated, all heroes are knocked out, or every hero has left.
_Avoid_: Combat, encounter, run

**Battle round**:
One exchange within a battle: every participating hero rolls, the creature rolls, and the lower battle value loses the difference in willpower.
_Avoid_: Turn, iteration

**Battle value**:
The number one side brings to a round — strength points plus die value(s). The heroes' is collective; the creature's is its own.
_Avoid_: Score, total, attack

**Projected battle value**:
What the heroes' **battle value** for the current round is expected to come to: the strength already committed plus the die values already rolled plus the *exact expected* die value of every hero still to roll. Compared against the creature's expected battle value, it is the shortfall the **auto-policy** spends items to close, and the same number **play** shows a human deciding whether to spend one. Never a prediction of the creature's actual roll.
_Avoid_: Estimate, forecast, projected score

**Battle state**:
The full snapshot of a battle in progress: each hero's current willpower, strength, remaining item uses, hours and overtime, who is still participating, the creature's current willpower or lives, the round number, and the position of the random sequence. Configuration *is* a battle state — a fresh fight is simply the state where nothing has happened yet.
_Avoid_: Session, context, game state

**Participating hero**:
A hero currently in the battle. A hero who leaves — knocked out, out of hours, or by choice — stops participating and **cannot rejoin**; subsequent rounds are simply fought with one hero fewer.
_Avoid_: Active hero, player

**Benched hero**:
A configured hero who does not take part from the start of the battle. Distinct from a hero who *left*: a benched hero never fought, so no outcome or statistic counts him.
_Avoid_: Inactive hero, non-participating hero

**Knock-out**:
A hero reduced to 0 willpower. He leaves the battle, loses 1 strength point (floored at 1), and is restored to 3 willpower afterwards. Heroes cannot die.
_Avoid_: Death, defeat, KO'd out of the game

**Heroes defeated**:
The battle outcome in which every participating hero has been knocked out. Distinct from a single hero's knock-out.
_Avoid_: Loss, wipe

**Withdrawal**:
The battle outcome in which heroes leave without the creature being defeated and without all of them being knocked out — out of hours, by their own retreat choice, or by starting a round at 0 or less **effective willpower**. That last case is a *leave*, not a knock-out: no hour is paid, no strength point is lost, and the hero is not restored to 3.
_Avoid_: Retreat (that names the *threshold setting*, not the outcome), flee

**Overtime hour**:
One of up to three hours a hero may fight past the seven hours of a day, each costing 2 willpower at the start of the round. It may never take a hero to 0 or below; a hero it would do that to withdraws instead.
_Avoid_: Extra hour, overtime alone, when the hour rather than the rule is meant

**Aborted battle**:
The battle outcome in which the round limit is reached without any of the other three endings — a configuration in which the fight genuinely never resolves. Reported as its own outcome rather than hidden, so an **odds** run can say what share of its fights failed to terminate.
_Avoid_: Timeout, error, infinite loop

### Decisions

**Decision point**:
A moment in a battle where a judgement call must be made that the rules leave to a player — the archer stopping, the wizard flipping a die, drinking a brew, eating a herb, raising a shield, retreating, choosing a rune-stone die, resolving a dragon card. The engine yields these; something answers them. A dragon card yields **once**, and it yields even when nothing is left to choose, because a **dragon fight** always confirms what a card did before applying it.
_Avoid_: Choice hook, callback, event

**Decision provider**:
Whatever answers a decision point. The **auto-policy** answers them from expected-value rules (**odds** and **autopilot**); the **human provider** puts them to the user (**play**).
_Avoid_: Strategy, AI, policy engine

**Auto-policy**:
The set of default answers to decision points used when no human is deciding. It is a choice of this application, never a rule of the game, and every one of its rules is stated explicitly. How freely it spends **depletable item**s is set by the **items policy** — *auto* (spend where the expected gain clears a threshold), *always* (spend wherever it gains anything), or *never*.
_Avoid_: Heuristic, AI, default strategy

**Policy assumption**:
A fixed, untunable rule of the **auto-policy** that the application names out loud so the user knows what the numbers rest on — the archer's stopping table, the greedy allocation in hero order. Contrasted with the policy's settings, which the user can change.
_Avoid_: Hidden heuristic, hard-coded default

**Retreat threshold**:
The per-hero setting at which the **auto-policy** has a hero leave: before any round he would start at or below that willpower, counting the **overtime hour** the round is about to charge. 0 means he fights on until knocked out.
_Avoid_: Retreat (as the outcome, that is **withdrawal**), flee point

**Override**:
A value the user puts in place of one the application drew at random, so a real table can drive the battle. Exactly two things are ever drawn and therefore overridable: **every individual die** of both sides, and **every card draw**. The application draws regardless and the drawn value is pre-filled as the default, so the **seed** still describes the battle whether or not anything was overridden. Available in **play** only. Anything else the table wants to change is not an override but a **config event**.
_Avoid_: Manual roll, dice input, faking the roll; "die override" alone, when a card draw is also meant

**Die train**:
The affordance for overriding dice at speed in **play**: the dice of the current row are stepped through one at a time, the current one highlighted, its legal faces offered as chips — six for a d6, four for the large black die (6, 8, 10, 12) — selectable by tap or by the number key matching the chip's position. A skip keeps the drawn value, and any die can be entered directly to start from there. Whether the train **waits** on every die is the table's choice, set per battle; overriding never needs arming.
_Avoid_: Dice entry mode, manual mode (that names the waiting, not the affordance)

**Config event**:
An entry in the **decision log** recording a change the user made to a **battle state** directly — a **temporary modifier**, an edit to willpower, strength, hours, participation, or an item's *remaining uses* — an edit to the **current values**. An edit to the **starting values** is never a config event; it starts a **new battle**. It is not an answer to a **decision point** and not an **override**: *drinking* the brew is a decision point, *setting it back to two halves* is a config event. The engine never yields for one.
_Avoid_: Decision, action, edit; calling the use of an item a config event

**Allocation**:
How a change that names the hero group rather than a hero is distributed over the **participating hero**s — the strength a **dragon card** takes, the willpower it gives. It is **free**: any split the group likes. Applied as far as the group can absorb it, with the remainder **discarded**; strength stops at 1 without a **knock-out**, willpower stops at 0 with one. In **play** the table chooses it; otherwise the **auto-policy** does.
_Avoid_: Distribution, spreading; assuming a group effect lands on one hero

**Advisory**:
A statement **play** offers alongside a **decision point** — what the **auto-policy** would require here, or the **projected battle value** the choice is being made against. It never decides and never nudges: every advisory is **opt-in**, off until the user asks for it.
_Avoid_: Hint, suggestion, recommendation (those read as the app taking the decision)

**Round sheet**:
The surface on which one **battle round** is resolved: a head carrying the round number, who is taking part, hours and the **temporary modifier**s; one row per participating hero and a last row for the **creature**; a foot carrying the **battle value** so far. Every landed die, every item and every drawn card on it stays editable until the round is applied, so the sheet records a round the table may already have played rather than driving one. It is the surface of both **play** and **autopilot** — they differ only in who fills it in — and an applied sheet freezes unchanged into the **decision log**.
_Avoid_: Round view, turn panel, form

**Blocking moment**:
A point in a **round sheet** at which the application stops and waits for the user, as opposed to a **row affordance**, which may be used whenever but never halts anything. There are exactly four: the boundary between two participant rows, the archer's *roll again or stop*, each die while the **die train** waits, and applying the round. The list is closed, which is what lets it double as a rule about attention — a blocking moment takes the focus, and nothing else ever does.
_Avoid_: Prompt, pause, stop; calling every **decision point** a blocking moment (most are affordances)

**Replay**:
How a **round sheet** stays consistent under editing: the round is recomputed from the round-start snapshot plus its ordered answers every time one of them changes, never mutated in place. It is what lets a hero's rune-stone choice be made *after* his dice have landed — his row is simply recomputed with one large black die. A **config event** made mid-round is replayed **in position**, so it never reaches back to dice already rolled; correcting a value that *was* wrong all along is done by stepping back a round instead.
_Avoid_: Undo, recalculation, rewind (that names stepping back a round)

**Step back**:
Returning a battle to the start of the previous **battle round** and reopening its **round sheet**, in **play** and **autopilot**, as many rounds as the user likes. Mid-round, the first step back returns to the start of the current round instead. A step back is not recorded anywhere: the rounds stepped over are simply gone.
_Avoid_: Undo (that names editing within a round), rewind

**Decision log**:
The ordered record of every decision point in a battle and the answer given, with its rationale. Recorded whether a human or the auto-policy answered, so any battle can be replayed and reviewed.
_Avoid_: Battle log (that is the narrative of rounds), history

### The three modes

**Odds**:
Runs many independent **fights** from the live battle's *starting* configuration — its round-0 snapshot — and reports win chance, per-hero knock-out chance and expected willpower left. Never reports from mid-fight; that is **autopilot**'s job.
_Avoid_: Mode A (the letter is a legacy alias), Monte Carlo mode, batch mode

**Autopilot**:
Advances the **live state** a round at a time with the **auto-policy** answering every decision point, re-reporting the same statistics from the current battle state. Named for who is deciding, not for the stepping — the human steps in **play** too.
_Avoid_: Mode B, step mode, preview mode

**Play**:
The same live battle, but the human answers every decision point. Used to execute the battle instead of playing it on the table.
_Avoid_: Mode C, manual mode, interactive mode

**Starting values**:
The configuration a battle started from — its round-0 snapshot. Once the battle has started, editing them starts a **new battle** from the edited values (the outgoing one becomes an **autosave**); before that, editing them is ordinary setup.
_Avoid_: Config, setup (when the live values are meant), initial state

**Current values**:
The **live state**'s heroes and creature as they stand now, editable once the battle has started. Editing them makes a **config event**; a change of who takes part cannot be made mid-round, only at a round boundary.
_Avoid_: Game values, live config

**Live state**:
The single battle currently in progress, kept after every step so a reload loses nothing. Shared by all three modes: **autopilot** and **play** differ only in the decision provider, and **odds** simulates from its round-0 snapshot. There is only ever one configured battle, which is why switching modes cannot lose what you configured.
_Avoid_: Current game, draft, session

**New battle**:
Replacing the **live state** with the same configuration at round 0 under a freshly drawn **seed**, so the dice differ. The outgoing battle becomes an **autosave** first, so nothing is lost.
_Avoid_: Restart (that suggests the same seed, i.e. the same dice again), reset, fresh fight

**Next battle**:
The **new battle** that follows one that has ended: the heroes start from where the ended battle left them — strength, willpower (a knocked-out hero at 3), hours, overtime and items as used up — taking part as they did at its start, with their **temporary modifier**s cleared. The creature and everything else come from the **starting values**. Offered only once a battle has an outcome; before that, the choice is a **new battle**.
_Avoid_: Continue, rematch (the creature is not carried over)

**History entry**:
A battle state saved out of the live state, carrying a timestamp, an optional name, its **origin**, its mode, its seed, its decision log and **the numbers the app reported at the time**. It is a record of what was *said*, not only of what happened: a later version can recompute the same battle and show the two side by side after a rules correction or a change to the **auto-policy**. Viewing one never overwrites the live state.
_Avoid_: Save, snapshot, log entry

**Origin**:
Whether a **history entry** was saved by the user (*manual*) or written by the application on the user's behalf (*auto*, an **autosave**). It governs only eviction: unnamed autosaves are the sole entries the application may delete by itself.
_Avoid_: Type, kind, source

**Autosave**:
A **history entry** the application writes on the user's behalf, immediately before **adopting** a viewed entry, so the outgoing live state is never lost. Autosaves are kept as a bounded ring and the oldest unnamed ones are evicted; **naming one keeps it forever**, which is the whole of "keep this fight".
_Avoid_: Backup, checkpoint, snapshot (that names a round boundary inside a battle)

**Adopt**:
To make a **history entry** being viewed the new **live state**. It happens on the first act that changes the entry — a step, or an edit — never on merely opening it, and the outgoing live state becomes an **autosave** in the same breath.
_Avoid_: Load, restore, open (those are viewing, which changes nothing)

**Seed**:
The human-facing handle identifying the start of a battle, drawn when the battle is configured and displayed. Distinct from the position of the random sequence, which is where a battle resumes and is kept alongside it.
_Avoid_: Random seed vs. state used interchangeably

**Run**:
One execution of many simulated **fights** from a single starting **battle state**, identified by its **run seed** — what **odds** does, and what **autopilot** does to report the statistics from the live state. At most one run is ever in flight; a change to the state supersedes it rather than queueing behind it. A run started mid-round holds fixed this round's answers and every die already drawn; only what is still to be drawn varies.
_Avoid_: Simulation, batch, job

**Auto-run**:
A **run** triggered by the state changing — a configuration edit, a step in **autopilot**, a keystroke on a **round sheet** — after the auto-run delay has elapsed. It is always **adaptive**: it runs until the **win chance** reaches the **target precision**, and never has a fight count of its own. Switching auto-runs off makes every recalculation manual, **play**'s live win chance included.
_Avoid_: Background run, live run, preview run

**Manual run**:
A **run** started by pressing Run. It has a fixed fight count, has no time limit, and never stops early — it ends at its count or because the user stopped it. The precise read that an **auto-run**'s preview is measured against.
_Avoid_: Explicit run, full run

**Target precision**:
The half-width an **auto-run** runs until: the same `±` that is printed beside the **win chance**, so the setting is an instruction about a number on screen rather than a statistic to be understood. Default ±2 %. It governs the win chance alone, never the widest of everything reported.
_Avoid_: Confidence level (that is fixed at 95 %); accuracy; tolerance

**Fight floor**:
The number of **fights** an **auto-run** completes before its **target precision** may stop it — 1 000, the smallest count the fight-count ladder offers. It exists because an interval computed from a few dozen fights is narrow by accident, and because the numbers the win chance does *not* govern (the per-hero table, the round histogram) need a sample to be worth rendering.
_Avoid_: Minimum sample, burn-in, warm-up

**Fight**:
One **battle** simulated as part of a **run** — one of ten thousand, disposable, never the one the user is looking at. A fight is named by its index in the run and reproduced from its **fight seed**, so any single one can be opened as a live battle in **play**.
_Avoid_: Fight for a battle the user is stepping through; iteration, sample

**Run seed**:
The single seed identifying a whole **odds** run. Each fight in the run takes a **fight seed** derived from it and its index, so any one fight of ten thousand can be named, reproduced and opened as a live battle.
_Avoid_: Seed alone, when a run rather than one battle is meant

### Numbers

**Expectation**:
A number computed **exactly**, by enumerating every possibility — the expected value of a die, of a hero's roll, of the **projected battle value**. It has no sampling error and therefore **never** carries a confidence interval.
_Avoid_: Using "expected" for a sampled number

**Estimate**:
A number obtained by **sampling** — by running a **run** and counting outcomes. Win chance, knock-out chance, expected willpower left and the round count are all estimates. An estimate **always** carries a confidence interval; the interval's presence is what tells a reader that a number was sampled rather than computed, so it is never dropped for tidiness.
_Avoid_: Presenting an estimate bare, as though it were an expectation

**Win chance**:
The share of a **run**'s **fights** that ended in the creature being defeated — strictly that outcome, never including a **withdrawal**. The single number the results panel leads with, and the one whose interval governs how long a run needs to be.
_Avoid_: Success rate; counting a withdrawal as anything but its own outcome

**Win-chance trace**:
The **win chance** recorded once per round of a battle, so the results panel can show where the fight has been and not only where it is. It is keyed by round number rather than accumulated — one reading per round of the **line of play currently on the sheet**, replaced when that round is re-read and dropped when the user steps back past it — and it begins at round 0, the configured position. Kept in **play** and **autopilot** alike; **odds** has no rounds of its own and keeps none. Each reading carries its own interval, because an **auto-run** stops at its **target precision** and consecutive readings need not be equally precise.
_Avoid_: History (that is the saved-entry list); sparkline (that is how it is drawn, not what it is); treating it as a dense series

**Knock-out chance**:
The share of a **run**'s fights in which a particular hero was knocked out. Reported per hero, never for the group.
_Avoid_: Death chance, casualty rate

**Item-loss chance**:
The share of a **run**'s **fights** in which the group lost at least one item permanently. Reported for the group, not per hero, and not broken down by how many items or which — losing one and losing three are the same event. Only a **dragon fight** can produce it, so it is shown only there.
_Avoid_: Item loss rate per hero; counting a spent **depletable item** as a loss

**Outcome share**:
The proportion of a run's fights ending in one of the four outcomes — *creature defeated*, *heroes defeated*, *withdrawal*, *aborted*. The four sum to the whole run. *Heroes defeated* and *withdrawal* are reported separately and never added together into a single "loss".
_Avoid_: Loss rate, failure rate

**Willpower left**:
A hero's expected willpower at the end of a fight, averaged **only over the fights in which he was not knocked out** — because the 3 willpower a knocked-out hero is restored to says nothing about how the fight went. The condition is part of the number and is always stated where it is shown.
_Avoid_: Willpower left, unqualified; expected willpower *loss* (undefined across a knock-out)

**Expected strength loss**:
The strength points a hero is expected to lose permanently in a fight — the **knock-out chance**, or nothing for a hero already at 1 strength. The cost of a fight that outlasts it.
_Avoid_: Strength left; folding it into willpower

**App version**:
The version of the application that computed a stored set of **estimates**, kept on every **history entry**. Deliberately independent of any versioning of the *shape* of a battle state, which would not change when a rules fix moves the numbers.
_Avoid_: Build hash

### Setup

**Hero**:
One of the four base heroes — warrior, archer, dwarf, wizard — each usable at most once per group, in a user-defined **hero order** that determines rolling order (which matters to the wizard). Because each appears at most once, **which hero he is** identifies him within a battle; his position in the order does not.
_Avoid_: Character, player, class

**Willpower band**:
One of the three willpower ranges — 1–6, 7–13 and 14–20 — that select how many dice a hero rolls from his **hero board** and which dice a creature rolls from its **dice table**.
_Avoid_: Tier, breakpoint

**Hero board**:
The fixed printed facts of one hero: his die-count row per willpower band (2/3/4 for the warrior, 3/4/5 for the archer, 1/2/3 for the dwarf, a constant 1 for the wizard) and his ability. Not configurable — a hero's dice change only by moving him between willpower bands.
_Avoid_: Hero stats, hero template, class definition

**Player count**:
The 2–4 value that selects the legend-card strength for the tower skral and the dragon. Defaults to the number of configured heroes clamped to 2–4, and is independently overridable. It is a **setup input**: it fills a creature's strength in when it changes and is never read during a battle.
_Avoid_: Number of heroes (those are different values)

**Creature**:
The single opponent of a battle, defined by strength, a **dice table** and a health pool. Gor through dragon are one and the same kind of thing; a **custom creature** is simply one with no preset behind it, carrying a name and a free-text note, and fights by exactly the same rules.
_Avoid_: Monster, enemy, boss

**Dice table**:
How many dice of which type a creature rolls in each willpower band — the red die or the large black die, three bands, a band that does not exist on the display left empty. The dragon's "always three black dice" is a table whose three bands are identical, not an exception to the table.
_Avoid_: Dice row (that is the hero board's term), attack dice

**Lives**:
The dragon's health pool in place of willpower: five at the start of a fight, and exactly **one** is lost per lost round however large the difference. The only creature health unit other than willpower. A life *is* a **dragon card** — the card removed on a won round is the life lost — so lives are never counted separately from the **card stack**; they are its length.
_Avoid_: Hit points, treating lives as willpower, a lives count stored beside the stack

**Dragon card**:
One of the cards that are the dragon's **lives**. It has no name and no number — it is identified, to the user, by all of its effects combined. Each card carries three **card section**s, one per round outcome. Five are dealt into the **card stack** at the start of a fight, and they can never be switched off: a dragon fight without them would cost the heroes nothing at all, and is not modelled.
_Avoid_: Event card, card number, naming a card after its printed text

**Card section**:
The part of a **dragon card** that the round's outcome selects — win, draw or lose. It carries one effect, or two the group chooses between, and whether a **card block** can cancel it. A section offering two branches forces the one that is available when the other cannot be carried out in full.
_Avoid_: Card effect (that is one entry inside a section), card option

**Card stack**:
The dragon's remaining **dragon card**s in order, top first. Turned cards are removed on a won round and sent to the bottom otherwise, so a table that has watched the fight knows the order — which is why the user can state it. A stack the user has stated is **pinned** and survives reseeding; an unstated one is reshuffled for every simulated **fight**.
_Avoid_: Deck, draw pile, treating the stack as secret from the user

**Dragon fight**:
A battle against a creature whose health unit is **lives**, and the one battle in which no willpower is applied to either side for the round: the round's outcome selects a **dragon-card** section instead, and the difference between the battle values is used only for its sign. Neither side can be worn down by a large margin, and the dragon itself can never knock a hero out — every knock-out in the fight comes from a **dragon card**, and therefore only on rounds the heroes *win*.
_Avoid_: Boss fight; treating it as an ordinary battle with a different health unit

**Card block**:
The shield's second usage, available only against a **dragon card**: one hero spends one charge and the card's whole effect is cancelled **for the entire group**. Distinct from the shield's battle-round usage, which absorbs one hero's own willpower loss and which every hero may use independently. A card block never changes the card's fate — the card is still removed on a won round and still goes to the bottom otherwise, and the dragon still loses that life.
_Avoid_: Shielding (ambiguous between the two usages), group shield, cancelling the card

**Preset**:
A named set of starting values — gor, troll, dragon, and the legend-card fields the **player count** and **difficulty** select. Choosing one *fills in* a creature's values; it does not stay attached to them, so an edited preset creature is just a creature. What the preset leaves behind is only its name and, for the dragon, its cards.
_Avoid_: Template, creature type, subclass

**Difficulty**:
Which legend card is in play — green (easy) or brown (normal). Together with the **player count** it selects the tower skral's and the dragon's strength.
_Avoid_: Level, mode (that names A/B/C)

**Ally**:
Prince Thorald or the shield dwarves, each adding **4 strength points to the group's collective battle value** — never to any one hero's strength track. At most one of each takes part in a battle, and neither is ever lost.
_Avoid_: Companion, follower; treating an ally as a personal bonus of the hero he travels with

**Validation issue**:
Something the application has to say about a configuration, at one of two strengths. An **error** means there is nothing to simulate — no participating hero, a creature already at zero — and stops a run. A **warning** means the configuration is unusual, not impossible — a value off its track, an **inert item**, a creature strength with no field on the display — and stops nothing at all: it never blocks a run and never blocks loading a saved battle.
_Avoid_: Validation error for both strengths, refusing a configuration

**Rules remark**:
Something **play** says about an *action* the table has just taken, where the rules would have required it
earlier — "by the rules the brew is drunk before the dice". A third category beside a **validation
issue**'s error and warning, and the only one produced by the play surface rather than by validation: it
is about an act, not a state, so it is never a **validation issue**. It blocks nothing, needs no dismissal,
and assists rather than enforces — the app remarks, and does not stop a table from playing the way it
played.
_Avoid_: Warning (that is validation's), rules violation, cheat detection

### Items

**Depletable item**:
An item consumed by use within a battle — the witch's brew, a medicinal herb, the shield. Contrasted with the **permanent items**, the helm and the rune stones, which are never spent. Only depletable items can be locked against the auto-policy.
_Avoid_: Consumable, charge, one-shot

**Inert item**:
An item a hero carries that does nothing for him — the helm in the hands of the archer or the wizard. Legal, because items pass between heroes outside a fight and someone has to carry them; the application therefore allows it and only remarks on it.
_Avoid_: Invalid item, illegal item

**Item lock**:
A per-hero, per-item-kind flag forbidding the **auto-policy** to spend that hero's brew, herbs or shield — the way a player says "we are saving this for the fight after this one". It binds only the auto-policy, so **play** ignores it. It is a veto everywhere except where a **card section** forces the group to give up an item and nothing else can be given: there it is only a *preference*, because the alternative is a card that cannot resolve.
_Avoid_: Disabled item, reserved item

**Medicinal herb**:
One of exactly three tokens in the game — one granting +3 and two granting +4 — each usable **once** and adding to the holder's **strength**, never to his die value. A hero uses at most one per battle round. Each token is held by at most one hero, so a group can never field more than three.
_Avoid_: Potion, treating "herb" as a single item with two uses

**Temporary modifier**:
A free integer, positive or negative, that the user adds on top of a hero's permanent strength and willpower, cleared to 0 at the **close** of every battle round — after any **dragon card** has resolved and after knock-outs have been re-checked, so a card's loss can still eat it. It exists so items and effects from editions this application does not model can still be represented at the table. The willpower half is a **buffer**: a round's loss eats the modifier before it eats current willpower, and whatever is left of it evaporates at the end of the round. It applies to the next battle round only — in **odds**, to round 1 of every simulated battle.
_Avoid_: Buff, bonus, adjustment

**Current willpower**:
A hero's willpower as a persistent resource — what a knock-out reduces to 0 and what the config surface sets. Distinct from **effective willpower**.
_Avoid_: Willpower alone, when the modifier could be non-zero

**Effective willpower**:
Current willpower plus the remaining willpower **temporary modifier**. This is the value the battle round reads for *everything*: which **willpower band** the hero rolls from, the loss he absorbs, and whether he is knocked out. It is constant across a round's rolls, because the buffer is only spent at the loss step, after every die has landed.
_Avoid_: Modified willpower, total willpower
