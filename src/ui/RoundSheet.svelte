<script lang="ts">
  import {
    effectiveWillpower,
    type Answer,
    type BattleState,
    type HeroKind,
    type RoundProgress,
    type StepResult,
  } from '../engine';
  import { heroLabel, m } from '../i18n';
  import { HERO_EMOJI, PANEL_EMOJI } from './emoji';
  import NumberField from './NumberField.svelte';
  import {
    buildRows,
    committedHeroesValue,
    defaultAnswerFor,
    isBlocking,
    peekCurrentDecision,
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
    onStep: (answer?: Answer) => StepResult;
    /** For the head's two raw-field edits (spec §10.6): the round number (for a table that ran
     *  ahead of the app) and the die train's per-battle waiting toggle. Neither is a decision
     *  point, so neither goes through `onStep`. */
    onEditBattleState: (updater: (state: BattleState) => BattleState) => void;
  } = $props();

  // Per-round-only sheet memory (spec §10.4's "config event" vocabulary does not cover these —
  // they are the sheet's own bookkeeping, not part of `BattleState`): which heroes this round's
  // sheet has itself answered `leave` / `withdraw` for (the engine drops them from
  // `roundProgress` entirely once they do, indistinguishable from "hasn't rolled yet" without this
  // memory — see `round-sheet.ts`'s `buildRows` doc), and the latest `roundProgress` snapshot any
  // decision point has exposed so far this round (see `round-sheet.ts`'s module doc for why this
  // is not always every hero).
  let leftHeroes = $state<Set<HeroKind>>(new Set());
  let withdrawnHeroes = $state<Set<HeroKind>>(new Set());
  let latestProgress = $state<RoundProgress | null>(null);
  let headExpanded = $state(false);
  let announcement = $state('');

  // A new round starts the moment `battleState.round` changes (the last decision of the previous
  // round was answered and the engine committed, spec §10.5) — the sheet's own per-round memory
  // has to reset in lock-step, or a hero who left two rounds ago would still show `left` this
  // round even though `buildRows` already excludes him via `participating` (harmless there, but
  // `latestProgress` pointing at a stale round would misreport dice that never landed this round).
  let lastSeenRound = $state(battleState.round);
  $effect(() => {
    if (battleState.round !== lastSeenRound) {
      lastSeenRound = battleState.round;
      leftHeroes = new Set();
      withdrawnHeroes = new Set();
      latestProgress = null;
    }
  });

  const currentDecision = $derived(peekCurrentDecision(battleState));
  const roundComplete = $derived(currentDecision === null);
  const rows = $derived(
    buildRows(battleState.heroes, latestProgress, currentDecision, leftHeroes, withdrawnHeroes),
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

  function recordSideEffects(hero: HeroKind, answer: Answer): void {
    if (answer.id === 'DP-RETREAT' && answer.value === 'leave') {
      leftHeroes = new Set([...leftHeroes, hero]);
    }
    if (answer.id === 'DP-OVERTIME' && answer.value === 'withdraw') {
      withdrawnHeroes = new Set([...withdrawnHeroes, hero]);
    }
  }

  /** Auto-answers everything non-blocking, starting from whichever hero is current when called,
   *  stopping at: the archer's roll-again/stop (spec §10.5), a hero boundary, or nothing left to
   *  decide. Shared by `Next` and by the archer-stop control, which resumes the same advance after
   *  answering (spec §10.7's "overriding needs no arming" — answering it is not itself a `Next`
   *  tap, but the sheet still has to keep going). */
  function advance(): void {
    const startHero = currentDecision?.hero ?? null;
    for (;;) {
      const point = peekCurrentDecision(battleState);
      if (point === null) {
        if (startHero !== null) {
          announcement = m.round_sheet_row_resolved_announcement({ hero: heroLabel(startHero) });
        }
        return;
      }
      if ('roundProgress' in point) latestProgress = point.roundProgress;
      if (isBlocking(point)) return;
      if (startHero !== null && point.hero !== startHero) {
        announcement = m.round_sheet_row_resolved_announcement({ hero: heroLabel(startHero) });
        return;
      }
      const answer = defaultAnswerFor(point);
      recordSideEffects(point.hero, answer);
      onStep(answer);
    }
  }

  function answerArcherStop(value: 'stop' | 'continue'): void {
    onStep({ id: 'DP-ARCHER-STOP', value, answerer: 'human', rationale: { kind: 'human' } });
    advance();
  }

  /** The head's leave/retreat action (spec §10.6) — enabled only when the sheet's current
   *  decision is actually that hero's `DP-RETREAT` / `DP-OVERTIME`, since the engine cannot be
   *  asked out of its own turn order (spec §10.6's "which hero rolls next needs no UI" covers row
   *  selection, not answering ahead of the round loop). */
  function answerLeave(hero: HeroKind): void {
    const answer: Answer = {
      id: 'DP-RETREAT',
      value: 'leave',
      answerer: 'human',
      rationale: { kind: 'human' },
    };
    onStep(answer);
    recordSideEffects(hero, answer);
    advance();
  }

  function answerWithdraw(hero: HeroKind): void {
    const answer: Answer = {
      id: 'DP-OVERTIME',
      value: 'withdraw',
      answerer: 'human',
      rationale: { kind: 'human' },
    };
    onStep(answer);
    recordSideEffects(hero, answer);
    advance();
  }

  function applyRound(): void {
    // The engine has already committed by the time every row is resolved (spec §10.5's own
    // decision sequence never leaves a "last answer given, not yet applied" gap to gate on) — see
    // `round-sheet.ts`'s module doc. `Apply` is the sheet's own acknowledgement that the operator
    // is done reading this round's outcome, not a second engine call.
    leftHeroes = new Set();
    withdrawnHeroes = new Set();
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
          {@const cd = currentDecision}
          <div class="flex items-center justify-between gap-2">
            <span>{HERO_EMOJI[hero.kind]} {heroLabel(hero.kind)}</span>
            <div class="flex gap-2">
              <button
                type="button"
                class="selector-tab"
                disabled={!(cd?.id === 'DP-RETREAT' && cd.hero === hero.kind)}
                onclick={() => answerLeave(hero.kind)}
              >
                {m.round_sheet_leave_action()}
              </button>
              <button
                type="button"
                class="selector-tab"
                disabled={!(cd?.id === 'DP-OVERTIME' && cd.hero === hero.kind)}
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
