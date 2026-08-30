<script>
  import { app } from '../lib/state.svelte.js';
  import { m } from '../lib/i18n.js';
  import SelectField from './SelectField.svelte';

  let filter = $state('all');
  const filters = [
    { value: 'all', label: '—' },
    { value: 'odds', label: m.modeOdds() },
    { value: 'autopilot', label: m.modeAutopilot() },
    { value: 'play', label: m.modePlay() }
  ];
  const shown = $derived(app.history.filter((e) => filter === 'all' || e.mode === filter));
</script>

<aside class="panel flex flex-col gap-3 overflow-y-auto p-4">
  <header class="flex items-baseline justify-between gap-2">
    <h2 class="text-lg">{m.history()}</h2>
    <button
      type="button"
      class="text-sm text-ink-soft lg:hidden"
      onclick={() => (app.historyOpen = false)}
    >✕</button>
  </header>

  <SelectField bind:value={filter} items={filters} label={m.history()} />

  <ul class="flex flex-col gap-2">
    {#each shown as e (e.id)}
      <li class="rounded border border-rule bg-panel-2 p-3">
        <div class="flex items-baseline justify-between gap-2">
          <span class="font-display">{e.name ?? m.autosave()}</span>
          <span class="nums text-xs text-ink-faint">{e.savedAt}</span>
        </div>
        <div class="mt-1 flex items-center gap-2 text-xs text-ink-faint">
          <span>{e.mode === 'odds' ? m.modeOdds() : e.mode === 'play' ? m.modePlay() : m.modeAutopilot()}</span>
          {#if e.origin === 'auto'}<span>· {m.autosave()}</span>{/if}
          <button type="button" class="ml-auto hover:text-wax" aria-label={m.deleteEntry()}>🗑</button>
        </div>
      </li>
    {/each}
  </ul>

  <div class="mt-auto flex flex-wrap gap-2 border-t border-rule pt-3 text-sm">
    <button type="button" class="rounded border border-rule bg-panel-2 px-3 py-2">{m.removeAutosaves()}</button>
    <button type="button" class="rounded border border-wax/60 px-3 py-2 text-wax">{m.clearAll()}</button>
  </div>
</aside>
