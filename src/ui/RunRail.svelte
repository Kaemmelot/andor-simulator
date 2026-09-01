<script lang="ts">
  import type { BattleOutcome, HeroState } from '../engine';
  import { heroLabel, m, modeLabel, stopReasonLabel } from '../i18n';
  import type { BattleMode, RunRecord, RunStatus, StoredAggregate } from '../state';
  import type { Estimate } from '../stats';
  import {
    collapseHistogramTo7,
    formatMeanEstimate,
    formatNumber,
    formatPercent,
    formatPercentEstimate,
    fullHistogram,
  } from './format';
  import { meanRoundsEstimate, toReport } from './report';

  /**
   * The rail (spec §13.1, §11.9, §12.4): mode, the Run/Stop button, and the three presentation
   * tiers (spec §8.6). A permanent left sidebar at >=1000 px; below that, a sticky top bar whose
   * detail — everything past tier 1 — is folded by default behind the arrow on tier 1's
   * bottom-right corner. The fold is pure CSS-visibility-by-breakpoint plus one piece of local
   * state (`expanded`): `hidden lg:block` already shows the detail unconditionally at >=1000 px,
   * so `expanded` only ever matters below that width, and the arrow itself is `lg:hidden`.
   */
  const MODES: readonly BattleMode[] = ['odds', 'autopilot', 'play'];
  const OUTCOME_BUTTONS: readonly { outcome: BattleOutcome; label: () => string }[] = [
    { outcome: 'creature-defeated', label: m.rail_example_win },
    { outcome: 'heroes-defeated', label: m.rail_example_wipe },
    { outcome: 'withdrawal', label: m.rail_example_withdrawal },
    { outcome: 'aborted', label: m.rail_example_aborted },
  ];

  let {
    mode,
    run,
    aggregate,
    heroes,
    lastRun,
    manualFightCap,
    isDragonFight,
    runDisabled = false,
    onModeChange,
    onRun,
    onStop,
    onOpenExampleFight,
  }: {
    mode: BattleMode;
    run: RunStatus;
    aggregate: StoredAggregate | null;
    heroes: readonly HeroState[];
    lastRun: RunRecord | null;
    manualFightCap: number;
    isDragonFight: boolean;
    /** Errors block the Run button; warnings block nothing (spec §6). */
    runDisabled?: boolean;
    onModeChange: (mode: BattleMode) => void;
    onRun: () => void;
    onStop: () => void;
    onOpenExampleFight: (outcome: BattleOutcome, fightIndex: number) => void;
  } = $props();

  const report = $derived(aggregate === null ? null : toReport(aggregate, heroes));
  const meanRounds = $derived(report === null ? null : meanRoundsEstimate(report.roundHistogram));
  const stale = $derived(aggregate?.staleness === 'stale');
  const abortedShare = $derived(report?.outcomeShares.aborted.value ?? 0);
  const running = $derived(run.kind === 'running');

  let expanded = $state(false);
  let histogramOpen = $state(false);
  let showAll20 = $state(false);

  const histogramBins = $derived(
    report === null
      ? []
      : showAll20
        ? fullHistogram(report.roundHistogram)
        : collapseHistogramTo7(report.roundHistogram),
  );
  const histogramMax = $derived(histogramBins.reduce((max, bin) => Math.max(max, bin.count), 0));

  function openExample(outcome: BattleOutcome): void {
    if (report === null || lastRun === null) return;
    const index = report.firstFightIndex[outcome];
    if (index === null) return;
    onOpenExampleFight(outcome, index);
  }
</script>

<!-- Below 1000 px this is a sticky top bar; at >=1000 px it becomes the permanent left sidebar
     (spec §13.1) — both are the same `position: sticky`, only the offset changes. -->
