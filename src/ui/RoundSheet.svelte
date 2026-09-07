<script lang="ts">
  import { untrack } from 'svelte';
  import {
    effectiveWillpower,
    type Answer,
    type BattleState,
    type DecisionPoint,
    type HerbValue,
    type HeroKind,
    type RoundProgress,
    type StepResult,
    type WizardFlipValue,
  } from '../engine';
  import { heroLabel, m } from '../i18n';
  import { HERO_EMOJI, PANEL_EMOJI } from './emoji';
  import NumberField from './NumberField.svelte';
  import {
    activeRowHero,
    buildRows,
    committedHeroesValue,
    defaultAnswerFor,
    findAnswerIndex,
    isBlocking,
    peekCurrentDecision,
    sheetMemoryFromAnswers,
    type RoundSheetHeroRow,
  } from './round-sheet';

  /**
   * The round sheet (spec §10, ticket 15) — a row per participating hero, the creature last, a
   * foot carrying the committed battle value. `Next` auto-answers every non-blocking decision
   * point with `play`'s fixed defaults (spec §10.5) and stops at a hero boundary, at the archer's
   * roll-again/stop, or once the round has nothing left to decide.
   *
   * Deliberately narrow props (matches `HeroPanel`'s own convention): the sheet needs the live
   * `battleState` to read and `onStep` to answer through, nothing else of `AppState`.
   */
  let {
    battleState,
    onStep,
    onEditBattleState,
  }: {
    battleState: BattleState;
    /** `at`, given, re-answers an earlier decision this round instead of the pending one (spec
     *  §10.3/§10.4's within-round replay) — `AppState.step`'s own `at` parameter, passed through
     *  unchanged. */
    onStep: (answer?: Answer, at?: number) => StepResult;
    /** For the head's two raw-field edits (spec §10.6): the round number (for a table that ran
     *  ahead of the app) and the die train's per-battle waiting toggle. Neither is a decision
     *  point, so neither goes through `onStep`. */
    onEditBattleState: (updater: (state: BattleState) => BattleState) => void;
  } = $props();

  // `latestProgress` is the sheet's only piece of memory that cannot be recomputed from
  // `battleState` alone: once the round is `roundComplete` (the engine has nothing left to peek),
  // there is no decision point left to read a `roundProgress` off, so the last one seen has to be
  // kept — otherwise the foot would go blank the instant the last die lands, before `Apply`.
  // Everything else the sheet used to keep as its own `$state` (which heroes left/withdrew) is now
  // derived straight from `battleState.roundAnswers` via `sheetMemoryFromAnswers`, because a
  // within-round reanswer (spec §10.3/§10.4) can discard an earlier leave/withdraw — a side-channel
  // set would keep reporting it after it no longer happened.
  let latestProgress = $state<RoundProgress | null>(null);
  let headExpanded = $state(false);
  let announcement = $state('');

  // A new round starts the moment `battleState.round` changes (the last decision of the previous
  // round was answered and the engine committed, spec §10.5) — `latestProgress` has to reset in
  // lock-step, or it would misreport dice from a round that has already ended.
  let lastSeenRound = $state(untrack(() => battleState.round));
  $effect(() => {
    if (battleState.round !== lastSeenRound) {
      lastSeenRound = battleState.round;
      latestProgress = null;
    }
  });

  const currentDecision = $derived(peekCurrentDecision(battleState));
  const roundComplete = $derived(currentDecision === null);
  const sheetMemory = $derived(sheetMemoryFromAnswers(battleState));
  const rows = $derived(
    buildRows(
      battleState.heroes,
      latestProgress,
      currentDecision,
      sheetMemory.leftHeroes,
      sheetMemory.withdrawnHeroes,
    ),
  );
  const allyBonus = $derived(
    (battleState.allies.thorald ? 4 : 0) + (battleState.allies.dwarves ? 4 : 0),
  );
  const committedHeroes = $derived(committedHeroesValue(rows, allyBonus));
  const participatingCount = $derived(battleState.heroes.filter((h) => h.participating).length);

  // Auto-expand "only when it has something to say" (spec §10.6): a hero at 0 effective willpower
  // (about to be forced to leave), or the current decision is charging overtime.
  const headHasSomethingToSay = $derived(
    currentDecision?.id === 'DP-OVERTIME' ||
      battleState.heroes.some((h) => h.participating && effectiveWillpower(h) <= 0),
  );
  const headOpen = $derived(headExpanded || headHasSomethingToSay);

  /** Auto-answers everything non-blocking, stopping at: the archer's roll-again/stop (spec
   *  §10.5), the row it started on actually resolving, or nothing left to decide. Shared by `Next`
   *  and by the archer-stop control, which resumes the same advance after answering (spec §10.7's
   *  "overriding needs no arming" — answering it is not itself a `Next` tap, but the sheet still
   *  has to keep going).
   *
   *  The stopping condition is the *row*, not the decision-point boundary: R1 (`DP-RETREAT`/
   *  `DP-OVERTIME`) runs for every participating hero, in hero order, entirely before R3 (dice)
   *  begins for anyone (`battle.ts`'s `runRound`), so a single `Next` from a fresh round has to
   *  silently walk every hero's R1 before the *first* hero's dice ever land — stopping on
   *  `point.hero` changing would stop after hero 1's R1 alone, one full row short of spec §10.5's
   *  "the current hero's dice land." Re-deriving `activeRowHero` from a fresh `buildRows` after
   *  every answer (rather than trusting `point.hero`) is what makes this correct regardless of
   *  which phase the round loop is actually in. */
  function rowsFor(point: DecisionPoint | null): RoundSheetHeroRow[] {
    const memory = sheetMemoryFromAnswers(battleState);
    return buildRows(
      battleState.heroes,
      latestProgress,
      point,
      memory.leftHeroes,
      memory.withdrawnHeroes,
    );
  }

  function advance(): void {
    let point = peekCurrentDecision(battleState);
    if (point !== null) latestProgress = point.roundProgress;
    const startHero = activeRowHero(rowsFor(point));

    for (;;) {
      if (point === null) {
        if (startHero !== null) {
          announcement = m.round_sheet_row_resolved_announcement({ hero: heroLabel(startHero) });
        }
        return;
      }
      if (isBlocking(point)) return;

      const answer = defaultAnswerFor(point);
      onStep(answer);

      point = peekCurrentDecision(battleState);
      if (point !== null) latestProgress = point.roundProgress;
      if (startHero === null) return;

      const stillActive = rowsFor(point).find((row) => row.hero === startHero);
      const resolved =
        stillActive === undefined ||
        stillActive.state === 'done' ||
        stillActive.state === 'left' ||
        stillActive.state === 'withdrawn';
      if (resolved) {
        announcement = m.round_sheet_row_resolved_announcement({ hero: heroLabel(startHero) });
        return;
      }
    }
  }

  /** Answers `matches` — the pending decision if it is the one, else the latest already-answered
   *  decision in this round's log that matches, reanswered via `onStep`'s `at` (spec §10.3/§10.4's
   *  "tappable whenever"). No-op if nothing in the round so far matches at all — the engine cannot
   *  be asked out of its own turn order (spec §10.6's "which hero rolls next needs no UI" covers
   *  row selection, not answering a decision the round has not reached yet). Shared by every row
   *  affordance (leave/withdraw, rune stone, brew, herb, shield, wizard flip). */
  function answerRow(matches: (point: DecisionPoint) => boolean, answer: Answer): void {
    if (currentDecision !== null && matches(currentDecision)) {
      onStep(answer);
      advance();
      return;
    }
    const index = findAnswerIndex(battleState, matches);
    if (index === null) return;
    onStep(answer, index);
    advance();
  }

  /** The decision `matches` currently refers to — pending or already answered — for a row
   *  affordance to read its own options/state off (e.g. the brew's doubled value, the herb's
   *  available tokens). `null` if the round has not reached it yet this round. */
  function findRowDecision(matches: (point: DecisionPoint) => boolean): DecisionPoint | null {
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
    onStep({ id: 'DP-ARCHER-STOP', value, answerer: 'human', rationale: { kind: 'human' } });
    advance();
  }

  const human = { answerer: 'human' as const, rationale: { kind: 'human' as const } };

  function answerLeave(hero: HeroKind): void {
    answerRow((p) => p.id === 'DP-RETREAT' && p.hero === hero, {
      id: 'DP-RETREAT',
      value: 'leave',
      ...human,
    });
  }

  function answerWithdraw(hero: HeroKind): void {
    answerRow((p) => p.id === 'DP-OVERTIME' && p.hero === hero, {
      id: 'DP-OVERTIME',
      value: 'withdraw',
      ...human,
    });
  }

  function canAnswer(matches: (point: DecisionPoint) => boolean): boolean {
    return findRowDecision(matches) !== null;
  }

  function answerRunestone(hero: HeroKind, value: 'own-dice' | 'black-die'): void {
    answerRow((p) => p.id === 'DP-RUNESTONE' && p.hero === hero, {
      id: 'DP-RUNESTONE',
      value,
      ...human,
    });
  }

  function answerBrew(hero: HeroKind, value: 'drink' | 'decline'): void {
    answerRow((p) => p.id === 'DP-BREW' && p.hero === hero, { id: 'DP-BREW', value, ...human });
  }

  function answerHerb(hero: HeroKind, tokenIndex: number | null): void {
    const value: HerbValue =
      tokenIndex === null ? { decision: 'none' } : { decision: 'use', tokenIndex };
    answerRow((p) => p.id === 'DP-HERB' && p.hero === hero, { id: 'DP-HERB', value, ...human });
  }

  function answerShield(hero: HeroKind, value: 'shield' | 'no-shield'): void {
    answerRow((p) => p.id === 'DP-SHIELD' && p.hero === hero, { id: 'DP-SHIELD', value, ...human });
  }

  /** `dieIndex`, given, flips that landed die (spec §10.7's "tap a landed die → flip" — the
   *  engine already offers one legal option per kept die, `battle.ts`'s `offerWizardFlip`, so the
   *  sheet does not get to narrow that down to "the most recent one" on the operator's behalf).
   *  Omitted, this declines. */
  function answerWizardFlip(ownerHero: HeroKind, dieIndex?: number): void {
    const matches = (p: DecisionPoint) => p.id === 'DP-WIZARD-FLIP' && p.ownerHero === ownerHero;
    const value: WizardFlipValue =
      dieIndex === undefined ? { decision: 'decline' } : { decision: 'flip', dieIndex };
    answerRow(matches, { id: 'DP-WIZARD-FLIP', value, ...human });
  }

  function applyRound(): void {
    // The engine has already committed by the time every row is resolved (spec §10.5's own
    // decision sequence never leaves a "last answer given, not yet applied" gap to gate on) — see
    // `round-sheet.ts`'s module doc. `Apply` is the sheet's own acknowledgement that the operator
    // is done reading this round's outcome, not a second engine call.
    latestProgress = null;
  }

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
        return String(row.strength + row.strModifier + (row.dieValue ?? 0));
    }
  }
