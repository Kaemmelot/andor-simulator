<script>
  /* 10: the track is INTERACTIVE and it is the only control for willpower and
     strength — the steppers are gone. Seven cells per row, so the rows break
     after 7 and 14 like the printed board. */
  let { value = $bindable(1), max = 20, label = '', modifier = 0 } = $props();

  const cells = $derived(Array.from({ length: max }, (_, i) => i + 1));
  const effective = $derived(Math.max(0, Math.min(max, value + modifier)));

  function bandOf(n) {
    if (max === 20) return n <= 6 ? 'lo' : n <= 13 ? 'mid' : 'hi';
    return n <= 6 ? 'lo' : 'mid';
  }

  function onKey(e) {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (d) { value = Math.max(1, Math.min(max, value + d)); e.preventDefault(); return; }
    if (e.key === 'Home') { value = 1; e.preventDefault(); }
    if (e.key === 'End') { value = max; e.preventDefault(); }
  }
</script>

<div
  class="grid grid-cols-7 gap-[2px]"
  role="slider"
  tabindex="0"
  aria-label={label}
  aria-valuemin="1"
  aria-valuemax={max}
  aria-valuenow={value}
  onkeydown={onKey}
>
  {#each cells as n (n)}
    <button
      type="button"
      class="nums relative h-8 rounded-sm border text-sm leading-none transition-colors
             {n <= value
               ? 'border-rule-strong text-ink'
               : 'border-rule/50 text-ink-faint'}
             {bandOf(n) === 'lo' ? 'data-lo' : bandOf(n) === 'mid' ? 'data-mid' : 'data-hi'}"
      style="background: {n <= value
        ? `var(--color-band-${bandOf(n)})`
        : 'transparent'}"
      aria-label="{label} {n}"
      onclick={() => (value = n)}
    >
      {n}
      {#if n === effective && modifier !== 0}
        <span class="absolute -top-1 -right-1 text-[10px] text-wax">▾</span>
      {/if}
      {#if n === 7 || n === 14}
        <span class="absolute inset-y-0 -left-px w-px bg-rule-strong"></span>
      {/if}
    </button>
  {/each}
</div>
