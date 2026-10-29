<script lang="ts">
  import { tick, untrack } from 'svelte';
  import {
    effectiveWillpower,
    type Answer,
    type BattleState,
    type DecisionPoint,
    type HerbValue,
    type HeroKind,
    type HeroState,
    type RoundProgress,
    type StepResult,
    type WizardFlipValue,
  } from '../engine';
  import { heroLabel, m } from '../i18n';
  import type { MarginalNote } from '../state';
  import { HERO_EMOJI, PANEL_EMOJI } from './emoji';
  import NumberField from './NumberField.svelte';
  import OutcomeBlock from './OutcomeBlock.svelte';
  import {
    activeRowHero,
    buildRows,
    chooseDie,
    committedHeroesValue,
    completedRoundNumbers,
    creatureRowValue,
    defaultAnswerFor,
    dieTrainReveal,
    findAnswerIndex,
    frozenRoundFrom,
    heroRowValue,
    isBlocking,
    legalDieValues,
    peekCurrentDecision,
    rewindIndexForRow,
    sheetMemoryFromAnswers,
    type DieTrainDie,
    type FrozenRound,
    type RoundSheetHeroRow,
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
  let frozen = $state<FrozenRound | null>(null);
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
      if (wentBackwards) {
        frozen = null;
        latestProgress = null;
        revealHero = null;
        revealCursor = 0;
      }
    }
  });

  const currentDecision = $derived(frozen === null ? peekCurrentDecision(battleState) : null);
  /** A frozen round is a record, not a form: its affordances are spent and its edits belong to the
   *  round now starting. Re-opening an applied round is step-back's job (spec §10.10, ticket 17). */
  const readOnly = $derived(frozen !== null);
  const liveMemory = $derived(sheetMemoryFromAnswers(battleState));
  const memory = $derived(frozen?.memory ?? liveMemory);
  const roundHeroes = $derived(frozen?.heroes ?? battleState.heroes);
  const progress = $derived(frozen?.progress ?? latestProgress);
  /** The row currently being revealed, one die at a time (spec §10.7) — `null` outside a reveal. */
  const revealDice = $derived(
    revealHero === null || progress === null
      ? null
      : dieTrainReveal(progress, revealHero, battleState.roundDieOverrides),
  );
  const rows = $derived(
    frozen?.rows ??
      buildRows(
        battleState.heroes,
        latestProgress,
        currentDecision,
        liveMemory.leftHeroes,
        liveMemory.withdrawnHeroes,
      ),
  );
  const allyBonus = $derived(
    (battleState.allies.thorald ? 4 : 0) + (battleState.allies.dwarves ? 4 : 0),
  );
  const committedHeroes = $derived(committedHeroesValue(rows, allyBonus));
  const committedCreature = $derived(creatureRowValue(progress));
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

  function marginalNotesFor(round: number): MarginalNote[] {
    return marginalNotes.filter((note) => note.round === round);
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

  /** This round's temporary modifiers for `hero` (spec §10.6's "each hero's temporary modifier"):
   *  the round's own progress where it has any — a herb spent this round is already in
   *  `strModifier` there — falling back to the round-start values a config edit put on him.
   *  Shared by the live head (`progress`) and a past round's log entry (`past.progress`) — both
   *  read the same `RoundProgressHero.wpModifier`/`strModifier`, captured before `RCLOSE` clears
   *  them, so this is one function rather than a live version and a log version. */
  function modifiersOf(
    hero: HeroState,
    fromRoundProgress: RoundProgress | null,
  ): { willpower: number; strength: number } {
    const fromProgress = fromRoundProgress?.heroes.find((p) => p.hero === hero.kind);
    return {
      willpower: fromProgress?.wpModifier ?? hero.wpModifier,
      strength: fromProgress?.strModifier ?? hero.strModifier,
    };
  }

  function rowsFor(point: DecisionPoint | null): RoundSheetHeroRow[] {
    const fresh = sheetMemoryFromAnswers(battleState);
    return buildRows(
      battleState.heroes,
      latestProgress,
      point,
      fresh.leftHeroes,
      fresh.withdrawnHeroes,
    );
  }

  /** Gives one answer and keeps the sheet's own two snapshots in step with it. Returns whether the
   *  round committed — in which case it is now frozen and nothing more may be answered into it.
   *
   *  The frozen sheet is built from the values that existed *before* the commit (the round's
   *  starting roster, its answers including this one) plus `roundProgress` from the result, which
   *  the engine captures after the creature's roll and before the loss is applied. Reading any of
   *  it back off the committed `battleState` would show the aftermath instead of the round. */
  function submit(answer: Answer, at?: number): boolean {
    const roundStartHeroes = battleState.heroes;
    const roundNumberBefore = battleState.round + 1;
    const answersAfter =
      at === undefined
        ? [...battleState.roundAnswers, answer]
        : [...battleState.roundAnswers.slice(0, at), answer];
    const memoryAfter = sheetMemoryFromAnswers({ ...battleState, roundAnswers: answersAfter });

    const result = onStep(answer, at);
    if (result.kind === 'awaiting') {
      latestProgress = result.at.roundProgress;
      return false;
    }
    frozen = {
      round: roundNumberBefore,
      progress: result.roundProgress,
      rows: buildRows(
        roundStartHeroes,
        result.roundProgress,
        null,
        memoryAfter.leftHeroes,
        memoryAfter.withdrawnHeroes,
      ),
      memory: memoryAfter,
      heroes: roundStartHeroes,
    };
    latestProgress = null;
    return true;
  }

  /** A round has far fewer decisions than this (spec §10.7: ~15 dice a round); the bound only
   *  exists so a `stop` predicate that never becomes true cannot hang the tab. */
  const MAX_AUTO_ANSWERS = 500;

  /** Auto-answers every non-blocking decision with `play`'s fixed default until `stop` says the
   *  sheet has arrived, a blocking moment lands (spec §10.5: the archer's roll-again/stop), or the
   *  round commits. `stop` is handed rows re-derived from a *fresh* `buildRows` after each answer
   *  rather than `point.hero`, because R1 (`DP-RETREAT`/`DP-OVERTIME`) runs for every hero, in
   *  hero order, entirely before R3 (dice) begins for anyone (`battle.ts`'s `runRound`) — so a
   *  single `Next` from a fresh round has to walk every hero's R1 silently before the *first*
   *  hero's dice ever land, and stopping on the pending decision's hero changing would stop one
   *  full row short of spec §10.5's "the current hero's dice land." */
  function pump(stop: (rows: RoundSheetHeroRow[]) => boolean): void {
    for (let guard = 0; guard < MAX_AUTO_ANSWERS; guard += 1) {
      if (frozen !== null) return;
      const point = peekCurrentDecision(battleState);
      if (point === null) return;
      latestProgress = point.roundProgress;
      if (isBlocking(point) || stop(rowsFor(point))) return;
      if (submit(defaultAnswerFor(point))) return;
    }
  }

  function rowIsResolved(row: RoundSheetHeroRow | undefined): boolean {
    return row === undefined || (row.state !== 'current' && row.state !== 'not-started');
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
    if (frozen !== null) {
      applyControl?.focus();
      return;
    }
    if (currentDecision?.id === 'DP-ARCHER-STOP') {
      archerControl?.focus();
      return;
    }
    const live = activeRowHero(rows);
    if (live !== null) rowHeadings[live]?.focus();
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
    return progress === null ? null : dieTrainReveal(progress, hero, battleState.roundDieOverrides);
  }

  /** "Tapping any die starts the train from there" (spec §10.7) and "every landed die is
   *  tap-to-edit" (§10.3) — the same reveal the train itself steps through, just opened directly
   *  on the tapped die instead of at index 0. Positioned exactly like `beginRevealOrSettle`, but
   *  never falls through to `settle`: a die already landed has nothing left to auto-resolve, and
   *  tapping it is itself the decision to reopen it, regardless of whether the per-battle toggle
   *  is waiting (§10.3's "editable until Apply" applies whether or not the train blocks). */
  function startTrainAt(hero: HeroKind, cursor: number): void {
    if (readOnly) return;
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
    onEditBattleState((s) => ({
      ...s,
      roundDieOverrides: chooseDie(s, die.drawIndex, die.natural, value),
    }));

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
    pumpUntilResolved(startHero);
    void beginRevealOrSettle(startHero);
  }

  /** Spec §10.6's "tapping a hero's row makes it the current row" — which hero rolls next needs no
   *  UI beyond the sheet itself. Forwards, that is exactly repeated `Next`: the rows in between
   *  resolve on their defaults, and a blocking moment still stops it. Backwards, the round rewinds
   *  to before that row's die landed (`rewindIndexForRow`), which discards what came after it
   *  exactly as any other within-round reanswer does (spec §10.3). */
  function selectRow(hero: HeroKind): void {
    if (readOnly || revealHero !== null) return;
    const row = rows.find((r) => r.hero === hero);
    if (row === undefined || row.state === 'current') return;
    if (row.state === 'done') {
      const at = rewindIndexForRow(battleState, hero);
      const answer = at === null ? undefined : battleState.roundAnswers[at];
      if (at === null || answer === undefined) return;
      submit(answer, at);
      void settle(null);
      return;
    }
    if (row.state === 'not-started') {
      pump((freshRows) => activeRowHero(freshRows) === hero);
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
    if (readOnly || revealHero !== null) return;
    const at =
      currentDecision !== null && matches(currentDecision)
        ? undefined
        : (findAnswerIndex(battleState, matches) ?? undefined);
    if (at === undefined && (currentDecision === null || !matches(currentDecision))) return;
    if (!submit(answer, at)) pumpUntilResolved(hero);
    void settle(hero);
  }

  /** The decision `matches` currently refers to — pending or already answered — for a row
   *  affordance to read its own options/state off (e.g. the brew's doubled value, the herb's
   *  available tokens). `null` if the round has not reached it yet this round. */
  function findRowDecision(matches: (point: DecisionPoint) => boolean): DecisionPoint | null {
    if (readOnly) return null;
    if (currentDecision !== null && matches(currentDecision)) return currentDecision;
    const index = findAnswerIndex(battleState, matches);
    if (index === null) return null;
    const truncated: BattleState = {
      ...battleState,
      roundAnswers: battleState.roundAnswers.slice(0, index),
    };
    return peekCurrentDecision(truncated);
  }

  function answerArcherStop(value: 'stop' | 'continue'): void {
    if (revealHero !== null) return;
    const hero = activeRowHero(rows);
    if (!submit({ id: 'DP-ARCHER-STOP', value, answerer: 'human', rationale: { kind: 'human' } })) {
      pumpUntilResolved(hero);
    }
    void settle(hero);
  }

  const human = { answerer: 'human' as const, rationale: { kind: 'human' as const } };

  function answerLeave(hero: HeroKind): void {
    answerRow(hero, (p) => p.id === 'DP-RETREAT' && p.hero === hero, {
      id: 'DP-RETREAT',
      value: 'leave',
      ...human,
    });
  }

  function answerWithdraw(hero: HeroKind): void {
    answerRow(hero, (p) => p.id === 'DP-OVERTIME' && p.hero === hero, {
      id: 'DP-OVERTIME',
      value: 'withdraw',
      ...human,
    });
  }

  function canAnswer(matches: (point: DecisionPoint) => boolean): boolean {
    return findRowDecision(matches) !== null;
  }

  function answerRunestone(hero: HeroKind, value: 'own-dice' | 'black-die'): void {
    answerRow(hero, (p) => p.id === 'DP-RUNESTONE' && p.hero === hero, {
      id: 'DP-RUNESTONE',
      value,
      ...human,
    });
  }

  function answerBrew(hero: HeroKind, value: 'drink' | 'decline'): void {
    answerRow(hero, (p) => p.id === 'DP-BREW' && p.hero === hero, {
      id: 'DP-BREW',
      value,
      ...human,
    });
  }

  function answerHerb(hero: HeroKind, tokenIndex: number | null): void {
    const value: HerbValue =
      tokenIndex === null ? { decision: 'none' } : { decision: 'use', tokenIndex };
    answerRow(hero, (p) => p.id === 'DP-HERB' && p.hero === hero, {
      id: 'DP-HERB',
      value,
      ...human,
    });
  }

  function answerShield(hero: HeroKind, value: 'shield' | 'no-shield'): void {
    answerRow(hero, (p) => p.id === 'DP-SHIELD' && p.hero === hero, {
      id: 'DP-SHIELD',
      value,
      ...human,
    });
  }

  /** `dieIndex`, given, flips that landed die (spec §10.7's "tap a landed die → flip" — the
   *  engine already offers one legal option per kept die, `battle.ts`'s `offerWizardFlip`, so the
   *  sheet does not get to narrow that down to "the most recent one" on the operator's behalf).
   *  Omitted, this declines. */
  function answerWizardFlip(ownerHero: HeroKind, dieIndex?: number): void {
    const matches = (p: DecisionPoint) => p.id === 'DP-WIZARD-FLIP' && p.ownerHero === ownerHero;
    const value: WizardFlipValue =
      dieIndex === undefined ? { decision: 'decline' } : { decision: 'flip', dieIndex };
    answerRow(ownerHero, matches, { id: 'DP-WIZARD-FLIP', value, ...human });
  }

  /** Apply ends the round (spec §10.5): the engine committed it when its last decision was
   *  answered, and this is the operator's own acknowledgement that they are done reading it. The
   *  sheet then shows the round that has already started underneath. */
  function applyRound(): void {
    frozen = null;
    latestProgress = null;
    lastSeenRound = battleState.round;
  }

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

  function rowStateLabel(row: RoundSheetHeroRow): string {
    switch (row.state) {
      case 'left':
        return m.round_sheet_left_status();
      case 'withdrawn':
        return m.round_sheet_withdrawn_status();
      case 'not-started':
        return m.round_sheet_not_started();
      case 'current':
        return m.round_sheet_rolling_next();
      case 'done':
        return String(heroRowValue(row) ?? 0);
    }
  }
</script>

<div class="panel flex flex-col gap-3 p-4">
  <!-- Marginal lines (spec §10.12): a rewind or a mid-round config edit, inside the round they
       happened in — no bespoke styling, matching the head's own note treatment. Shared between
       the live/frozen sheet above and every past-round log entry below, rather than repeated
       markup — defined at the top level so both are in scope. -->
  {#snippet marginalLines(round: number)}
    {#each marginalNotesFor(round) as note (note.at)}
      <p role="note" class="text-xs text-(--color-ink-soft)">
        {note.kind === 'rewind' ? m.round_sheet_marginal_rewind() : m.round_sheet_marginal_config()}
      </p>
    {/each}
  {/snippet}
  {#if outcomeEnded}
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
          {#if readOnly}
            &middot; {m.round_sheet_applied_round()}
          {/if}
        </span>
        <span aria-hidden="true">{headOpen ? '▴' : '▾'}</span>
      </button>
      {#if headOpen}
        <div class="mt-2 flex flex-col gap-2 border-t border-(--color-rule) pt-2 text-sm">
          <NumberField
            value={roundNumber}
            min={1}
            max={999}
            disabled={readOnly}
            label={m.round_sheet_round_label()}
            decreaseLabel={m.numberfield_decrease({ field: m.round_sheet_round_label() })}
            increaseLabel={m.numberfield_increase({ field: m.round_sheet_round_label() })}
            onchange={(value) => onEditBattleState((s) => ({ ...s, round: value - 1 }))}
          />
          <label class="flex items-center gap-2">
            <input
              type="checkbox"
              checked={battleState.dieTrainWaits}
              onchange={(e) =>
                onEditBattleState((s) => ({
                  ...s,
                  dieTrainWaits: (e.target as HTMLInputElement).checked,
                }))}
            />
            {m.round_sheet_die_train_wait_label()}
          </label>
          <!-- Hours and overtime paid this round (spec §10.6). Both are counted off the round's own
             answers, so a leave or a withdrawal answered retroactively takes its hour back with
             it. -->
          <p class="text-(--color-ink-soft)">
            {m.round_sheet_head_hours_line({
              hours: memory.hoursPaid.size,
              overtime: memory.overtimePaid.size,
            })}
          </p>
          <p class="text-(--color-ink-soft)">{m.round_sheet_participating_heading()}</p>
          <!-- One grid across every hero row (each row is `contents`, so its three cells join the
             parent's columns): the name, what the round charged him, and his two actions each line
             up down the head instead of drifting with the width of the name above. Narrow, that
             becomes one stacked row per hero — see the container query below. -->
          <div class="head-rows">
            <div class="head-grid">
              {#each roundHeroes.filter((h) => h.participating) as hero (hero.kind)}
                {@const mods = modifiersOf(hero, progress)}
                <div class="head-row">
                  <span>{HERO_EMOJI[hero.kind]} {heroLabel(hero.kind)}</span>
                  <span class="text-xs text-(--color-ink-soft)">
                    {#if memory.overtimePaid.has(hero.kind)}
                      {m.round_sheet_head_overtime_paid()}
                    {:else if memory.hoursPaid.has(hero.kind)}
                      {m.round_sheet_head_hour_paid()}
                    {/if}
                    {#if mods.willpower !== 0 || mods.strength !== 0}
                      &middot;
                      <strong class="nums">
                        {m.round_sheet_head_modifier({
                          willpower:
                            mods.willpower >= 0 ? `+${mods.willpower}` : String(mods.willpower),
                          strength:
                            mods.strength >= 0 ? `+${mods.strength}` : String(mods.strength),
                        })}
                      </strong>
                    {/if}
                  </span>
                  <div class="flex flex-wrap gap-2">
                    <button
                      type="button"
                      class="selector-tab"
                      disabled={!canAnswer((p) => p.id === 'DP-RETREAT' && p.hero === hero.kind)}
                      onclick={() => answerLeave(hero.kind)}
                    >
                      {m.round_sheet_leave_action()}
                    </button>
                    <button
                      type="button"
                      class="selector-tab"
                      disabled={!canAnswer((p) => p.id === 'DP-OVERTIME' && p.hero === hero.kind)}
                      onclick={() => answerWithdraw(hero.kind)}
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
      {@const values = legalDieValues(die)}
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

    <!-- The sheet (spec §10.2): one row per participating hero, the creature last. -->
    <div class="flex flex-col divide-y divide-(--color-rule)">
      {#each rows as row (row.hero)}
        {@const cd = currentDecision}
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
              disabled={readOnly}
              aria-label={m.round_sheet_row_select({ hero: heroLabel(row.hero) })}
              bind:this={rowHeadings[row.hero]}
              onclick={() => selectRow(row.hero)}
            >
              {HERO_EMOJI[row.hero]}
              {heroLabel(row.hero)}
            </button>
          </h3>
          <span class="nums">{rowStateLabel(row)}</span>
        </div>
        {#if row.state === 'current' && cd?.id === 'DP-ARCHER-STOP' && cd.hero === row.hero}
          {@const archerDrawIndex = cd.roundProgress.drawIndex - 1}
          {@const archerOverride = battleState.roundDieOverrides[archerDrawIndex] ?? null}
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
          {@const die = revealDice[revealCursor]}
          {#if die !== undefined}
            <div class="flex flex-wrap items-center gap-2 py-2 pl-4 text-sm">
              <span class="text-(--color-ink-soft)">
                {m.round_sheet_die_train_group_label({
                  hero: heroLabel(row.hero),
                  index: revealCursor + 1,
                  count: revealDice.length,
                })}
              </span>
              {@render dieChips(
                die.die,
                die.override ?? die.natural,
                m.round_sheet_die_train_group_label({
                  hero: heroLabel(row.hero),
                  index: revealCursor + 1,
                  count: revealDice.length,
                }),
                die.drawIndex,
                (value) => void chooseTrainDie(row.hero, die, value),
              )}
            </div>
          {/if}
        {/if}
        {#if revealHero !== row.hero}
          {@const landedDice =
            progress === null
              ? null
              : dieTrainReveal(progress, row.hero, battleState.roundDieOverrides)}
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
                  disabled={readOnly}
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
        {@const heroState = battleState.heroes.find((h) => h.kind === row.hero)}
        {#if heroState?.items.runeStones}
          {@const dp = findRowDecision((p) => p.id === 'DP-RUNESTONE' && p.hero === row.hero)}
          {#if dp?.id === 'DP-RUNESTONE'}
            <div class="flex flex-wrap items-center gap-2 py-1 pl-4 text-xs">
              <button
                type="button"
                class="selector-tab"
                onclick={() => answerRunestone(row.hero, 'own-dice')}
              >
                {m.round_sheet_runestone_own_dice()}
              </button>
              <button
                type="button"
                class="selector-tab"
                onclick={() => answerRunestone(row.hero, 'black-die')}
              >
                {m.round_sheet_runestone_black_die()}
              </button>
            </div>
          {/if}
        {/if}
        {#if heroState !== undefined && heroState.items.brewPortions > 0}
          {@const dp = findRowDecision((p) => p.id === 'DP-BREW' && p.hero === row.hero)}
          {#if dp?.id === 'DP-BREW'}
            <div class="flex flex-col gap-1 py-1 pl-4 text-xs">
              <div class="flex flex-wrap items-center gap-2">
                <span class="nums">{dp.doubledValue}</span>
                <button
                  type="button"
                  class="selector-tab"
                  onclick={() => answerBrew(row.hero, 'drink')}
                >
                  {m.round_sheet_brew_drink()}
                </button>
                <button
                  type="button"
                  class="selector-tab"
                  onclick={() => answerBrew(row.hero, 'decline')}
                >
                  {m.round_sheet_brew_decline()}
                </button>
              </div>
              <!-- The rules remark (spec §10.3), on the notes row of the affordance it remarks on:
                 a plain, undismissable note about play order, never a validate() issue — it
                 remarks on an *action* the table might take, not on the state. -->
              <p role="note" class="text-(--color-ink-soft)">{m.round_sheet_rules_remark_brew()}</p>
            </div>
          {/if}
        {/if}
        {#if heroState !== undefined && heroState.items.herbs.length > 0}
          {@const dp = findRowDecision((p) => p.id === 'DP-HERB' && p.hero === row.hero)}
          {#if dp?.id === 'DP-HERB'}
            <div class="flex flex-wrap items-center gap-2 py-1 pl-4 text-xs">
              {#each dp.availableTokens as token (token.tokenIndex)}
                <button
                  type="button"
                  class="selector-tab"
                  onclick={() => answerHerb(row.hero, token.tokenIndex)}
                >
                  {m.round_sheet_herb_use({ bonus: token.bonus })}
                </button>
              {/each}
              <button type="button" class="selector-tab" onclick={() => answerHerb(row.hero, null)}>
                {m.round_sheet_herb_none()}
              </button>
            </div>
          {/if}
        {/if}
        {#if heroState?.items.shieldUses}
          {@const dp = findRowDecision((p) => p.id === 'DP-SHIELD' && p.hero === row.hero)}
          {#if dp?.id === 'DP-SHIELD'}
            <div class="flex flex-wrap items-center gap-2 py-1 pl-4 text-xs">
              <span class="nums">{dp.lossIfUnshielded}</span>
              <button
                type="button"
                class="selector-tab"
                onclick={() => answerShield(row.hero, 'shield')}
              >
                {m.round_sheet_shield_raise()}
              </button>
              <button
                type="button"
                class="selector-tab"
                onclick={() => answerShield(row.hero, 'no-shield')}
              >
                {m.round_sheet_shield_no_shield()}
              </button>
            </div>
          {/if}
        {/if}
        {@const flipDp = findRowDecision(
          (p) => p.id === 'DP-WIZARD-FLIP' && p.ownerHero === row.hero,
        )}
        {#if flipDp?.id === 'DP-WIZARD-FLIP'}
          <div class="flex flex-wrap items-center gap-2 py-1 pl-4 text-xs">
            {#each flipDp.keptDice as face, dieIndex (dieIndex)}
              <button
                type="button"
                class="selector-tab"
                onclick={() => answerWizardFlip(row.hero, dieIndex)}
              >
                {m.round_sheet_wizard_flip_action({ value: String(face) })}
              </button>
            {/each}
            <button type="button" class="selector-tab" onclick={() => answerWizardFlip(row.hero)}>
              {m.round_sheet_wizard_flip_decline()}
            </button>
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

    <div class="flex gap-2">
      {#if readOnly}
        <button type="button" class="selector-tab" bind:this={applyControl} onclick={applyRound}>
          {m.round_sheet_apply()}
        </button>
      {:else if currentDecision !== null}
        <button type="button" class="selector-tab" disabled={revealHero !== null} onclick={next}>
          {m.round_sheet_next()}
        </button>
      {/if}
    </div>
  {/if}

  <!-- Step back a round, unbounded (spec §10.10): available whenever there is a round-boundary
       snapshot to restore, in `outcomeEnded` too — undoing a mistaken final round is not a
       special case. -->
  {#if snapshots.length > 0}
    <div class="flex gap-2">
      <button type="button" class="selector-tab" onclick={onStepBack}>
        {m.round_sheet_step_back()}
      </button>
    </div>
  {/if}

  <!-- The log (spec §10.12): the current sheet, then every applied round frozen below it, in the
       same scroll — no second rendering and nothing bespoke for focus or announcement. -->
  {#if pastRounds.length > 0}
    <div class="flex flex-col gap-2 border-t border-(--color-rule) pt-3">
      <h3 class="text-sm text-(--color-ink-soft)">{m.round_sheet_log_heading()}</h3>
      {#each pastRounds as past (past.round)}
        {@const pastHeroesValue = committedHeroesValue(past.rows, allyBonus)}
        {@const pastCreatureValue = creatureRowValue(past.progress)}
        <details>
          <summary class="cursor-pointer text-sm">
            {m.round_sheet_log_round_summary({
              round: past.round,
              heroes: pastHeroesValue === null ? '—' : String(pastHeroesValue),
              creature: pastCreatureValue === null ? '—' : String(pastCreatureValue),
            })}
          </summary>
          <!-- The full sheet (spec §10.12), not a second, thinner summary: the same head's-hours
               line, the same per-hero modifiers and landed dice the live sheet shows, all read
               straight off `past.memory`/`past.progress` — nothing here is recomputed. -->
          <p class="pl-4 text-xs text-(--color-ink-soft)">
            {m.round_sheet_head_hours_line({
              hours: past.memory.hoursPaid.size,
              overtime: past.memory.overtimePaid.size,
            })}
          </p>
          <div class="flex flex-col divide-y divide-(--color-rule) pl-4 text-sm">
            {#each past.rows as row (row.hero)}
              {@const heroState = past.heroes.find((h) => h.kind === row.hero)}
              {@const mods = heroState === undefined ? null : modifiersOf(heroState, past.progress)}
              {@const dice = dieTrainReveal(past.progress, row.hero, [])}
              <div class="flex flex-wrap items-center justify-between gap-2 py-1">
                <span>{HERO_EMOJI[row.hero]} {heroLabel(row.hero)}</span>
                <span class="flex flex-wrap items-center gap-2 text-xs text-(--color-ink-soft)">
                  {#if dice !== null && dice.length > 0}
                    <span class="nums">{dice.map((die) => die.natural).join(', ')}</span>
                  {/if}
                  {#if mods !== null && (mods.willpower !== 0 || mods.strength !== 0)}
                    <span class="nums">
                      {m.round_sheet_head_modifier({
                        willpower:
                          mods.willpower >= 0 ? `+${mods.willpower}` : String(mods.willpower),
                        strength: mods.strength >= 0 ? `+${mods.strength}` : String(mods.strength),
                      })}
                    </span>
                  {/if}
                </span>
                <span class="nums">{rowStateLabel(row)}</span>
              </div>
            {/each}
            <div
              class="flex flex-wrap items-center justify-between gap-2 py-1 text-(--color-ink-soft)"
            >
              <span>{PANEL_EMOJI.creature} {m.panel_creature()}</span>
              <span class="nums">
                {pastCreatureValue === null
                  ? m.round_sheet_not_started()
                  : String(pastCreatureValue)}
              </span>
            </div>
          </div>
          {@render marginalLines(past.round)}
        </details>
      {/each}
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
