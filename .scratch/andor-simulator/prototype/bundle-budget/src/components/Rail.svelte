<script>
  /* 06: three tiers, win chance alone at the top. Every reported number
     carries its interval (10). */
  import { app, iv, pct, EMOJI } from '../lib/state.svelte.js';
  import { m } from '../lib/i18n.js';
  import Histogram from './Histogram.svelte';
  import Help from './Help.svelte';

  const r = $derived(app.result);
  const modes = [['odds', m.modeOdds()], ['autopilot', m.modeAutopilot()], ['play', m.modePlay()]];
</script>

<aside class="panel flex flex-col gap-4 p-4" class:opacity-60={app.stale}>
  <nav class="flex gap-1 rounded border border-rule bg-panel-2 p-1" aria-label="mode">
    {#each modes as [v, label]}
      <button
        type="button"
        class="flex-1 rounded-sm px-2 py-2 text-sm
               {app.mode === v ? 'bg-parchment-3 text-ink shadow-panel' : 'text-ink-soft'}"
        aria-pressed={app.mode === v}
        onclick={() => (app.mode = v)}
      >{label}</button>
    {/each}
  </nav>

  <div class="flex gap-2">
    <button
      type="button"
      class="flex-1 rounded border border-rule-strong bg-parchment-3 px-4 py-3 font-display"
      onclick={() => (app.running = !app.running)}
    >{app.running ? m.stop() : m.run()}</button>
    <button
      type="button"
      class="rounded border border-rule bg-panel-2 px-3 py-3"
      aria-label={m.history()}
      onclick={() => (app.historyOpen = !app.historyOpen)}
    >📜</button>
  </div>

  {#if r.aborted.p > 0}
    <p class="rounded border border-wax/50 bg-wax/10 px-3 py-2 text-sm text-wax">
      ⚠ {m.abortedWarning(pct(r.aborted.p))}
    </p>
  {/if}

  <div>
    <div class="flex items-baseline gap-2">
      <h2 class="text-sm tracking-wider text-ink-soft uppercase">{m.winChance()}</h2>
      <Help topic="wilson" />
      {#if app.stale}<span class="ml-auto text-xs text-wax">{m.stale()}</span>{/if}
    </div>
    <p class="nums font-display text-2xl">{pct(r.win.p)}</p>
    <p class="nums text-sm text-ink-faint">{(100 * r.win.lo).toFixed(1)}–{(100 * r.win.hi).toFixed(1)}</p>
  </div>

  <dl class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 border-t border-rule pt-3 text-sm">
    <dt class="text-ink-soft">{m.outcomeWin()}</dt><dd class="nums">{iv(r.win)}</dd>
    <dt class="text-ink-soft">{m.outcomeDefeated()}</dt><dd class="nums">{iv(r.defeated)}</dd>
    <dt class="text-ink-soft">{m.outcomeWithdrawal()}</dt><dd class="nums">{iv(r.withdrawal)}</dd>
    <dt class="text-ink-soft">{m.outcomeAborted()}</dt><dd class="nums">{iv(r.aborted)}</dd>
    <dt class="text-ink-soft">{m.itemLossChance()}</dt><dd class="nums">{iv(r.itemLoss)}</dd>
  </dl>

  <div class="overflow-x-auto border-t border-rule pt-3">
    <table class="w-full text-sm">
      <thead>
        <tr class="text-xs tracking-wide text-ink-soft uppercase">
          <th class="text-left font-normal">{m.heroes()}</th>
          <th class="text-right font-normal">{m.knockOutChance()}</th>
          <th class="text-right font-normal">{m.willpowerLeft()}</th>
          <th class="text-right font-normal">{m.expectedStrengthLoss()}</th>
        </tr>
      </thead>
      <tbody>
        {#each app.order as k}
          {@const h = r.heroes[k]}
          <tr class="border-t border-rule/40">
            <td class="py-1">{EMOJI[k]} {m[k]()}</td>
            <td class="nums py-1 text-right">{pct(h.ko)}</td>
            <td class="nums py-1 text-right">{h.wp.toFixed(1)} <span class="text-ink-faint">({h.wpLo.toFixed(1)}–{h.wpHi.toFixed(1)})</span></td>
            <td class="nums py-1 text-right">{h.str.toFixed(2)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="mt-1 text-xs text-ink-faint">{m.willpowerLeft()} — {m.willpowerLeftNote()}</p>
  </div>

  <Histogram />
</aside>