</script>

<div class="panel flex flex-col gap-3 p-4">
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
        {m.round_sheet_head_summary({ round: battleState.round + 1, count: participatingCount })}
      </span>
      <span aria-hidden="true">{headOpen ? '▴' : '▾'}</span>
    </button>
    {#if headOpen}
      <div class="mt-2 flex flex-col gap-2 border-t border-(--color-rule) pt-2 text-sm">
        <NumberField
          value={battleState.round + 1}
          min={1}
          max={999}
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
        <p class="text-(--color-ink-soft)">{m.round_sheet_participating_heading()}</p>
        {#each battleState.heroes.filter((h) => h.participating) as hero (hero.kind)}
          <div class="flex items-center justify-between gap-2">
            <span>{HERO_EMOJI[hero.kind]} {heroLabel(hero.kind)}</span>
            <div class="flex gap-2">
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
    {/if}
  </div>

  <!-- The sheet (spec §10.2): one row per participating hero, the creature last. -->
  <div class="flex flex-col divide-y divide-(--color-rule)">
    {#each rows as row (row.hero)}
      {@const cd = currentDecision}
      <div
        class="flex items-center justify-between gap-2 py-2"
        aria-current={row.state === 'current' ? 'step' : undefined}
        class:font-bold={row.state === 'current'}
      >
        <span>{HERO_EMOJI[row.hero]} {heroLabel(row.hero)}</span>
        <span class="nums">{rowStateLabel(row)}</span>
      </div>
      {#if row.state === 'current' && cd?.id === 'DP-ARCHER-STOP' && cd.hero === row.hero}
        <div class="flex items-center gap-2 py-2 pl-4 text-sm">
          <span class="nums">{cd.die}</span>
          <button type="button" class="selector-tab" onclick={() => answerArcherStop('continue')}>
            {m.round_sheet_archer_continue()}
          </button>
          <button type="button" class="selector-tab" onclick={() => answerArcherStop('stop')}>
            {m.round_sheet_archer_stop()}
          </button>
        </div>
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
          <div class="flex items-center gap-2 py-1 pl-4 text-xs">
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
          <div class="flex items-center gap-2 py-1 pl-4 text-xs">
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
        {/if}
      {/if}
      {#if heroState !== undefined && heroState.items.herbs.length > 0}
        {@const dp = findRowDecision((p) => p.id === 'DP-HERB' && p.hero === row.hero)}
        {#if dp?.id === 'DP-HERB'}
          <div class="flex items-center gap-2 py-1 pl-4 text-xs">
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
          <div class="flex items-center gap-2 py-1 pl-4 text-xs">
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
        <div class="flex items-center gap-2 py-1 pl-4 text-xs">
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
    <div class="flex items-center justify-between gap-2 py-2 text-(--color-ink-soft)">
      <span>{PANEL_EMOJI.creature} {m.panel_creature()}</span>
      <span class="nums">{m.round_sheet_not_started()}</span>
    </div>
  </div>

  <!-- The rules remark (spec §10.3): a plain, undismissable note about play order, never a
       validate() issue — it remarks on an *action* the table might take, not on the state. Shown
       for the whole round rather than gated to a specific hero's brew: cheap and honest given
       ticket 15's scope (see `round-sheet.ts`'s module doc on what per-hero item state isn't yet
       reliably knowable mid-round). -->
  {#if !roundComplete}
    <p role="note" class="text-xs text-(--color-ink-soft)">{m.round_sheet_rules_remark_brew()}</p>
  {/if}

  <!-- The foot (spec §10.8): the committed line, counting only what has landed. The em dash is a
       template literal, not a message-catalogue entry (matches `RunRail`'s own `&mdash;`): the
       catalogue stays within the latin-1 subset spec §13.8 ships one font file for. -->
  <p class="nums text-sm">
    {m.round_sheet_foot_heroes({
      value: committedHeroes === null ? '—' : String(committedHeroes),
    })}
    &middot;
    {m.round_sheet_foot_creature({ value: '—' })}
  </p>

  <div class="flex gap-2">
    {#if !roundComplete}
      <button type="button" class="selector-tab" onclick={advance}>{m.round_sheet_next()}</button>
    {:else}
      <button type="button" class="selector-tab" onclick={applyRound}>
        {m.round_sheet_apply()}
      </button>
    {/if}
  </div>

  <!-- Focus contract (spec §10.5): every other change is announced politely and steals nothing. -->
  <p aria-live="polite" class="sr-only">{announcement}</p>
</div>
