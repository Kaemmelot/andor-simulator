<script>
  /* 11: legal faces as chips — six for a d6, FOUR for the black die
     (6, 8, 10, 12) — with number keys mapped to chip position. */
  let { dice = [], waiting = false, black = false } = $props();
  const faces = $derived(black ? [6, 8, 10, 12] : [1, 2, 3, 4, 5, 6]);

  function onKey(e) {
    const i = parseInt(e.key, 10);
    if (i < 1 || i > faces.length) return;
    e.preventDefault();
    e.currentTarget.parentElement?.querySelectorAll('button')[i - 1]?.click();
  }
</script>

<div class="flex flex-wrap items-center gap-1">
  {#each dice as d}
    <span class="nums grid size-8 place-items-center rounded border border-rule-strong bg-panel text-sm">
      {d}
    </span>
  {/each}

  {#if waiting}
    <div class="flex flex-wrap gap-1 rounded border border-dashed border-wax/60 p-1" role="group" aria-label="faces">
      {#each faces as f, i}
        <!-- 11: number keys map to chip POSITION, so the handler lives on the
             chips themselves rather than on a non-interactive wrapper -->
        <button
          type="button"
          class="nums grid size-8 place-items-center rounded-sm border border-rule
                 bg-panel-2 text-sm hover:border-wax"
          aria-label="{f}"
          onkeydown={onKey}
        >{f}<sub class="ml-px text-[9px] text-ink-faint">{i + 1}</sub></button>
      {/each}
    </div>
  {/if}
</div>
