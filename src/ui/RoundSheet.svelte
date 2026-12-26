<script lang="ts">
  import HelpButton from './HelpButton.svelte';
  import { tick, untrack } from 'svelte';
  import {
    effectiveWillpower,
    project,
    wizardFlipThreshold,
    type Answer,
    type BattleState,
    type CardAnswer,
    type CardId,
    type DecisionPoint,
    type HeroKind,
    type RoundProgress,
    type StepResult,
    answersForRound,
    roundDecisions,
  } from '../engine';
  import { heroLabel, m } from '../i18n';
  import type { MarginalNote } from '../state';
  import { HERO_EMOJI, ITEM_EMOJI, PANEL_EMOJI } from './emoji';
  import { formatNumber } from './format';
  import DragonCardRow from './DragonCardRow.svelte';
  import DragonCardSummary from './DragonCardSummary.svelte';
  import NumberField from './NumberField.svelte';
  import OutcomeBlock from './OutcomeBlock.svelte';
  import RoundLog from './RoundLog.svelte';
  import {
    activeRowHero,
    buildRows,
    chooseDie,
    committedHeroesValue,
    completedRoundNumbers,
    creatureDieTrainReveal,
    creatureRowValue,
    dieTrainReveal,
    frozenRoundFrom,
    heroRowValue,
    lastIndexMatching,
    legalDieValues,
    modifierText,
    peekCurrentDecision,
    policyChosenHeroes,
    pumpRound,
    rewindIndexForRow,
    rowIsResolved,
    rowStateLabel,
    sheetMemoryFromAnswers,
    type DieTrainDie,
    type FrozenRound,
    type RoundSheetHeroRow,
    withDrawnCard,
  } from './round-sheet';

  /**
   * The round sheet (spec §10, ticket 15) — a head, one row per participating hero, the creature
   * as the last row, and a foot carrying the committed battle value. `Next` resolves one
   * participant row, auto-answering every non-blocking decision with `play`'s fixed defaults
   * (spec §10.5); the round it finishes freezes on screen until `Apply`.
   *
   * Deliberately narrow props (matches `HeroPanel`'s own convention): the sheet needs the live
   * `battleState` to read and `onStep` to answer through, nothing else of `AppState`.
   */
  let {
    battleState,
    snapshots,
    marginalNotes,
    onStep,
    onEditBattleState,
    onStepBack,
    onNameFight,
    finishedFightAutosaveId,
    onReopenRound,
    onRevertEdit,
    onNewBattle,
    onNextBattle,
    roundInProgress = false,
    roundBroken = false,
    canRevertEdit = false,
    canStartNewBattle = false,
    viewRound = null,
    rounds = $bindable({ past: [], live: null }),
    onAdvance,
    onAdvanceToEnd,
    autopilot = false,
    showWizardFlipHint = false,
    showProjectedBattleValue = false,
    initialSteps = 0,
    initialHeadExpanded = false,
  }: {
    battleState: BattleState;
    /** Per round-boundary (`AppState.snapshots`) — what lets the log (spec §10.12) rebuild any
     *  earlier round from `battleState.log` alone, without a second rendering held in memory. */
    snapshots: BattleState[];
    /** Rewinds and mid-round config edits (spec §10.12), rendered as marginal lines inside
     *  whichever round they happened in. */
    marginalNotes: MarginalNote[];
    /** `at`, given, re-answers an earlier decision this round instead of the pending one (spec
     *  §10.3/§10.4's within-round replay) — `AppState.step`'s own `at` parameter, passed through
     *  unchanged. */
    onStep: (answer?: Answer, at?: number) => StepResult;
    /** For the head's two raw-field edits (spec §10.6): the round number (for a table that ran
     *  ahead of the app) and the die train's per-battle waiting toggle. Neither is a decision
     *  point, so neither goes through `onStep`. */
    onEditBattleState: (updater: (state: BattleState) => BattleState) => void;
    /** Step back a round, unbounded (spec §10.10). */
    onStepBack: () => void;
    /** Promotes the battle-end autosave to a named entry (spec §10.13); resolves to whether the
     *  name was saved. */
    onNameFight: (name: string) => Promise<boolean>;
    /** Reopens the round just applied so one of its answers or dice can change before `Apply`. */
    onReopenRound: () => void;
    /** Undoes the edits that left this round unplayable (`roundBroken`). */
    onRevertEdit: () => void;
    onNewBattle: () => void;
    /** Once the battle has ended: a new one from the heroes as it left them (CONTEXT.md). */
    onNextBattle: () => void;
    /** Something was answered or overridden in the round being played (`AppState`). */
    roundInProgress?: boolean;
    /** An edit left this round's answers unplayable; the sheet shows a notice instead. */
    roundBroken?: boolean;
    canRevertEdit?: boolean;
    canStartNewBattle?: boolean;
    /** A past round to show read-only instead of the live sheet; `null` for the live sheet. */
    viewRound?: number | null;
    /** Out: the rounds this sheet can show — the applied ones, and the live one (`null` once the
     *  battle has ended) — for the tab strip around it. */
    rounds?: { past: number[]; live: number | null };
    /** `autopilot`'s two buttons (spec §10.11): the policy plays out this round, or the battle. */
    onAdvance: () => StepResult;
    onAdvanceToEnd: () => StepResult;
    /** The sheet in `autopilot`: the same rows, every affordance inert, answered by the policy. */
    autopilot?: boolean;
    /** The two opt-in advisories (spec §10.9); both read the policy's own arithmetic. */
    showWizardFlipHint?: boolean;
    showProjectedBattleValue?: boolean;
    /** `null` once nothing is promotable — before any battle has ended, or after anything else
     *  has mutated the session (spec §10.13, §14.7). */
    finishedFightAutosaveId: number | null;
    /** The render harness's `sheet=` parameter (spec §13.9), passed through by `App.svelte`: press
     *  `Next` this many times on mount. A resolved row, the committed foot and the creature's own
     *  value exist only after the sheet has been stepped, and the harness cannot click. Zero in
     *  the real app, which is every path but that one. */
    initialSteps?: number;
    /** The harness's `sheetHead=open` (spec §13.9): start with the head expanded, the way a tap
     *  would. The head is a one-line summary by default (spec §10.6) and auto-expands only when it
     *  has something to say, so its hours line and per-hero modifiers are otherwise unphotographable. */
    initialHeadExpanded?: boolean;
  } = $props();

  // `latestProgress` is the sheet's only piece of memory about a *live* round that cannot be
  // recomputed from `battleState` alone: whichever decision the round is paused on carries the
  // round's progress, so the sheet keeps the last one seen rather than re-deriving it. Everything
  // else (which heroes left/withdrew, who paid which hour) is derived straight from
  // `battleState.roundAnswers` via `sheetMemoryFromAnswers`, because a within-round reanswer (spec
  // §10.3/§10.4) can discard an earlier answer that a side-channel set would keep reporting after
  // it no longer happened.
  let latestProgress = $state<RoundProgress | null>(null);
  /** The round this sheet committed and holds on screen until `Apply`; `null` while live. Rebuilt
   *  from its snapshot and the log exactly like every past round (`frozenRoundFrom`), so the held
   *  sheet and its later log entry are one rendering. A round the live battle has not committed
   *  (a step back, a battle loaded from elsewhere) is dropped before the effect below clears it. */
  let frozenRound = $state<number | null>(null);
  const frozen = $derived.by((): FrozenRound | null => {
    if (frozenRound === null || frozenRound > battleState.round) return null;
    const start = snapshots[frozenRound - 1];
    return start === undefined ? null : frozenRoundFrom(start, frozenRound, battleState.log);
  });
  let headExpanded = $state(untrack(() => initialHeadExpanded));
  let announcement = $state('');

  // The die train's reveal (spec §10.7, ticket 16): with the train waiting, a row that has just
  // resolved is not immediately handed to the operator as done — its individual dice are stepped
  // through one at a time first (`dieTrainReveal` reads them back off the row's own
  // `RoundProgressHero.diceFaces`, already landed; see `round-sheet.ts`'s module doc for why this
  // is a *reveal*, not a look-ahead). `revealHero` is the row currently being stepped through;
  // `null` means no reveal is in progress and the sheet behaves exactly as ticket 15 left it.
  let revealHero = $state<HeroKind | null>(null);
  let revealCursor = $state(0);

  // Focus targets for the focus contract (spec §10.5, §13.10). A blocking moment moves focus:
  // `Next` to the live row's heading, the archer's roll-again/stop to its own control, a die
  // train reveal to its own chip group, and the last row resolving to `Apply`.
  let rowHeadings = $state<Partial<Record<HeroKind, HTMLButtonElement>>>({});
  let archerControl = $state<HTMLButtonElement | null>(null);
  let applyControl = $state<HTMLButtonElement | null>(null);
  let nextControl = $state<HTMLButtonElement | null>(null);
  let trainChipGroups = $state<Partial<Record<number, HTMLElement>>>({});

  /** Moves DOM focus into a die's chip group (spec §10.5/§13.10's "moves focus into that die's
   *  chip group") — onto the *checked* radio, per the roving-tabindex `radiogroup` pattern the
   *  chips otherwise already follow (each chip's own `tabindex` is `0` only when selected), not
   *  onto the group wrapper itself. The wrapper carries `tabindex="-1"` so it is reachable via
   *  `bind:this` and digit-key handling but is never where focus should land. */
  function focusDieChipGroup(groupIndex: number): void {
    trainChipGroups[groupIndex]
      ?.querySelector<HTMLButtonElement>('[role="radio"][aria-checked="true"]')
      ?.focus();
  }

  // A round change the sheet did not itself cause (a step back, a reloaded battle, a mode switch)
  // has to drop the live round's progress, or dice from a round that has already ended would keep
  // being reported. A round *this* sheet finished is held in `frozen` instead and is unaffected.
  let lastSeenRound = $state(untrack(() => battleState.round));
  $effect(() => {
    if (battleState.round !== lastSeenRound) {
      // Backwards is never this sheet's own doing — a normal commit only ever increases
      // `battleState.round` — so it is `stepBack` (or a reloaded/switched battle), and the round
      // this sheet was holding (frozen, mid-reveal, or just mid-progress) no longer exists.
      const wentBackwards = battleState.round < lastSeenRound;
      lastSeenRound = battleState.round;
      if (frozen === null) latestProgress = null;
      if (frozen === null) shownRows = 0;
      if (wentBackwards) {
        frozenRound = null;
        latestProgress = null;
        revealHero = null;
        revealCursor = 0;
        shownRows = 0;
      }
    }
  });

  const currentDecision = $derived(
    frozen === null && !roundBroken ? peekCurrentDecision(battleState) : null,
  );
  /** A frozen round stays editable until `Apply` (CONTEXT.md: Round sheet): an edit reopens it
   *  first (`reopenIfFrozen`). Only `autopilot`'s sheet is inert. */
  const inert = $derived(autopilot);
  /** The round the affordances read: the live state, or the frozen round rebuilt from its own
   *  snapshot and logged answers — exactly what `onReopenRound` restores. */
  const reviewState = $derived(
    frozen !== null && snapshots[frozen.round - 1] !== undefined
      ? {
          ...snapshots[frozen.round - 1]!,
          roundAnswers: answersForRound(battleState.log, frozen.round),
        }
      : battleState,
  );
  /** `answeredDecisions[i]` is the decision `roundAnswers[i]` answered — one replay per change,
   *  shared by every row affordance and the live memory. */
  const answeredDecisions = $derived(roundBroken ? [] : roundDecisions(reviewState));
  const policyHeroes = $derived(
    frozen?.policyHeroes ?? policyChosenHeroes(battleState, answeredDecisions),
  );
  const liveMemory = $derived(
    sheetMemoryFromAnswers(frozen === null ? battleState : reviewState, answeredDecisions),
  );
  const memory = $derived(frozen?.memory ?? liveMemory);
  const roundHeroes = $derived(frozen?.heroes ?? battleState.heroes);
  const progress = $derived(frozen?.progress ?? latestProgress);
  /** The row currently being revealed, one die at a time (spec §10.7) — `null` outside a reveal. */
  const revealDice = $derived(revealHero === null ? null : revealDiceFor(revealHero));
  const engineRows = $derived(
    frozen?.rows ??
      buildRows(
        battleState.heroes,
        latestProgress,
        currentDecision,
        liveMemory.leftHeroes,
        liveMemory.withdrawnHeroes,
      ),
  );
  /** How many rolling rows the table has stepped through this round. The engine runs ahead to its
   *  next decision — with no decision left (the wizard's flip used, nobody carrying items) one
   *  step rolls everyone, creature included — so a row shows its dice only once `Next` reaches it.
   *  Rows that left or withdrew are decided before anyone rolls and always show. */
  let shownRows = $state(0);
  const rows = $derived.by(() => {
    if (autopilot) return engineRows;
    let rolling = 0;
    return engineRows.map((row): RoundSheetHeroRow => {
      if (row.state === 'left' || row.state === 'withdrawn') return row;
      const index = rolling++;
      if (index < shownRows) return row;
      return { ...row, state: index === shownRows ? 'current' : 'not-started', dieValue: null };
    });
  });
  const rollingRows = $derived(
    engineRows.filter((r) => r.state !== 'left' && r.state !== 'withdrawn'),
  );
  /** The creature is a step of its own after the last hero row (`shownRows` one past the rows):
   *  only then do its roll, the dragon card and `Apply` show. */
  const creatureShown = $derived(autopilot || shownRows > rollingRows.length);
  function rollingIndexOf(hero: HeroKind): number {
    return rollingRows.findIndex((r) => r.hero === hero);
  }
  /** Shows `hero`'s row and every rolling row before it. */
  function showThrough(hero: HeroKind | null): void {
    const index = hero === null ? -1 : rollingIndexOf(hero);
    if (index >= 0) shownRows = Math.max(shownRows, index + 1);
  }
  // The round's own ally bonus, not today's allies: an ally added mid-fight never reaches back.
  const committedHeroes = $derived(committedHeroesValue(rows, progress?.allyBonus ?? 0));
  const committedCreature = $derived(creatureShown ? creatureRowValue(progress) : null);
  // Not while frozen: a closed round has nothing left to project, and the committed line says it.
  const projection = $derived(
    showProjectedBattleValue && frozen === null && progress !== null
      ? project(progress.heroes, progress.allyBonus, battleState.creature)
      : null,
  );
  const roundNumber = $derived(frozen?.round ?? battleState.round + 1);
  const participatingCount = $derived(roundHeroes.filter((h) => h.participating).length);

  /** The battle has ended (spec §10.13): the current-sheet slot renders the outcome block instead
   *  of a live or Apply-pending round, and the round that ended it joins the log immediately —
   *  there is no more Apply to wait for. */
  const outcomeEnded = $derived(battleState.outcome !== null);

  // The log (spec §10.12): every already-committed round this sheet is not itself still holding,
  // rebuilt from `snapshots` and the battle's own permanent `log` — never a second rendering.
  // Descending, so the most recently applied round sits closest to the current sheet.
  const pastRoundNumbers = $derived(completedRoundNumbers(battleState, frozen !== null));
  const pastRounds = $derived(
    pastRoundNumbers.map((round) => frozenRoundFrom(snapshots[round - 1]!, round, battleState.log)),
  );

  // Step backs are no longer shown (CONTEXT.md: Step back); older records may still carry one.
  function marginalNotesFor(round: number): MarginalNote[] {
    return marginalNotes.filter((note) => note.round === round && note.kind === 'config');
  }

  $effect(() => {
    rounds = {
      past: [...pastRoundNumbers].sort((a, b) => a - b),
      live: outcomeEnded ? null : roundNumber,
    };
  });
  const viewedPastRound = $derived(
    viewRound === null ? null : (pastRounds.find((p) => p.round === viewRound) ?? null),
  );

  /** Before an edit to a frozen round: put it back in play, answers and dice as they were. */
  function reopenIfFrozen(): void {
    if (frozen === null) return;
    onReopenRound();
    frozenRound = null;
    latestProgress = null;
    lastSeenRound = battleState.round;
  }

  /** Whatever `id`'s decision for `hero` was answered with this round; `null` while unanswered. */
  function answeredValue(id: RowDecisionId, hero: HeroKind): Answer['value'] | null {
    const index = lastIndexMatching(answeredDecisions, rowDecision(id, hero));
    return index === null ? null : (reviewState.roundAnswers[index]?.value ?? null);
  }

  function sameValue(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  // The creature's dice (CONTEXT.md: Override): shown once it has rolled, tap-to-edit like a
  // hero's, and stepped through by the die train when it waits.
  let creatureCursor = $state<number | null>(null);
  let creatureTrainRound = $state<number | null>(null);
  const creatureDice = $derived(
    progress === null || !creatureShown
      ? null
      : creatureDieTrainReveal(
          progress,
          battleState.creature.dice.die,
          reviewState.roundDieOverrides,
        ),
  );

  async function openCreatureDie(cursor: number): Promise<void> {
    creatureCursor = cursor;
    await tick();
    focusDieChipGroup(creatureDice?.[cursor]?.drawIndex ?? 0);
  }

  async function chooseCreatureDie(die: DieTrainDie, value: number): Promise<void> {
    if (inert) return;
    const wasFrozen = frozen !== null;
    reopenIfFrozen();
    onEditBattleState((s) => ({
      ...s,
      roundDieOverrides: chooseDie(s, die.drawIndex, die.natural, value),
    }));
    if (wasFrozen) submit();
    const count = creatureDice?.length ?? 0;
    if (creatureCursor !== null && creatureCursor + 1 < count) {
      await openCreatureDie(creatureCursor + 1);
      return;
    }
    creatureCursor = null;
    await tick();
    applyControl?.focus();
  }

  // Auto-expand "only when it has something to say" (spec §10.6): a hero at 0 effective willpower
  // (about to be forced to leave), the current decision is charging overtime, or an hour of
  // overtime has already been charged this round.
  const headHasSomethingToSay = $derived(
    currentDecision?.id === 'DP-OVERTIME' ||
      memory.overtimePaid.size > 0 ||
      battleState.heroes.some((h) => h.participating && effectiveWillpower(h) <= 0),
  );
  const headOpen = $derived(headExpanded || headHasSomethingToSay);

  /** Gives one answer and keeps the sheet's own two snapshots in step with it. Once the result is
   *  not `awaiting` the round has committed: it is now frozen and nothing more may be answered
   *  into it. */
  function submit(answer?: Answer, at?: number): StepResult {
    const roundNumberBefore = battleState.round + 1;
    const result = onStep(answer, at);
    if (result.kind === 'awaiting') {
      latestProgress = result.at.roundProgress;
      return result;
    }
    frozenRound = roundNumberBefore;
    latestProgress = null;
    return result;
  }

  /** `Next`'s auto-answering (`pumpRound`), routed through `submit` so a commit freezes the sheet. */
  function pump(stop: (rows: RoundSheetHeroRow[]) => boolean): void {
    if (frozen !== null) return;
    const stoppedAt = pumpRound(battleState, (answer) => submit(answer), stop);
    if (stoppedAt !== null) latestProgress = stoppedAt;
  }

  /** Auto-answers until `hero`'s row has resolved — the step unit of spec §10.5. */
  function pumpUntilResolved(hero: HeroKind | null): void {
    if (hero === null) return;
    pump((freshRows) => rowIsResolved(freshRows.find((row) => row.hero === hero)));
  }

  /** Announces the row just resolved politely and moves focus where the blocking moment says
   *  (spec §10.5, §13.10): to `Apply` once the last row is in, otherwise to the live row's
   *  heading — or, when the round stopped on the archer, into his own control. */
  async function settle(hero: HeroKind | null): Promise<void> {
    if (hero !== null) {
      const row = rows.find((r) => r.hero === hero);
      const value = row === undefined ? null : heroRowValue(row);
      if (rowIsResolved(row)) {
        announcement = m.round_sheet_row_resolved_announcement({
          hero: heroLabel(hero),
          value: value === null ? m.round_sheet_not_started() : String(value),
        });
      }
    }
    await tick();
    if (frozen !== null && creatureShown) {
      if (
        battleState.dieTrainWaits &&
        creatureTrainRound !== frozen.round &&
        creatureDice?.length
      ) {
        creatureTrainRound = frozen.round;
        await openCreatureDie(0);
        return;
      }
      applyControl?.focus();
      return;
    }
    if (currentDecision?.id === 'DP-ARCHER-STOP') {
      archerControl?.focus();
      return;
    }
    const live = activeRowHero(rows);
    if (live !== null) rowHeadings[live]?.focus();
    else nextControl?.focus();
  }

  /** Starts revealing `hero`'s row one die at a time (spec §10.7), moving focus into the first
   *  chip group — the die train's own blocking moment (spec §10.5, §13.10). No-op (and `settle`
   *  runs immediately, exactly as ticket 15 did) unless the train is waiting and the row actually
   *  rolled anything to reveal — a rune-stone hero's or the creature's row has nothing here
   *  (`dieTrainReveal`'s own doc explains why), so it is never worth blocking on. */
  async function beginRevealOrSettle(hero: HeroKind | null): Promise<void> {
    const dice = hero === null || !battleState.dieTrainWaits ? null : (revealDiceFor(hero) ?? null);
    if (hero === null || dice === null || dice.length === 0) {
      void settle(hero);
      return;
    }
    revealHero = hero;
    revealCursor = 0;
    await tick();
    focusDieChipGroup(dice[0]?.drawIndex ?? 0);
  }

  /** `dieTrainReveal` needs the row's own `RoundProgress`, which only exists live as `progress` —
   *  reading it as a plain function (rather than through the `$derived` above, which lags a tick
   *  behind `revealHero` being set) is what lets `beginRevealOrSettle` decide synchronously
   *  whether there is anything to reveal at all. */
  function revealDiceFor(hero: HeroKind): DieTrainDie[] | null {
    return progress === null ? null : dieTrainReveal(progress, hero, reviewState.roundDieOverrides);
  }

  /** "Tapping any die starts the train from there" (spec §10.7) and "every landed die is
   *  tap-to-edit" (§10.3) — the same reveal the train itself steps through, just opened directly
   *  on the tapped die instead of at index 0. Positioned exactly like `beginRevealOrSettle`, but
   *  never falls through to `settle`: a die already landed has nothing left to auto-resolve, and
   *  tapping it is itself the decision to reopen it, regardless of whether the per-battle toggle
   *  is waiting (§10.3's "editable until Apply" applies whether or not the train blocks). */
  function startTrainAt(hero: HeroKind, cursor: number): void {
    if (inert) return;
    revealHero = hero;
    revealCursor = cursor;
    void tick().then(() => {
      const dice = revealDiceFor(hero) ?? [];
      focusDieChipGroup(dice[cursor]?.drawIndex ?? 0);
    });
  }

  /** Sets or clears the override for the reveal's current die (spec §10.4), then advances the
   *  cursor to the next die — or, on the last one, ends the reveal and runs the settle the reveal
   *  had deferred. Choosing the die's own `natural` value clears any override back to a hole
   *  rather than storing a redundant one, so accepting a die and never having touched it stay
   *  indistinguishable in `roundDieOverrides` (spec §10.4 only calls an *actual* replacement an
   *  override). This is also what `Enter`/`Space` on the pre-filled chip does — it is a normal
   *  radiogroup selection of the value already checked, nothing bespoke for "skip." */
  async function chooseTrainDie(hero: HeroKind, die: DieTrainDie, value: number): Promise<void> {
    const wasFrozen = frozen !== null;
    reopenIfFrozen();
    onEditBattleState((s) => ({
      ...s,
      roundDieOverrides: chooseDie(s, die.drawIndex, die.natural, value),
    }));
    // A reopened round is replayed at once with the changed die: committed again, or paused on
    // a decision the new value raised.
    if (wasFrozen) submit();

    const dice = revealDiceFor(hero) ?? [];
    if (revealCursor + 1 < dice.length) {
      revealCursor += 1;
      await tick();
      focusDieChipGroup(dice[revealCursor]?.drawIndex ?? 0);
      return;
    }
    revealHero = null;
    revealCursor = 0;
    void settle(hero);
  }

  function next(): void {
    const startHero = activeRowHero(rows);
    if (startHero === null) {
      // Every hero row is shown: this step is the creature's roll.
      shownRows = rollingRows.length + 1;
      void settle(null);
      return;
    }
    pumpUntilResolved(startHero);
    showThrough(startHero);
    void beginRevealOrSettle(startHero);
  }

  /** Back to the round's start: nothing this sheet remembers of the round may outlive it. */
  function stepBack(): void {
    onStepBack();
    latestProgress = null;
    frozenRound = null;
    revealHero = null;
    revealCursor = 0;
    creatureCursor = null;
    shownRows = 0;
    lastSeenRound = battleState.round;
  }

  /** Spec §10.6's "tapping a hero's row makes it the current row" — which hero rolls next needs no
   *  UI beyond the sheet itself. Forwards, that is exactly repeated `Next`: the rows in between
   *  resolve on their defaults, and a blocking moment still stops it. Backwards, the round rewinds
   *  to before that row's die landed (`rewindIndexForRow`), which discards what came after it
   *  exactly as any other within-round reanswer does (spec §10.3). */
  function selectRow(hero: HeroKind): void {
    if (inert || revealHero !== null) return;
    const row = rows.find((r) => r.hero === hero);
    if (row === undefined || row.state === 'current') return;
    if (row.state === 'done') {
      const at = rewindIndexForRow(reviewState, hero);
      const answer = at === null ? undefined : reviewState.roundAnswers[at];
      if (at === null || answer === undefined) return;
      reopenIfFrozen();
      submit(answer, at);
      shownRows = rollingIndexOf(hero);
      void settle(null);
      return;
    }
    if (row.state === 'not-started') {
      pump((freshRows) => activeRowHero(freshRows) === hero);
      shownRows = Math.max(shownRows, rollingIndexOf(hero));
      void settle(null);
    }
  }

  /** Answers `matches` — the pending decision if it is the one, else the latest already-answered
   *  decision in this round's log that matches, reanswered via `onStep`'s `at` (spec §10.3/§10.4's
   *  "tappable whenever"). No-op if nothing in the round so far matches at all — the engine cannot
   *  be asked out of its own turn order. Shared by every row affordance (leave/withdraw, rune
   *  stone, brew, herb, shield, wizard flip). */
  function answerRow(
    hero: HeroKind,
    matches: (point: DecisionPoint) => boolean,
    answer: Answer,
  ): void {
    // A row affordance stays inert mid-reveal (spec §10.7): the reveal is itself a blocking
    // moment, and answering another decision out from under it would leave `revealHero` pointing
    // at a row the round has since moved past.
    if (inert || revealHero !== null) return;
    const pending = currentDecision !== null && matches(currentDecision);
    const at = pending ? undefined : lastIndexMatching(answeredDecisions, matches);
    if (at === null) return;
    reopenIfFrozen();
    if (submit(answer, at).kind === 'awaiting') pumpUntilResolved(hero);
    void settle(hero);
  }

  /** The decision `matches` currently refers to — pending or already answered — for a row
   *  affordance to read its own options/state off (e.g. the brew's doubled value, the herb's
   *  available tokens). `null` if the round has not reached it yet this round. */
  function findRowDecision(matches: (point: DecisionPoint) => boolean): DecisionPoint | null {
    if (inert) return null;
    if (currentDecision !== null && matches(currentDecision)) return currentDecision;
    const index = lastIndexMatching(answeredDecisions, matches);
    return index === null ? null : answeredDecisions[index]!;
  }

  /** The table turned over a card other than the one dealt: trade it into the top place (spec §9.4). */
  function pickCard(card: CardId): void {
    if (inert) return;
    onEditBattleState((s) => ({
      ...s,
      creature: { ...s.creature, dragonCards: withDrawnCard(s.creature.dragonCards, card) },
    }));
  }

  function resolveCard(value: CardAnswer): void {
    if (inert) return;
    submit({ id: 'DP-CARD', value, ...human });
    void settle(null);
  }

  function answerArcherStop(value: 'stop' | 'continue'): void {
    if (revealHero !== null) return;
    const hero = activeRowHero(rows);
    const answer: Answer = { id: 'DP-ARCHER-STOP', value, ...human };
    if (submit(answer).kind === 'awaiting') pumpUntilResolved(hero);
    void settle(hero);
  }

  const human = { answerer: 'human' as const, rationale: { kind: 'human' as const } };

  /** Matches `hero`'s own decision `id` this round; the wizard's flip is matched by the row whose
   *  dice it lands on (`ownerHero`), not by the wizard answering it. */
  function rowDecision(id: Answer['id'], hero: HeroKind): (point: DecisionPoint) => boolean {
    return (p) =>
      p.id === id &&
      p.id !== 'DP-CARD' &&
      (p.id === 'DP-WIZARD-FLIP' ? p.ownerHero === hero : p.hero === hero);
  }

  /** A row affordance's answer — leave, withdraw, rune stone, brew, herb, shield or wizard flip. */
  type RowDecisionId = Exclude<Answer['id'], 'DP-ARCHER-STOP'>;

  function answerFor<Id extends RowDecisionId>(
    hero: HeroKind,
    id: Id,
    value: Extract<Answer, { id: Id }>['value'],
  ): void {
    answerRow(hero, rowDecision(id, hero), { id, value, ...human } as Answer);
  }

  function canAnswer(id: Answer['id'], hero: HeroKind): boolean {
    return findRowDecision(rowDecision(id, hero)) !== null;
  }

  /** Apply ends the round (spec §10.5): the engine committed it when its last decision was
   *  answered, and this is the operator's own acknowledgement that they are done reading it. The
   *  sheet then shows the round that has already started underneath. */
  function applyRound(): void {
    frozenRound = null;
    creatureCursor = null;
    shownRows = 0;
    latestProgress = null;
    lastSeenRound = battleState.round;
  }

  // A die-train reveal opened in `play` must not outlive a switch to `autopilot`: its chips edit dice.
  $effect(() => {
    if (!autopilot) return;
    revealHero = null;
    revealCursor = 0;
  });

  let steppedOnMount = false;
  $effect(() => {
    if (steppedOnMount || initialSteps <= 0) return;
    steppedOnMount = true;
    for (let i = 0; i < initialSteps; i += 1) {
      if (frozen !== null) break;
      // The archer blocks inside his own row (spec §10.5) and `Next` will not answer for him, so
      // the harness — which cannot click either — takes his uneventful stop and carries on. Every
      // step past his row depends on it.
      if (currentDecision?.id === 'DP-ARCHER-STOP') answerArcherStop('stop');
      else next();
    }
  });
</script>

<div class="panel flex flex-col gap-3 p-4">
  <!-- Marginal lines (spec §10.12): a rewind or a mid-round config edit, inside the round they
       happened in — no bespoke styling, matching the head's own note treatment. Shared between
       the live/frozen sheet above and every past-round log entry below, rather than repeated
       markup — defined at the top level so both are in scope. -->
  {#snippet marginalLines(round: number)}
    {#each marginalNotesFor(round) as note (note.at)}
      <p role="note" class="text-xs text-(--color-ink-soft)">
        {m.round_sheet_marginal_config()}
      </p>
    {/each}
  {/snippet}
  {#if viewRound !== null}
    {#if viewedPastRound !== null}
      <RoundLog
        past={viewedPastRound}
        {marginalLines}
        cardWillpowerGain={battleState.creature.cardWillpowerGain}
      />
    {/if}
  {:else if roundBroken}
    <div role="alert" class="flex flex-col gap-2 rounded border border-(--color-wax) p-3 text-sm">
      <p>{m.round_sheet_broken()}</p>
      <div class="flex flex-wrap gap-2">
        {#if canRevertEdit}
          <button type="button" class="selector-tab" onclick={onRevertEdit}>
            {m.round_sheet_revert_edit()}
          </button>
        {/if}
        <button type="button" class="selector-tab" onclick={stepBack}>
          {m.round_sheet_back_to_round_start()}
        </button>
      </div>
    </div>
  {:else if outcomeEnded}
    <!-- The end of a fight (spec §10.13): the sheet is replaced by the outcome block, and the
       round that ended it takes its place in the log below instead of staying "the current
       sheet" awaiting an `Apply` that will never come. -->
    <OutcomeBlock
      finalState={battleState}
      fightStartState={snapshots[0] ?? battleState}
      autosaveId={finishedFightAutosaveId}
      {onNameFight}
    />
  {:else}
    <!-- The head (spec §10.6): a one-line summary, expandable, auto-expanded when it has something
       to say. -->
    <div>
      <button
        type="button"
        class="flex w-full items-center justify-between gap-2 text-left"
        aria-expanded={headOpen}
        onclick={() => (headExpanded = !headExpanded)}
      >
        <span>
          {m.round_sheet_head_summary({ round: roundNumber, count: participatingCount })}
          {#if frozen !== null && creatureShown}
            &middot; {m.round_sheet_applied_round()}
          {/if}
        </span>
        <span aria-hidden="true">{headOpen ? '▴' : '▾'}</span>
      </button>
      {#if headOpen}
        <div class="mt-2 flex flex-col gap-2 border-t border-(--color-rule) pt-2 text-sm">
          <div class="flex items-end gap-2">
            <NumberField
              value={roundNumber}
              min={1}
              max={999}
              disabled={inert}
              label={m.round_sheet_round_label()}
              onchange={(value) => onEditBattleState((s) => ({ ...s, round: value - 1 }))}
            />
            <HelpButton topic="round-setter" label={m.round_sheet_round_label()} />
          </div>
          <label class="flex items-center gap-2">
            <input
              type="checkbox"
              checked={battleState.dieTrainWaits}
              disabled={autopilot}
              onchange={(e) =>
                onEditBattleState((s) => ({
                  ...s,
                  dieTrainWaits: (e.target as HTMLInputElement).checked,
                }))}
            />
            {m.round_sheet_die_train_wait_label()}
            <HelpButton topic="die-train" label={m.round_sheet_die_train_wait_label()} />
          </label>
          <!-- Hours and overtime paid this round (spec §10.6), per hero in the rows below: both are
             counted off the round's own answers, so a leave or a withdrawal answered retroactively
             takes its hour back with it. -->
          <p class="flex items-center gap-2 text-(--color-ink-soft)">
            {m.round_sheet_head_hours_label()}
            <HelpButton topic="hours" label={m.round_sheet_head_hours_label()} />
          </p>
          <p class="flex items-center gap-2 text-(--color-ink-soft)">
            {m.round_sheet_participating_heading()}
            <HelpButton topic="next-hero" label={m.round_sheet_participating_heading()} />
          </p>
          <!-- One grid across every hero row (each row is `contents`, so its three cells join the
             parent's columns): the name, what the round charged him, and his two actions each line
             up down the head instead of drifting with the width of the name above. Narrow, that
             becomes one stacked row per hero — see the container query below. -->
          <div class="head-rows">
            <div class="head-grid">
              {#each roundHeroes.filter((h) => h.participating) as hero (hero.kind)}
                {const mods = $derived(modifierText(hero, progress))}
                <div class="head-row">
                  <span>{HERO_EMOJI[hero.kind]} {heroLabel(hero.kind)}</span>
                  <span class="text-xs text-(--color-ink-soft)">
                    {#if memory.overtimePaid.has(hero.kind)}
                      {m.round_sheet_head_overtime_paid()}
                    {:else if memory.hoursPaid.has(hero.kind)}
                      {m.round_sheet_head_hour_paid()}
                    {/if}
                    {#if mods !== null}
                      &middot; <strong class="nums">{mods}</strong>
                    {/if}
                  </span>
                  <div class="flex flex-wrap gap-2">
                    <button
                      type="button"
                      class="selector-tab"
                      disabled={!canAnswer('DP-RETREAT', hero.kind)}
                      onclick={() => answerFor(hero.kind, 'DP-RETREAT', 'leave')}
                    >
                      {m.round_sheet_leave_action()}
                    </button>
                    <button
                      type="button"
                      class="selector-tab"
                      disabled={!canAnswer('DP-OVERTIME', hero.kind)}
                      onclick={() => answerFor(hero.kind, 'DP-OVERTIME', 'withdraw')}
                    >
                      {m.round_sheet_withdraw_action()}
                    </button>
                  </div>
                </div>
              {/each}
            </div>
          </div>
        </div>
      {/if}
    </div>

    {@render marginalLines(roundNumber)}

    <!-- The die train's chip radiogroup (spec §10.7, §13.10): a closed set of alternatives, not a
       scale — the black die's four value-chips (`6, 8, 10, 12`) versus the track's twenty
       positions is the instructive pair the spec draws (§13.10). The radiogroup's own built-in
       announcement of a chip's position ("6, 3 von 4") *is* the number-key mapping below, so
       nothing here narrates it separately. Shared between the archer's live control and the
       post-hoc reveal, which is the entire reason it is a snippet rather than duplicated markup. -->
    {#snippet dieChips(
      die: 'd6' | 'black',
      selected: number,
      groupLabel: string,
      groupIndex: number,
      onChoose: (value: number) => void,
    )}
      {const values = $derived(legalDieValues(die))}
      <div
        role="radiogroup"
        aria-label={groupLabel}
        class="flex flex-wrap gap-1"
        bind:this={trainChipGroups[groupIndex]}
        tabindex="-1"
        onkeydown={(e) => {
          const position = Number(e.key);
          if (!Number.isInteger(position) || position < 1 || position > values.length) return;
          const value = values[position - 1];
          if (value !== undefined) onChoose(value);
        }}
      >
        {#each values as value (value)}
          <button
            type="button"
            role="radio"
            aria-checked={value === selected}
            tabindex={value === selected ? 0 : -1}
            class="selector-tab"
            class:font-bold={value === selected}
            onclick={() => onChoose(value)}
          >
            {value}
          </button>
        {/each}
      </div>
    {/snippet}

    <!-- One row affordance as an icon toggle, styled like the hero panel's items: pressed when
       this round answered it with `on`; pressing it again answers the uneventful default. -->
    {#snippet toggle(
      hero: HeroKind,
      id: RowDecisionId,
      emoji: string,
      text: string,
      label: string,
      on: Answer['value'],
      off: Answer['value'],
    )}
      {const pressed = $derived(sameValue(answeredValue(id, hero), on))}
      <button
        type="button"
        class="item-toggle"
        class:item-toggle-off={!pressed}
        aria-pressed={pressed}
        aria-label={label}
        disabled={inert}
        onclick={() =>
          answerRow(hero, rowDecision(id, hero), {
            id,
            value: pressed ? off : on,
            ...human,
          } as Answer)}
      >
        <span aria-hidden="true">{emoji}</span>
        {text}
      </button>
    {/snippet}

    <!-- The sheet (spec §10.2): one row per participating hero, the creature last. -->
    <div class="flex flex-col divide-y divide-(--color-rule)">
      {#each rows as row (row.hero)}
        {const cd = $derived(currentDecision)}
        <div
          class="flex flex-wrap items-center justify-between gap-2 py-2"
          aria-current={row.state === 'current' ? 'step' : undefined}
          class:font-bold={row.state === 'current'}
        >
          <!-- The row heading is what `Next` moves focus to (spec §13.10), and pressing it makes
             this row the current one (spec §10.6). -->
          <h3 class="text-base font-normal">
            <button
              type="button"
              class="text-left"
              disabled={inert}
              aria-label={m.round_sheet_row_select({ hero: heroLabel(row.hero) })}
              bind:this={rowHeadings[row.hero]}
              onclick={() => selectRow(row.hero)}
            >
              {HERO_EMOJI[row.hero]}
              {heroLabel(row.hero)}
            </button>
          </h3>
          <span class="nums">
            {#if policyHeroes.has(row.hero)}
              <span class="text-xs text-(--color-ink-soft)">{m.round_sheet_policy_chose()}</span>
            {/if}
            {rowStateLabel(row)}
          </span>
        </div>
        {#if !inert && row.state === 'current' && cd?.id === 'DP-ARCHER-STOP' && cd.hero === row.hero}
          {const archerDrawIndex = $derived(cd.roundProgress.drawIndex - 1)}
          {const archerOverride = $derived(battleState.roundDieOverrides[archerDrawIndex] ?? null)}
          <div class="flex flex-wrap items-center gap-2 py-2 pl-4 text-sm">
            {@render dieChips(
              'd6',
              archerOverride !== null ? archerOverride.value : cd.die,
              m.round_sheet_die_train_group_label({
                hero: heroLabel(row.hero),
                index: 1,
                count: 1,
              }),
              archerDrawIndex,
              (value) => {
                const natural = archerOverride !== null ? archerOverride.replacedValue : cd.die;
                onEditBattleState((s) => ({
                  ...s,
                  roundDieOverrides: chooseDie(s, archerDrawIndex, natural, value),
                }));
              },
            )}
            <button
              type="button"
              class="selector-tab"
              bind:this={archerControl}
              onclick={() => answerArcherStop('continue')}
            >
              {m.round_sheet_archer_continue()}
            </button>
            <button type="button" class="selector-tab" onclick={() => answerArcherStop('stop')}>
              {m.round_sheet_archer_stop()}
            </button>
          </div>
        {/if}
        {#if revealHero === row.hero && revealDice !== null}
          {const die = $derived(revealDice[revealCursor])}
          {const groupLabel = $derived(
            m.round_sheet_die_train_group_label({
              hero: heroLabel(row.hero),
              index: revealCursor + 1,
              count: revealDice.length,
            }),
          )}
          {#if die !== undefined}
            <div class="flex flex-wrap items-center gap-2 py-2 pl-4 text-sm">
              <span class="text-(--color-ink-soft)">{groupLabel}</span>
              {@render dieChips(
                die.die,
                die.override ?? die.natural,
                groupLabel,
                die.drawIndex,
                (value) => void chooseTrainDie(row.hero, die, value),
              )}
            </div>
          {/if}
        {/if}
        {#if revealHero !== row.hero && row.state === 'done'}
          {const landedDice = $derived(revealDiceFor(row.hero))}
          {#if landedDice !== null && landedDice.length > 0}
            <!-- Tap-to-edit (spec §10.3, §10.7's "tapping any die starts the train from there"):
               every landed die stays a tap target for the rest of the round, whether or not the
               train waited for it originally — tapping one reopens the reveal positioned there,
               and `chooseTrainDie` carries the train forward through the rest of the row exactly
               as if it had stopped there in the first place. -->
            <div class="flex flex-wrap items-center gap-1 py-1 pl-4 text-xs">
              {#each landedDice as die, i (die.drawIndex)}
                <button
                  type="button"
                  class="selector-tab"
                  disabled={inert}
                  aria-label={m.round_sheet_die_train_edit_label({
                    hero: heroLabel(row.hero),
                    index: i + 1,
                    count: landedDice.length,
                    value: die.override ?? die.natural,
                  })}
                  onclick={() => startTrainAt(row.hero, i)}
                >
                  {die.override ?? die.natural}
                </button>
              {/each}
            </div>
          {/if}
        {/if}

        <!-- Row affordances (spec §10.5): "tappable whenever" — reachable whether the round is
           currently paused on this decision or has already auto-defaulted past it. Each control
           only appears once `findRowDecision` confirms the round has actually reached it this
           round; there is nothing to answer before then (spec §10.6's "which hero rolls next
           needs no UI" does not extend to answering a decision the round has not yielded yet). -->
        {const runestone = $derived(findRowDecision(rowDecision('DP-RUNESTONE', row.hero)))}
        {#if runestone !== null && row.state !== 'not-started'}
          <div class="flex flex-wrap items-center gap-2 py-1 pl-4 text-xs">
            {@render toggle(
              row.hero,
              'DP-RUNESTONE',
              ITEM_EMOJI.runeStones,
              m.item_rune_stones(),
              m.round_sheet_runestone_black_die(),
              'black-die',
              'own-dice',
            )}
            <HelpButton topic="runestones" label={m.item_rune_stones()} />
          </div>
        {/if}
        {const brew = $derived(findRowDecision(rowDecision('DP-BREW', row.hero)))}
        {#if brew?.id === 'DP-BREW' && row.state === 'done'}
          <div class="flex flex-col gap-1 py-1 pl-4 text-xs">
            <div class="flex flex-wrap items-center gap-2">
              <span class="nums">{brew.doubledValue}</span>
              {@render toggle(
                row.hero,
                'DP-BREW',
                ITEM_EMOJI.brew,
                m.item_brew(),
                m.round_sheet_brew_drink(),
                'drink',
                'decline',
              )}
              <HelpButton topic="brew" label={m.item_brew()} />
            </div>
            <!-- The rules remark (spec §10.3), on the notes row of the affordance it remarks on:
               a plain, undismissable note about play order, never a validate() issue — it
               remarks on an *action* the table might take, not on the state. -->
            <p role="note" class="text-(--color-ink-soft)">{m.round_sheet_rules_remark_brew()}</p>
          </div>
        {/if}
        {const herb = $derived(findRowDecision(rowDecision('DP-HERB', row.hero)))}
        {#if herb?.id === 'DP-HERB' && row.state === 'done'}
          <div class="flex flex-wrap items-center gap-2 py-1 pl-4 text-xs">
            {#each herb.availableTokens as token (token.tokenIndex)}
              {@render toggle(
                row.hero,
                'DP-HERB',
                ITEM_EMOJI.herb,
                `${m.item_herb()} +${token.bonus}`,
                m.round_sheet_herb_use({ bonus: token.bonus }),
                { decision: 'use', tokenIndex: token.tokenIndex },
                { decision: 'none' },
              )}
            {/each}
            <HelpButton topic="herb" label={m.item_herb()} />
          </div>
        {/if}
        {const shield = $derived(findRowDecision(rowDecision('DP-SHIELD', row.hero)))}
        {#if shield?.id === 'DP-SHIELD' && row.state === 'done'}
          <div class="flex flex-wrap items-center gap-2 py-1 pl-4 text-xs">
            <span class="nums">{shield.lossIfUnshielded}</span>
            {@render toggle(
              row.hero,
              'DP-SHIELD',
              ITEM_EMOJI.shield,
              m.item_shield(),
              m.round_sheet_shield_raise(),
              'shield',
              'no-shield',
            )}
            <HelpButton topic="shield" label={m.item_shield()} />
          </div>
        {/if}
        {const flip = $derived(findRowDecision(rowDecision('DP-WIZARD-FLIP', row.hero)))}
        {#if flip?.id === 'DP-WIZARD-FLIP' && row.state === 'done'}
          <div class="flex flex-wrap items-center gap-2 py-1 pl-4 text-xs">
            {#each flip.keptDice as face, dieIndex (dieIndex)}
              {@render toggle(
                row.hero,
                'DP-WIZARD-FLIP',
                HERO_EMOJI.wizard,
                m.round_sheet_wizard_flip_action({ value: String(face) }),
                m.round_sheet_wizard_flip_action({ value: String(face) }),
                { decision: 'flip', dieIndex },
                { decision: 'decline' },
              )}
            {/each}
            {#if showWizardFlipHint}
              {const threshold = $derived(wizardFlipThreshold(flip).threshold)}
              <span class="nums text-(--color-ink-soft)">
                {m.round_sheet_wizard_flip_hint({ value: threshold.toFixed(2) })}
              </span>
            {/if}
          </div>
        {/if}
      {/each}
      <!-- The creature is the last row (spec §10.2); it rolls after every hero, so it carries a
         number only once the round has closed. -->
      <div class="flex flex-wrap items-center justify-between gap-2 py-2 text-(--color-ink-soft)">
        <span>{PANEL_EMOJI.creature} {m.panel_creature()}</span>
        <span class="nums">
          {committedCreature === null ? m.round_sheet_not_started() : String(committedCreature)}
        </span>
      </div>
      {#if creatureDice !== null && creatureDice.length > 0}
        {const creatureDie = $derived(
          creatureCursor === null ? undefined : creatureDice[creatureCursor],
        )}
        {#if creatureDie !== undefined && creatureCursor !== null}
          {const groupLabel = $derived(
            m.round_sheet_die_train_group_label({
              hero: m.panel_creature(),
              index: creatureCursor + 1,
              count: creatureDice.length,
            }),
          )}
          <div class="flex flex-wrap items-center gap-2 py-2 pl-4 text-sm">
            <span class="text-(--color-ink-soft)">{groupLabel}</span>
            {@render dieChips(
              creatureDie.die,
              creatureDie.override ?? creatureDie.natural,
              groupLabel,
              creatureDie.drawIndex,
              (value) => void chooseCreatureDie(creatureDie, value),
            )}
          </div>
        {:else}
          <div class="flex flex-wrap items-center gap-1 py-1 pl-4 text-xs">
            {#each creatureDice as die, i (die.drawIndex)}
              <button
                type="button"
                class="selector-tab"
                disabled={inert}
                aria-label={m.round_sheet_die_train_edit_label({
                  hero: m.panel_creature(),
                  index: i + 1,
                  count: creatureDice.length,
                  value: die.override ?? die.natural,
                })}
                onclick={() => void openCreatureDie(i)}
              >
                {die.override ?? die.natural}
              </button>
            {/each}
          </div>
        {/if}
      {/if}
      <!-- The dragon's card (spec §9.4): a row of its own, after the creature has rolled. -->
      {#if !inert && creatureShown && currentDecision?.id === 'DP-CARD'}
        {#key `${battleState.round}:${currentDecision.card}`}
          <DragonCardRow
            point={currentDecision}
            stack={battleState.creature.dragonCards}
            cardWillpowerGain={battleState.creature.cardWillpowerGain}
            onPickCard={pickCard}
            onResolve={resolveCard}
          />
        {/key}
      {:else if frozen?.card && creatureShown}
        <DragonCardSummary
          card={frozen.card}
          cardWillpowerGain={battleState.creature.cardWillpowerGain}
        />
      {/if}
    </div>

    <!-- The foot (spec §10.8): the committed line, counting only what has landed. The em dash is a
       template literal, not a message-catalogue entry (matches `RunRail`'s own `&mdash;`): the
       catalogue stays within the latin-1 subset spec §13.8 ships one font file for. -->
    <p class="nums text-sm">
      {m.round_sheet_foot_heroes({
        value: committedHeroes === null ? '—' : String(committedHeroes),
      })}
      &middot;
      {m.round_sheet_foot_creature({
        value: committedCreature === null ? '—' : String(committedCreature),
      })}
    </p>
    {#if projection !== null}
      <p class="nums flex items-center gap-2 text-xs text-(--color-ink-soft)">
        {m.round_sheet_foot_projected({
          group: formatNumber(projection.groupValue),
          creature: formatNumber(projection.creatureValue),
        })}
        <HelpButton topic="advisory-projected" label={m.round_sheet_foot_projected_label()} />
      </p>
    {/if}
  {/if}

  <!-- One row of actions: forward and back on the left with one `?` for both, a new battle on
       the right. Step back is unbounded (CONTEXT.md): to this round's start while it is under
       way or held for `Apply`, otherwise a whole round. -->
  {#if viewRound === null && !roundBroken}
    {const canStepBack = $derived(roundInProgress || frozen !== null || snapshots.length > 0)}
    <div class="flex flex-wrap items-center gap-2">
      {#if outcomeEnded}
        <!-- nothing forward once the battle has ended -->
      {:else if frozen !== null && creatureShown}
        <button type="button" class="selector-tab" bind:this={applyControl} onclick={applyRound}>
          {m.round_sheet_apply()}
        </button>
      {:else if autopilot}
        <button type="button" class="selector-tab" onclick={onAdvance}>
          {m.round_sheet_advance_round()}
        </button>
        <button type="button" class="selector-tab" onclick={onAdvanceToEnd}>
          {m.round_sheet_advance_to_end()}
        </button>
      {:else if currentDecision !== null || !creatureShown}
        <button
          type="button"
          class="selector-tab"
          disabled={revealHero !== null ||
            creatureCursor !== null ||
            (creatureShown && currentDecision?.id === 'DP-CARD')}
          bind:this={nextControl}
          onclick={next}
        >
          {m.round_sheet_next()}
        </button>
      {/if}
      {#if canStepBack}
        <button type="button" class="selector-tab" onclick={stepBack}>
          {roundInProgress || frozen !== null
            ? m.round_sheet_back_to_round_start()
            : m.round_sheet_step_back()}
        </button>
      {/if}
      {#if !outcomeEnded || canStepBack}
        <HelpButton topic="step-back" label={m.round_sheet_step_back()} />
      {/if}
      <span class="grow"></span>
      <button
        type="button"
        class="selector-tab"
        disabled={!canStartNewBattle}
        onclick={outcomeEnded ? onNextBattle : onNewBattle}
      >
        {outcomeEnded ? m.next_battle() : m.new_battle()}
      </button>
    </div>
  {/if}

  <!-- Focus contract (spec §10.5): every other change is announced politely and steals nothing. -->
  <p aria-live="polite" class="sr-only">{announcement}</p>
</div>

<style>
  /* Same container-query idiom as `SelectorRow`/`HeroRoster`, and the same reason: spec §13.8's
     text-size setting is invisible to a media query, so a head that fits at 390 px / 16 px pushes
     its second action off the panel at 390 px / 24 px. Wide, the three cells line up down the
     head; narrow, each hero becomes one wrapping row. */
  .head-rows {
    container-type: inline-size;
  }

  .head-grid {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    column-gap: 0.75rem;
    row-gap: 0.5rem;
  }

  .head-row {
    display: contents;
  }

  @container (max-width: 26em) {
    .head-grid {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    .head-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }
  }
</style>