<aside class="panel sticky top-0 z-10 flex flex-col gap-4 p-4 lg:top-4">
  <div role="tablist" aria-label={m.rail_mode_label()} class="flex gap-2">
    {#each MODES as candidate (candidate)}
      <button
        type="button"
        role="tab"
        class="selector-tab"
        class:selector-tab-pressed={mode === candidate}
        aria-selected={mode === candidate}
        onclick={() => onModeChange(candidate)}
      >
        {modeLabel(candidate)}
      </button>
    {/each}
  </div>

  <div class="flex items-center gap-3">
    <button
      type="button"
      class="selector-tab"
      disabled={!running && runDisabled}
      onclick={running ? onStop : onRun}
    >
      {running ? m.rail_stop() : m.rail_run()}
    </button>
    {#if run.kind === 'done' && run.reason !== null}
      <span class="nums text-sm text-(--color-ink-soft)">
        {stopReasonLabel(run.reason, run.fightsCompleted)}
      </span>
    {/if}
  </div>

  {#if running && run.isManual}
    <progress
      class="w-full"
      value={run.fightsCompleted}
      max={manualFightCap}
      aria-label={m.rail_progress_label()}
    ></progress>
  {/if}

  {#if report !== null && abortedShare > 0}
    <p
      class="rounded border border-(--color-wax) bg-(--color-panel-2) p-2 text-sm text-(--color-wax)"
    >
      {m.rail_aborted_warning({ percent: formatPercent(abortedShare) })}
    </p>
  {/if}

  <div class="relative">
    {#if report === null}
      <p class="text-(--color-ink-soft)">{m.rail_no_run_yet()}</p>
    {:else}
      <div class:opacity-60={stale}>
        <p class="text-sm text-(--color-ink-soft)">{m.rail_win_chance_label()}</p>
        <p class="nums text-2xl leading-none">{@render pct(report.winChance, 'text-base')}</p>
        {#if stale}<p class="text-xs text-(--color-ink-soft)">{m.rail_recomputing()}</p>{/if}
      </div>
    {/if}
    <button
      type="button"
      class="selector-tab absolute right-0 bottom-0 lg:hidden"
      aria-expanded={expanded}
      aria-label={expanded ? m.rail_fold_collapse() : m.rail_fold_expand()}
      onclick={() => (expanded = !expanded)}
    >
      {expanded ? '▴' : '▾'}
    </button>
  </div>

  <div class={expanded ? 'flex flex-col gap-4' : 'hidden flex-col gap-4 lg:flex'}>
    {#if report !== null}
      <div class="nums flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span>{m.rail_outcome_creature_defeated()}: {@render pct(report.winChance)}</span>
        <span
          >{m.rail_outcome_heroes_defeated()}: {@render pct(
            report.outcomeShares['heroes-defeated'],
          )}</span
        >
        <span>{m.rail_outcome_withdrawal()}: {@render pct(report.outcomeShares.withdrawal)}</span>
        <span>
          {m.rail_mean_rounds()}:
          {#if meanRounds === null}
            &mdash;
          {:else}
            {formatNumber(meanRounds.value)} &plusmn; {formatNumber(meanRounds.halfWidth)}
          {/if}
        </span>
      </div>

      <details open={true} class="hidden lg:block">
        <summary class="cursor-pointer text-sm">{m.rail_table_toggle()}</summary>
        {@render heroTable()}
      </details>
      <details class="lg:hidden">
        <summary class="cursor-pointer text-sm">{m.rail_table_toggle()}</summary>
        {@render heroTable()}
      </details>

      {#if isDragonFight}
        <p class="nums text-sm">{m.rail_item_loss()}: {@render pct(report.itemLossChance)}</p>
      {/if}

      <details bind:open={histogramOpen}>
        <summary class="cursor-pointer text-sm">{m.rail_histogram_toggle()}</summary>
        <div class="mt-2 flex flex-col gap-2">
          <!-- The bars are direct children of this fixed-height row on purpose: a percentage
               `height` only resolves against an ancestor with a non-auto height, and an
               intermediate flex column here (auto height, sized by its own label/count content)
               made every bar compute to 0 and disappear, leaving only the numbers below it. -->
          <div class="nums flex h-16 items-end gap-1">
            {#each histogramBins as bin (bin.label)}
              <div
                class="flex-1 bg-(--color-gold)"
                style="height: {histogramMax === 0 ? 0 : (bin.count / histogramMax) * 100}%"
              ></div>
            {/each}
          </div>
          <div class="nums flex gap-1">
            {#each histogramBins as bin (bin.label)}
              <div class="flex flex-1 flex-col items-center gap-0.5">
                <span class="text-xs">{bin.label}</span>
                <span class="text-xs">{bin.count}</span>
              </div>
            {/each}
          </div>
          <label class="flex items-center gap-2 text-sm">
            <input type="checkbox" bind:checked={showAll20} />
            {m.rail_histogram_show_all()}
          </label>
        </div>
      </details>

      <div class="flex flex-wrap gap-2">
        {#each OUTCOME_BUTTONS as button (button.outcome)}
          <button
            type="button"
            class="selector-tab"
            disabled={report.firstFightIndex[button.outcome] === null}
            onclick={() => openExample(button.outcome)}
          >
            {button.label()}
          </button>
        {/each}
      </div>
    {/if}
  </div>
</aside>

{#snippet heroTable()}
  <!-- `overflow-x-auto`, not a narrower column: the header text (e.g. "willpower left, if not
       knocked out") is what's wide, and truncating or abbreviating it would break the "no
       abbreviations reach the user" rule (spec §13.4) just as much here as on a config field. -->
  <div class="overflow-x-auto">
    <table class="nums mt-2 w-full border-collapse text-sm">
      <thead>
        <tr class="border-b border-(--color-rule) text-left">
          <th class="py-1 pr-2 font-normal">{m.rail_table_hero()}</th>
          <th class="py-1 pr-2 font-normal">{m.rail_table_knockout()}</th>
          <th class="py-1 pr-2 font-normal">{m.rail_table_willpower_left()}</th>
          <th class="py-1 font-normal">{m.rail_table_strength_loss()}</th>
        </tr>
      </thead>
      <tbody>
        {#each report?.heroes ?? [] as hero (hero.kind)}
          <tr class="border-b border-(--color-rule)">
            <td class="py-1 pr-2">{heroLabel(hero.kind)}</td>
            <td class="py-1 pr-2">{@render pct(hero.knockOutChance)}</td>
            <td class="py-1 pr-2">
              {#if hero.willpowerLeftIfSurvived === null}
                &mdash;
              {:else}
                {@render mean(hero.willpowerLeftIfSurvived)}
              {/if}
            </td>
            <td class="py-1">{@render pct(hero.expectedStrengthLoss)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/snippet}

{#snippet pct(estimate: Estimate, halfWidthClass: string = '')}
  {@const formatted = formatPercentEstimate(estimate)}
  {formatted.value}%
  <span class="text-(--color-ink-soft) {halfWidthClass}">&plusmn; {formatted.halfWidth}</span>
{/snippet}

{#snippet mean(estimate: Estimate)}
  {@const formatted = formatMeanEstimate(estimate)}
  {formatted.value} <span class="text-(--color-ink-soft)">&plusmn; {formatted.halfWidth}</span>
{/snippet}
