# Decision-point catalogue and rules-gap audit

Type: research
Status: resolved
Blocked by: —

## Question

What is the complete, canonical list of **decision points** in an Andor battle — every moment where the rules leave a judgement call to a player — and what does `GAME_RULES.md` leave incomplete for our purposes?

`GAME_RULES.md` is **assumed correct** as a statement of the rules. The `vibe-coded` Python simulator must **not** be consulted; its errors must not leak into this application. Where the document is silent or ambiguous, say so explicitly and hand the question back rather than inventing an answer.

Produce:

1. **The catalogue.** For each decision point: who decides, exactly when in the round it must be decided, what information the decider does and does not have at that moment (§13 — decisions are made the instant the dice land), what the legal options are, and what its consequences are. Known candidates: the archer stopping between dice; the wizard flipping a die (his own or an ally's); drinking a witch's brew; eating a medicinal herb; raising a shield; retreating before a round; choosing which die to roll with rune stones; and the dragon-card options.
2. **Which of those the auto-policy must answer** (modes A and B) versus which only ever arise for a human, and which become moot in mode C because the human *is* the policy.
3. **Gaps and ambiguities** for our purposes — anything the document does not pin down that the engine will have to decide. Two already known and answered by the user: heroes **cannot rejoin** a fight, and a hero cannot die (strength floors at 1). Find the rest.
4. **Which "Simulator" sections of `GAME_RULES.md` are policy choices** rather than rules, listed as such — these become our explicitly-labelled assumptions and, in mode C, UI affordances.

Output: a Markdown findings file in the repo, linked from the answer.

## Answer

Findings: [`.scratch/andor-simulator/research/decision-points.md`](../research/decision-points.md) (671 lines). `GAME_RULES.md` was the sole source; the `vibe-coded` branch was not consulted.

**1. The catalogue.** **20 decision points**, each with a stable ID used from here on: `DP-RETREAT`, `DP-OVERTIME`, `DP-RUNESTONE`, `DP-ARCHER-STOP`, `DP-WIZARD-FLIP`, `DP-HELM-SUM`, `DP-BREW`, `DP-HERB`, `DP-SHIELD`, plus ten dragon-card decisions. Four were not on the ticket's candidate list:

- **`DP-OVERTIME`** — §3's "may work up to 3 overtime hours" is a *permission*; the Simulator block silently automates it.
- **`DP-HELM-SUM`** — §7's "may add identical dice" is degenerate alone but load-bearing combined with the brew.
- **The dragon-card *allocation* family** — cards 1, 3 and 5 require choosing *which hero* is affected. The rules never name one; only the Simulator blocks do.
- **`DP-RUNESTONE` cadence** — a second decision point if §7 rather than §13 governs its timing.

Two shape corrections to the engine's round loop:

- **`DP-WIZARD-FLIP` is not once per round.** §6.4 + §13 force a yield after *every single die* of *every* hero — including each intermediate archer die that may then be discarded.
- **`DP-ARCHER-STOP`** fires after each die except the last of his row (§6.3): 2 yields for a 3-die row, 4 for a 5-die row.

Also settled by the document: brew → herb ordering is fixed by §7's arithmetic (+3 is never doubled), and the brew forfeits the helm sum; the dragon card is turned *after* the round is fully settled including knock-outs (§12.1-Simulator), so a hero knocked out that round neither pays nor profits.

The findings file gives the **exact per-round yield ordering** (`B0`, `R1`–`R11`) with section citations — this is the engine contract's round loop.

**2. Auto-policy coverage.** The auto-policy must answer **18 of the 20**. Only two are human-only — card 2's "give up an item" and card 4's item-for-strength trade — both declined by §12.3/§12.5-Simulator and §14 as legend-wide judgements. **Mode C makes no decision point moot**; it has *more* yields than A/B. What becomes moot in mode C is the *policy configuration*: retreat thresholds, items-policy, shield-threshold, the rune-stone probe run, and every random tie-break.

**3. Gaps.** **28 open questions**, listed in §5 of the findings file. Three are blocking. The headline contradiction: **§7 says the shield is raised *before the creature rolls*, and §13 confines hindsight to the rune-stone choice — but §7-Simulator's shield policy ("use it when the hit would knock the hero out, or costs ≥ 5") is only computable *after* the creature rolls.** The rule and its own policy cannot both execute. This blocks the engine contract and is now its own ticket.

**4. `Simulator` blocks.** Split three ways: **11 sections are genuine policy** (they become labelled assumptions and mode-C affordances), **11 are non-rules implementation/CLI trivia**, and — the important find — **8 are mislabelled: load-bearing rules facts wearing a policy hat**, notably §12.1's card timing and "only heroes still standing", and §5's ally-bypasses-the-14-cap. Those eight must not be treated as tunable.

The 28 questions are routed as follows: round-mechanics adjudications (Q1–Q15) become a new ticket; dragon-card questions (Q16–Q24) go to *The dragon*; the rest attach to *The auto-policy* and *Domain model and configuration schema*.

## Amendment — 19 → 18 decision points

[`16`](16-shield-vs-dragon-cards.md) merged the dragon card's two yields into one. `DP-CARD-OPTION`
and the never-created `DP-SHIELD-CARD` are superseded by a single **`DP-CARD`**, which fires **once
per card resolution, always** — including for pure gains and for sections with no choice at all,
where it is the explicit proceed step. Answered with `{ kind: 'shield', hero }` or
`{ kind: 'effect', option?, target? }`. Running count: 20 (this ticket) → 19 ([`15`](15-round-mechanics-adjudication.md)
deleted `DP-HELM-SUM`) → **18**.

Two of §4's eight **mislabelled rules facts** are withdrawn rather than promoted. §12.1-Simulator's
card timing and its "only heroes still standing" clause were read here as load-bearing rules wearing a
policy hat; [`16`](16-shield-vs-dragon-cards.md) ruled that a dragon fight applies no round willpower
to either side, so the dragon can never knock a hero out and both passages are **dead text**, struck by
[`02`](02-rewrite-game-rules.md) as error six. The count of genuine mislabelled facts drops from 8 to 6.

`DP-SHIELD` (`R5b`) is unchanged for ordinary creatures and **never fires in a dragon fight**.
