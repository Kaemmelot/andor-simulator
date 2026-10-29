<script lang="ts">
  import { m } from '../i18n';
  import type { TracePoint } from '../storage';
  import HelpButton from './HelpButton.svelte';
  import {
    TRACE_HEIGHT,
    TRACE_WIDTH,
    MIN_TRACE_POINTS,
    imprecisionLabel,
    traceDots,
    traceLabelParts,
  } from './trace';

  /** The win-chance trace under tier 1 (spec §8.7): one dot per round that has a finished
   *  run, drawn from two points on and collapsed entirely below that. `precisionTarget` is the
   *  auto-run's half-width target — the label mentions precision only when a point misses it. */
  let { trace, precisionTarget }: { trace: readonly TracePoint[]; precisionTarget: number } =
    $props();

  const dots = $derived(traceDots(trace));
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
  <div class="flex items-center gap-2">
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 {TRACE_WIDTH} {TRACE_HEIGHT}"
      class="h-6 w-full max-w-48 text-(--color-ink-soft)"
    >
      {#each dots as dot, i (trace[i]!.round)}
        <circle cx={dot.x} cy={dot.y} r={dot.r} fill="currentColor" />
      {/each}
    </svg>
    <HelpButton label={m.rail_trace_help_label()} text={m.rail_trace_help_text()} />
  </div>
{/if}
