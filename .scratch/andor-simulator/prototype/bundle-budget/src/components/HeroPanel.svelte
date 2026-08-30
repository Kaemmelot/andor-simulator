<script>
  import { app, EMOJI, dieCount } from '../lib/state.svelte.js';
  import { m } from '../lib/i18n.js';
  import Track from './Track.svelte';
  import NumberField from './NumberField.svelte';
  import Help from './Help.svelte';

  let { kind } = $props();
  const h = $derived(app.heroes[kind]);
  const inertHelm = $derived(h.items.helm && (kind === 'archer' || kind === 'wizard'));
  const notes = $derived([
    inertHelm ? m.inert() + ': ' + m.helm() : null,
    h.locks.brew ? m.locked() + ': ' + m.brew() : null,
    h.locks.shield ? m.locked() + ': ' + m.shield() : null
  ].filter(Boolean));
</script>

<section class="panel p-4">
  <header class="mb-3 flex items-baseline justify-between gap-3">
    <h2 class="text-xl">
      <span aria-hidden="true">{EMOJI[kind]}</span> {m[kind]()}
    </h2>
    <label class="flex items-center gap-2 text-sm text-ink-soft">
      <input type="checkbox" bind:checked={h.participating} />
      {m.participating()}
    </label>
  </header>

  <!-- 10: strength renders ABOVE willpower -->
  <div class="mb-4">
    <div class="mb-1 flex items-baseline gap-2">
      <h3 class="text-sm tracking-wider text-ink-soft uppercase">{m.strength()}</h3>
      <Help topic="round" />
      <span class="nums ml-auto text-sm text-ink-faint">
        {h.str}{h.strModifier ? ` (${h.strModifier > 0 ? '+' : '−'}${Math.abs(h.strModifier)})` : ''}
      </span>
    </div>
    <Track bind:value={h.str} max={14} label={m.strength()} modifier={h.strModifier} />
  </div>

  <div class="mb-4">
    <div class="mb-1 flex items-baseline gap-2">
      <h3 class="text-sm tracking-wider text-ink-soft uppercase">{m.willpower()}</h3>
      <Help topic="round" />
      <span class="nums ml-auto text-sm text-ink-faint">
        {dieCount(h)} × 🎲
      </span>
    </div>
    <Track bind:value={h.wp} max={20} label={m.willpower()} modifier={h.wpModifier} />
  </div>

  <div class="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
    <label class="flex flex-col gap-1 text-sm text-ink-soft">
      {m.hours()}
      <NumberField bind:value={h.hours} min={0} max={7} label={m.hours()} />
    </label>
    <label class="flex flex-col gap-1 text-sm text-ink-soft">
      {m.overtime()}
      <NumberField bind:value={h.overtime} min={0} max={3} label={m.overtime()} />
    </label>
    <label class="flex flex-col gap-1 text-sm text-ink-soft">
      {m.retreatThreshold()}
      <NumberField bind:value={h.retreatThreshold} min={0} max={20} label={m.retreatThreshold()} />
    </label>
    <label class="flex flex-col gap-1 text-sm text-ink-soft">
      {m.willpower()} ±
      <NumberField bind:value={h.wpModifier} min={-9} max={9} label="±" />
    </label>
  </div>

  <div>
    <div class="mb-2 flex items-baseline gap-2">
      <h3 class="text-sm tracking-wider text-ink-soft uppercase">{m.items()}</h3>
      <Help topic="shield" />
    </div>
    <div class="flex flex-wrap gap-2">
      <label class="flex items-center gap-2 rounded border border-rule bg-panel-2 px-3 py-2 text-sm">
        <input type="checkbox" bind:checked={h.items.helm} />
        <span aria-hidden="true">{EMOJI.helm}</span> {m.helm()}
      </label>
      <label class="flex items-center gap-2 rounded border border-rule bg-panel-2 px-3 py-2 text-sm">
        <input type="checkbox" bind:checked={h.items.runeStones} />
        <span aria-hidden="true">{EMOJI.runeStones}</span> {m.runeStones()}
      </label>
      <div class="flex items-center gap-2 rounded border border-rule bg-panel-2 px-3 py-2 text-sm">
        <span aria-hidden="true">{EMOJI.brew}</span> {m.brew()}
        <NumberField bind:value={h.items.brewPortions} min={0} max={2} label={m.brew()} />
        <button
          type="button"
          class="text-ink-faint hover:text-wax"
          aria-pressed={h.locks.brew}
          aria-label={m.lockItem()}
          onclick={() => (h.locks.brew = !h.locks.brew)}
        >{h.locks.brew ? EMOJI.lock : '🔓'}</button>
      </div>
      <div class="flex items-center gap-2 rounded border border-rule bg-panel-2 px-3 py-2 text-sm">
        <span aria-hidden="true">{EMOJI.shield}</span> {m.shield()}
        <NumberField bind:value={h.items.shieldUses} min={0} max={2} label={m.shield()} />
        <button
          type="button"
          class="text-ink-faint hover:text-wax"
          aria-pressed={h.locks.shield}
          aria-label={m.lockItem()}
          onclick={() => (h.locks.shield = !h.locks.shield)}
        >{h.locks.shield ? EMOJI.lock : '🔓'}</button>
      </div>
    </div>

    {#if notes.length}
      <ul class="mt-3 space-y-1 text-sm text-ink-faint">
        {#each notes as n}<li>· {n}</li>{/each}
      </ul>
    {/if}
  </div>
</section>
