<script lang="ts">
  import { m } from '../i18n';
  import type { TracePoint } from '../storage';
  import HelpButton from './HelpButton.svelte';
  import {
    PLOT_LEFT,
    PLOT_RIGHT,
    TRACE_HEIGHT,
    TRACE_WIDTH,
    MIN_TRACE_POINTS,
    imprecisionLabel,
    traceDots,
    traceGridlines,
    traceLabelParts,
    traceRoundLabels,
  } from './trace';

  /** The win-chance trace under tier 1 (spec §8.7): one dot per round that has a finished
   *  run, drawn from two points on and collapsed entirely below that. `precisionTarget` is the
   *  auto-run's half-width target — the label mentions precision only when a point misses it. */
  let { trace, precisionTarget }: { trace: readonly TracePoint[]; precisionTarget: number } =
    $props();

  const dots = $derived(traceDots(trace));
  const gridlines = traceGridlines();
  const roundLabels = $derived(traceRoundLabels(trace));
  const label = $derived.by(() => {
    if (trace.length < MIN_TRACE_POINTS) return '';
    const { earlier, current } = traceLabelParts(trace);
    const args = { count: trace.at(-1)!.round, earlier, current };
    const widest = imprecisionLabel(trace, precisionTarget);
    return widest === null
      ? m.rail_trace_label(args)
      : m.rail_trace_label_imprecise({ ...args, halfWidth: widest });
  });
</script>

{#if trace.length >= MIN_TRACE_POINTS}
  {const last = $derived(dots.at(-1)!)}
  <h3 class="flex items-center gap-2 text-sm text-(--color-ink-soft)">
    {m.rail_trace_heading()}
    <HelpButton topic="trace" label={m.rail_trace_heading()} />
  </h3>
  <div>
    <!-- Drawn in viewBox units and scaled to the rail's width, text included; the labels are
         `aria-hidden` because the `aria-label` already reads out every value. -->
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 {TRACE_WIDTH} {TRACE_HEIGHT}"
      class="w-full max-w-xs text-(--color-ink)"
    >
      <g aria-hidden="true" font-size="9" fill="currentColor">
        {#each gridlines as line (line.value)}
          <line
            x1={PLOT_LEFT}
            x2={PLOT_RIGHT}
            y1={line.y}
            y2={line.y}
            stroke="var(--color-rule)"
            stroke-dasharray={line.value === 0.5 ? undefined : '2 2'}
          />
          <text x={PLOT_LEFT - 4} y={line.y} text-anchor="end" dominant-baseline="middle">
            {line.label}
          </text>
        {/each}
        {#each roundLabels as roundLabel (roundLabel.round)}
          <text
            x={roundLabel.x}
            y={TRACE_HEIGHT - 3}
            text-anchor="middle"
            fill="var(--color-ink-soft)"
          >
            {roundLabel.round}
          </text>
        {/each}
        <text x={last.x + last.r + 3} y={last.y} dominant-baseline="middle" font-weight="bold">
          {traceLabelParts(trace).current}
        </text>
      </g>
      {#each dots as dot, i (trace[i]!.round)}
        <circle cx={dot.x} cy={dot.y} r={dot.r} fill="currentColor" />
      {/each}
    </svg>
  </div>
{/if}
