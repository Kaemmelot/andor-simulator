<script lang="ts">
  import HelpButton from './HelpButton.svelte';
  import type { BattleOutcome, HeroState } from '../engine';
  import { heroLabel, m, modeLabel, outcomeLabel, stopReasonLabel } from '../i18n';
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
  import type { TracePoint } from '../storage';
  import { meanRoundsEstimate, toReport } from './report';
  import WinTrace from './WinTrace.svelte';
  import { HISTORY_EMOJI } from './emoji';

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
    trace = [],
    precisionTarget,
    isDragonFight,
    runDisabled = false,
    onModeChange,
    onRun,
    onStop,
    onOpenExampleFight,
    historyVisible,
    onToggleHistory,
    endedOutcome = null,
  }: {
    mode: BattleMode;
    run: RunStatus;
    aggregate: StoredAggregate | null;
    heroes: readonly HeroState[];
    lastRun: RunRecord | null;
    manualFightCap: number;
    trace?: readonly TracePoint[];
    precisionTarget: number;
    isDragonFight: boolean;
    /** Errors block the Run button; warnings block nothing (spec §6). */
    runDisabled?: boolean;
    onModeChange: (mode: BattleMode) => void;
    onRun: () => void;
    onStop: () => void;
    /** Opens fight `fightIndex` of the last run in `play` (spec §8.4). */
    onOpenExampleFight: (fightIndex: number) => void;
    /** The desktop history column; below 1000 px history is a sheet and this toggle is hidden. */
    historyVisible: boolean;
    onToggleHistory: () => void;
    /** The live fight is over: there is nothing left to estimate, so the outcome replaces the
     *  chance and Run is off (the engine cannot simulate onward from an ended fight). */
    endedOutcome?: BattleOutcome | null;
  } = $props();

  const report = $derived(aggregate === null ? null : toReport(aggregate, heroes));
  const meanRounds = $derived(report === null ? null : meanRoundsEstimate(report.roundHistogram));
  const stale = $derived(aggregate?.staleness === 'stale');
  const abortedShare = $derived(report?.outcomeShares.aborted.value ?? 0);
  const running = $derived(run.kind === 'running');

  let expanded = $state(false);
  // Open by default, against spec §8.6's "collapsed by default everywhere": "is this a
  // three-round fight or an eighteen-round grind" is a question the means cannot answer, and a
  // shape nobody opens answers nothing. The `Show all 20` toggle inside it stays off, so the
  // default is still the seven-bin summary and not twenty bars.
  let histogramOpen = $state(true);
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
    onOpenExampleFight(index);
  }
</script>

<!-- Below 1000 px this is a sticky top bar; at >=1000 px it becomes the permanent left sidebar
     (spec §13.1) — both are the same `position: sticky`, only the offset changes. -->
<!-- Its own scroll container, in both layouts: the rail holds three tiers of detail and the
     text-size setting can make all of it half again as tall, so at 24 px the per-hero table and
     the example-fight buttons fell off the bottom of a viewport-height sticky column with no way
     to reach them (spec §13.1 puts the rail *beside* the page, so it must not ride the page's own
     scroll to be read). -->
<aside
  class="panel sticky top-0 z-10 flex max-h-[calc(100dvh-1rem)] flex-col gap-4 overflow-y-auto p-4 lg:top-4"
