<script>
  import { app, EMOJI } from '../lib/state.svelte.js';
  import { m } from '../lib/i18n.js';
  import Track from './Track.svelte';
  import NumberField from './NumberField.svelte';
  import SelectField from './SelectField.svelte';
  import Help from './Help.svelte';

  const c = $derived(app.creature);
  const isDragon = $derived(c.health.unit === 'lives');
  const presets = [
    { value: 'gor', label: 'Gor' }, { value: 'skral', label: 'Skral' },
    { value: 'wardrak', label: 'Wardrak' }, { value: 'troll', label: 'Troll' },
    { value: 'towerSkral', label: 'Turm-Skral' }, { value: 'dragon', label: 'Drache' },
    { value: 'custom', label: '—' }
  ];
  let advanced = $state(false);
</script>

<section class="panel p-4">
  <header class="mb-3 flex items-baseline gap-2">
    <h2 class="text-xl">
      <span aria-hidden="true">{isDragon ? EMOJI.dragon : EMOJI.creature}</span> {m.creature()}
    </h2>
    <Help topic="round" />
  </header>

  <div class="mb-4 grid gap-3 sm:grid-cols-2">
    <label class="flex flex-col gap-1 text-sm text-ink-soft">
      {m.creatureName()}
      <SelectField bind:value={c.presetKind} items={presets} label={m.creatureName()} />
    </label>
    <label class="flex flex-col gap-1 text-sm text-ink-soft">
      {m.creatureNote()}
      <input
        class="rounded border border-rule bg-panel-2 px-3 py-2 outline-none"
        bind:value={c.note}
        placeholder="—"
      />
    </label>
  </div>

  <div class="mb-4">
    <h3 class="mb-1 text-sm tracking-wider text-ink-soft uppercase">{m.strength()}</h3>
    <div class="flex items-center gap-3">
      <NumberField bind:value={c.str} min={0} max={40} label={m.strength()} />
      <span class="text-sm text-ink-faint">± <NumberField bind:value={c.strModifier} min={-9} max={9} label="±" /></span>
    </div>
  </div>

  {#if isDragon}
    <div class="mb-4">
      <div class="mb-1 flex items-baseline gap-2">
        <h3 class="text-sm tracking-wider text-ink-soft uppercase">{m.lives()}</h3>
        <Help topic="shield" />
        <span class="nums ml-auto text-sm text-ink-faint">{c.dragonCards.length}</span>
      </div>
      <p class="text-sm text-ink-faint">
        {m.dragonStack()} — {m.dragonStackPinned()}
      </p>
    </div>
  {:else}
    <div class="mb-4">
      <h3 class="mb-1 text-sm tracking-wider text-ink-soft uppercase">{m.willpower()}</h3>
      <Track bind:value={c.health.current} max={20} label={m.willpower()} modifier={c.wpModifier} />
    </div>
  {/if}

  <button
    type="button"
    class="text-sm text-ink-soft underline decoration-dotted underline-offset-4"
    onclick={() => (advanced = !advanced)}
  >{advanced ? '▾' : '▸'} {m.settings()}</button>

  {#if advanced}
    <div class="mt-3 rounded border border-dashed border-rule p-3">
      <label class="flex items-center gap-2 text-sm">
        <input type="checkbox" bind:checked={c.dragonCardsPinned} />
        {m.dragonStackPinned()}
      </label>
    </div>
  {/if}
</section>
