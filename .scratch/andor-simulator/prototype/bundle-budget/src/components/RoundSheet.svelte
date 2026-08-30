<script>
  /* 11: play does not drive the round — it records and adjudicates one the
     table has already played. A round sheet: head, one row per hero, the
     creature as the last row, battle value at the foot. Everything stays
     editable until Apply. */
  import { app, EMOJI } from '../lib/state.svelte.js';
  import { m } from '../lib/i18n.js';
  import DieTrain from './DieTrain.svelte';
  import NumberField from './NumberField.svelte';
  import Help from './Help.svelte';

  const p = $derived(app.play);
</script>

<section class="panel p-4">
  <header class="mb-3 flex flex-wrap items-baseline gap-3">
    <h2 class="text-xl">{m.roundNumber(p.round)}</h2>
    <NumberField bind:value={p.round} min={1} max={20} label={m.roundNumber(p.round)} />
    <Help topic="round" />
    <button type="button" class="ml-auto rounded border border-rule bg-panel-2 px-3 py-2 text-sm">
      ↶ {m.stepBack()}
    </button>
  </header>

  <div class="overflow-x-auto">
    <table class="w-full text-sm">
      <thead>
        <tr class="text-xs tracking-wide text-ink-soft uppercase">
          <th class="text-left font-normal">{m.heroes()}</th>
          <th class="text-left font-normal">{m.dieTrain()}</th>
          <th class="text-left font-normal">{m.items()}</th>
          <th class="text-right font-normal">Wert</th>
        </tr>
      </thead>
      <tbody>
        {#each p.rows as row (row.kind)}
          <tr class="border-t border-rule/40 align-top {row.waiting ? 'bg-panel' : ''}">
            <td class="py-2 whitespace-nowrap">{EMOJI[row.kind]} {m[row.kind]()}</td>
            <td class="py-2"><DieTrain dice={row.dice} waiting={row.waiting} /></td>
            <td class="py-2">
              {#if row.item}
                <span class="rounded border border-rule bg-panel-2 px-2 py-1 text-xs">
                  {EMOJI[row.item] ?? '•'} {row.item === 'helm' ? m.helm() : m.herb()}
                </span>
              {:else}
                <span class="text-ink-faint">—</span>
              {/if}
            </td>
            <td class="nums py-2 text-right">{row.value}</td>
          </tr>
        {/each}
        <tr class="border-t-2 border-rule-strong align-top">
          <td class="py-2 whitespace-nowrap">{EMOJI.creature} {m.creature()}</td>
          <td class="py-2"><DieTrain dice={p.creatureDice} waiting={false} /></td>
          <td class="py-2 text-ink-faint">—</td>
          <td class="nums py-2 text-right">{app.creature.str + 6}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr class="border-t border-rule">
          <th colspan="3" class="py-2 text-left font-normal text-ink-soft">
            {m.projectedValue('')}
          </th>
          <td class="nums py-2 text-right font-display text-lg">{p.battleValue}</td>
        </tr>
      </tfoot>
    </table>
  </div>

  <p class="mt-3 rounded border border-dashed border-gold/60 bg-gold/10 px-3 py-2 text-sm">
    <strong>{m.rulesRemark()}:</strong> {m.warningOnly()}
  </p>

  <div class="mt-4 flex gap-2">
    <button type="button" class="rounded border border-rule-strong bg-parchment-3 px-4 py-3 font-display">
      {m.apply()}
    </button>
    <button type="button" class="rounded border border-rule bg-panel-2 px-4 py-3">
      {m.cancel()}
    </button>
  </div>
</section>
