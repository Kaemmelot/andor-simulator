<script>
  /* 10: the histogram defaults to 7 bins; 06: bins 1–20 plus 20+ underneath. */
  import { app } from '../lib/state.svelte.js';
  import { m } from '../lib/i18n.js';
  import Help from './Help.svelte';

  let bins = $state(7);
  let open = $state(false);

  const binned = $derived.by(() => {
    const raw = app.result.rounds;
    const per = Math.ceil(raw.length / bins);
    const out = [];
    for (let i = 0; i < raw.length; i += per) {
      out.push({ from: i + 1, to: Math.min(raw.length, i + per), n: raw.slice(i, i + per).reduce((a, b) => a + b, 0) });
    }
    return out;
  });
  const max = $derived(Math.max(1, ...binned.map((b) => b.n)));
</script>

<div class="border-t border-rule pt-3">
  <button
    type="button"
    class="flex w-full items-baseline gap-2 text-sm tracking-wider text-ink-soft uppercase"
    onclick={() => (open = !open)}
  >
    <span aria-hidden="true">{open ? '▾' : '▸'}</span>
    {m.roundHistogram()}
  </button>

  {#if open}
    <div class="mt-3 flex items-end gap-1" role="img" aria-label={m.roundHistogram()}>
      {#each binned as b}
        <div class="flex flex-1 flex-col items-center gap-1">
          <div
            class="w-full rounded-sm bg-gold/60"
            style="height: {Math.max(2, Math.round(52 * b.n / max))}px"
          ></div>
          <span class="nums text-[10px] text-ink-faint">{b.from}–{b.to}</span>
        </div>
      {/each}
    </div>
    <label class="mt-2 flex items-center gap-2 text-xs text-ink-faint">
      {m.bins()}
      <input type="range" min="4" max="21" bind:value={bins} class="flex-1" />
      <span class="nums">{bins}</span>
      <Help topic="wilson" />
    </label>
  {/if}
</div>
