<script lang="ts">
  import { onDestroy, type Snippet } from 'svelte';
  import type { HelpTopic } from '../i18n';
  import HelpButton from './HelpButton.svelte';
  import {
    bandColorForCell,
    clampToTrack,
    commitDigitBuffer,
    trackRows,
    trackStepForKey,
    type TrackBand,
  } from './track';

  /**
   * The printed board's willpower and strength strip (spec §13.2, §13.10) — interactive, and the
   * only control for either value: no −/+ steppers beside it, no meter-plus-number-field variant.
   * `role="slider"`, one tab stop; the individual cells are pointer/tap targets only and stay out
   * of the tab order. A cell sets its value on `click`, not `pointerdown`, so a thumb that lands on
   * the strip to scroll the page scrolls it instead.
   *
   * Carries no domain knowledge of its own — `bands` (die-count colouring), `legend` (the written
   * key) and `valueText` (the localized `aria-valuetext`) are all supplied by the caller. Willpower
   * and strength differ only in what they pass in.
   */
  let {
    min,
    max,
    minSelectable = min,
    value,
    label,
    help,
    bands = [],
    legend,
    valueText,
    rowSize = 7,
    invalid = false,
    describedBy,
    onchange,
  }: {
    min: number;
    max: number;
    /** The lowest cell that can actually be *set*, when the strip is printed wider than its legal
     *  range. Willpower prints a 0 — the board has that field and the three rows only break 7/7/7
     *  with it — but 0 is a knocked-out hero, not a configuration, so the cell is shown and
     *  refused. Defaults to `min`, which is every other track. */
    minSelectable?: number;
    value: number;
    label: string;
    /** A `?` beside the label opening this help topic (spec §13.6), as on `NumberField`. */
    help?: HelpTopic;
    bands?: readonly TrackBand[];
    legend?: Snippet;
    valueText?: (value: number) => string;
    rowSize?: number;
    invalid?: boolean;
    describedBy?: string;
    onchange: (value: number) => void;
  } = $props();

  const uid = $props.id();
  const labelId = `${uid}-track-label`;

  const rows = $derived(trackRows(min, max, rowSize));
  const currentValueText = $derived(valueText ? valueText(value) : String(value));

  let digitBuffer = $state('');
  let digitTimer: ReturnType<typeof setTimeout> | undefined;

  function clearDigitBuffer(): void {
    if (digitTimer) clearTimeout(digitTimer);
    digitTimer = undefined;
    digitBuffer = '';
  }

  onDestroy(clearDigitBuffer);

  function commit(next: number): void {
    if (next !== value) onchange(next);
  }

  function appendDigit(digit: string): void {
    digitBuffer += digit;
    if (digitTimer) clearTimeout(digitTimer);
    digitTimer = setTimeout(() => {
      const next = commitDigitBuffer(digitBuffer, minSelectable, max);
      digitBuffer = '';
      digitTimer = undefined;
      if (next !== null) commit(next);
    }, 300);
  }

  function onKeydown(event: KeyboardEvent): void {
    const step = trackStepForKey(event.key, rowSize);
    switch (step.kind) {
      case 'delta':
        event.preventDefault();
        clearDigitBuffer();
        commit(clampToTrack(value + step.amount, minSelectable, max));
        break;
      case 'bound':
        event.preventDefault();
        clearDigitBuffer();
        commit(step.to === 'min' ? minSelectable : max);
        break;
      case 'digit':
        event.preventDefault();
        appendDigit(step.digit);
        break;
      case 'clear':
        if (digitBuffer !== '') {
          event.preventDefault();
          clearDigitBuffer();
        }
        break;
      case 'none':
        break;
    }
  }

  function onCellClick(cell: number): void {
    clearDigitBuffer();
    commit(cell);
  }
</script>

<div class="track">
  <div class="flex items-center gap-1">
    <span id={labelId} class="track-label">{label}</span>
    {#if help}<HelpButton topic={help} {label} />{/if}
  </div>
  <div
    class="track-grid"
    role="slider"
    tabindex="0"
    aria-labelledby={labelId}
    aria-valuemin={minSelectable}
    aria-valuemax={max}
    aria-valuenow={value}
    aria-valuetext={currentValueText}
    aria-invalid={invalid || undefined}
    aria-describedby={describedBy}
    onkeydown={onKeydown}
  >
    {#each rows as row, rowIndex (rowIndex)}
      <div class="track-row">
        {#each row as cell (cell)}
          {const selectable = $derived(cell >= minSelectable)}
          <div
            class="track-cell"
            class:current={cell === value}
            class:unselectable={!selectable}
            style:background={selectable ? bandColorForCell(cell, bands) : undefined}
            aria-hidden="true"
            onclick={selectable ? () => onCellClick(cell) : undefined}
          >
            {cell}
          </div>
        {/each}
      </div>
    {/each}
  </div>
  {#if legend}
    <div class="track-legend">{@render legend()}</div>
  {/if}
</div>

<style>
  .track {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
  }

  .track-label {
    font-size: var(--text-sm);
    color: var(--color-ink-soft);
  }

  .track-grid {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    border-radius: var(--radius);
    outline-offset: 3px;
  }

  .track-row {
    display: grid;
    /* No `minmax(…, 1fr)` floor: that floor is rem-based (spec §13.8's text-size setting), so at
       390 px and the largest text size it grew faster than the fixed-px viewport and pushed the
       7th cell off screen — caught by the render harness's 24 px screenshot. Plain `1fr` always
       divides the row's own (already-narrow) width evenly instead of fighting it. */
    grid-template-columns: repeat(7, 1fr);
    gap: 0.25rem;
  }

  .track-cell {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 2.25rem;
    border: 1px solid var(--color-rule);
    border-radius: var(--radius-sm);
    background: var(--color-panel-2);
    color: var(--color-ink);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    user-select: none;
  }

  /* Printed, never set: the willpower strip's 0 (spec §13.2). Out of the band colouring too — it
     is not part of a die-count band, it is the field a knocked-out hero's marker sits on. */
  .track-cell.unselectable {
    background: transparent;
    border-style: dashed;
    /* Not ink-faint: over the leather band colours the harness measured it at 3.64:1, under the
       4.5:1 floor. The cell is unselectable, not disabled — it is a printed field of the board
       that happens to be unreachable, and §13.10's disabled-state carve-out does not cover it. */
    color: var(--color-ink-soft);
    cursor: default;
  }

  .track-cell.current {
    border: 2px solid var(--color-wax);
    font-weight: var(--font-weight-semibold);
    box-shadow: var(--shadow-panel);
  }

  .track-legend {
    /* ink-soft, not ink-faint (spec §13.10's contrast rule): the fainter token measures too close
       to the 4.5:1 body-text floor against the panel background to risk at text-xs. */
    margin: 0;
    font-size: var(--text-xs);
    color: var(--color-ink-soft);
  }
</style>