>
  <!-- `flex-wrap`: three mode names at 24 px are wider than an 18 rem rail, and without it
       "Spielen" was simply cut off at the rail's edge. -->
  <div class="flex items-start gap-2">
    <div role="tablist" aria-label={m.rail_mode_label()} class="flex grow flex-wrap gap-2">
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
    <button
      type="button"
      class="selector-tab hidden lg:inline-flex"
      class:selector-tab-pressed={historyVisible}
      aria-pressed={historyVisible}
      aria-label={historyVisible ? m.history_hide() : m.history_show()}
      title={historyVisible ? m.history_hide() : m.history_show()}
      onclick={onToggleHistory}
    >
      <span aria-hidden="true">{HISTORY_EMOJI.column}</span>
    </button>
  </div>

  <div class="flex items-center gap-3">
    <button
      type="button"
      class="selector-tab"
      disabled={!running && (runDisabled || endedOutcome !== null)}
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

  {#if report !== null && abortedShare > 0 && endedOutcome === null}
    <p
      class="rounded border border-(--color-wax) bg-(--color-panel-2) p-2 text-sm text-(--color-wax)"
    >
      {m.rail_aborted_warning({ percent: formatPercent(abortedShare) })}
      <HelpButton topic="aborted" label={m.rail_outcome_aborted()} />
    </p>
  {/if}

  <!-- `pr-12` below the breakpoint: the fold arrow is absolutely positioned in this block's
       bottom-right corner (spec §13.1), so without reserved space it sat on top of the
       "run to see the odds" line. At >=1000 px there is no arrow and no padding. -->
  <div class="relative pr-12 lg:pr-0">
    {#if endedOutcome !== null}
      <h3 class="text-sm text-(--color-ink-soft)">{m.rail_battle_ended()}</h3>
      <p class="ended">{outcomeLabel(endedOutcome)}</p>
      <WinTrace {trace} {precisionTarget} />
    {:else if report === null}
      <p class="text-(--color-ink-soft)">{m.rail_no_run_yet()}</p>
    {:else}
      {const win = $derived(formatPercentEstimate(report.winChance))}
      <!-- Only the figure dims while stale: the label's `?` opens a modal, and a modal drawn inside
           an `opacity` ancestor would be see-through too. -->
      <h3 class="flex items-center gap-2 text-sm text-(--color-ink-soft)">
        {m.rail_win_chance_label()}
        <HelpButton topic="confidence" label={m.rail_win_chance_label()} />
      </h3>
      <div class:opacity-60={stale}>
        <!-- Tier 1 is "win chance alone, at display size" (spec §8.6): the display face, not the
             body face, and big enough that it is the first thing read across a table. -->
        <p class="nums win">
          {win.value}%
          <span class="win-ci">&plusmn; {win.halfWidth}</span>
        </p>
      </div>
      {#if stale}<p class="text-xs text-(--color-ink-soft)">{m.rail_recomputing()}</p>{/if}
      <WinTrace {trace} {precisionTarget} />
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
    {#if report !== null && endedOutcome === null}
      <!-- Tier 2 (spec §8.6): the four shares as bars, so "62 % win, 21 % wipe" is one glance
           rather than four numbers to compare by reading. The win bar is the only moss-green one —
           §8.1 forbids summing *heroes defeated* and *withdrawal* into a single "loss", and giving
           them a shared colour distinct from the win is how the bars say that. The percentage is
           printed beside every bar regardless: colour is never the only channel (spec §13.10). -->
      <div class="bars">
        {@render bar(m.rail_outcome_creature_defeated(), report.winChance, true)}
        {@render bar(m.rail_outcome_heroes_defeated(), report.outcomeShares['heroes-defeated'])}
        {@render bar(m.rail_outcome_withdrawal(), report.outcomeShares.withdrawal)}
        {@render bar(m.rail_outcome_aborted(), report.outcomeShares.aborted)}
      </div>

      <p class="nums text-sm">
        {mode === 'autopilot' ? m.rail_mean_rounds_remaining() : m.rail_mean_rounds()}:
        {#if meanRounds === null}
          &mdash;
        {:else}
          {formatNumber(meanRounds.value)} &plusmn; {formatNumber(meanRounds.halfWidth)}
        {/if}
      </p>

      <div class="relative hidden lg:block">
        <details open={true}>
          <summary class="cursor-pointer pr-8 text-sm">{m.rail_table_toggle()}</summary>
          {@render heroTable()}
        </details>
        <span class="help-on-summary">
          <HelpButton topic="hero-table" label={m.rail_table_toggle()} />
        </span>
      </div>
      <div class="relative lg:hidden">
        <details>
          <summary class="cursor-pointer pr-8 text-sm">{m.rail_table_toggle()}</summary>
          {@render heroTable()}
        </details>
        <span class="help-on-summary">
          <HelpButton topic="hero-table" label={m.rail_table_toggle()} />
        </span>
      </div>

      {#if isDragonFight}
        <p class="nums text-sm">{m.rail_item_loss()}: {@render pct(report.itemLossChance)}</p>
      {/if}

      <div class="relative">
        <details bind:open={histogramOpen}>
          <summary class="cursor-pointer pr-8 text-sm">{m.rail_histogram_toggle()}</summary>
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
        <span class="help-on-summary">
          <HelpButton topic="histogram" label={m.rail_histogram_toggle()} />
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        {#each OUTCOME_BUTTONS as button (button.outcome)}
          <button
            type="button"
            class="selector-tab"
            disabled={stale || running || report.firstFightIndex[button.outcome] === null}
            onclick={() => openExample(button.outcome)}
          >
            {button.label()}
          </button>
        {/each}
        <HelpButton topic="example-fights" label={m.rail_examples_label()} />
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
          <th class="py-1 pr-2 font-normal">
            {m.rail_table_knockout()}
          </th>
          <th class="py-1 pr-2 font-normal">
            {m.rail_table_willpower_left()}
          </th>
          <th class="py-1 font-normal">
            {m.rail_table_strength_loss()}
          </th>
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

{#snippet bar(label: string, estimate: Estimate, win: boolean = false)}
  {const formatted = $derived(formatPercentEstimate(estimate))}
  <!-- Two lines, not the prototype's single `label | track | value` row: that row needs a fixed
       label column, and at 24 px text in an 18 rem rail a fixed column either truncates the label
       (which §13.4 forbids) or squeezes the track to nothing. The label and the number share the
       first line and the track spans the second, which holds at 390 px and at every text size. -->
  <div class="bar">
    <span class="bar-label">{label}</span>
    <span class="bar-value nums">
      {formatted.value}%
      <span class="text-(--color-ink-soft)">&plusmn; {formatted.halfWidth}</span>
    </span>
    <span class="bar-track">
      <i class:win style="width: {Math.min(100, Math.max(0, estimate.value * 100))}%"></i>
    </span>
  </div>
{/snippet}

{#snippet pct(estimate: Estimate, halfWidthClass: string = '')}
  {const formatted = $derived(formatPercentEstimate(estimate))}
  {formatted.value}%
  <span class="text-(--color-ink-soft) {halfWidthClass}">&plusmn; {formatted.halfWidth}</span>
{/snippet}

{#snippet mean(estimate: Estimate)}
  {const formatted = $derived(formatMeanEstimate(estimate))}
  {formatted.value} <span class="text-(--color-ink-soft)">&plusmn; {formatted.halfWidth}</span>
{/snippet}

<style>
  /* The `?` sits on the summary line but outside the `<summary>`: inside it, the press toggled
     the section and the open modal became part of the summary's accessible name. */
  .help-on-summary {
    position: absolute;
    top: 0;
    right: 0;
  }

  .win {
    margin: 0;
    font-family: var(--font-display);
    font-size: 2.75rem;
    line-height: 1;
    color: var(--color-wax);
  }

  .ended {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--text-2xl);
    line-height: 1.1;
    color: var(--color-wax);
  }

  .win-ci {
    font-family: var(--font-body);
    font-size: var(--text-base);
    color: var(--color-ink-soft);
  }

  .bars {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .bar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0.1rem 0.4rem;
    font-size: var(--text-sm);
  }

  .bar-label {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .bar-value {
    text-align: right;
    white-space: nowrap;
  }

  .bar-track {
    grid-column: 1 / -1;
    height: 0.5rem;
    border: 1px solid var(--color-rule);
    background: var(--color-panel-2);
  }

  .bar-track i {
    display: block;
    height: 100%;
    background: var(--color-rule-strong);
  }

  .bar-track i.win {
    background: var(--color-moss);
  }
</style>
