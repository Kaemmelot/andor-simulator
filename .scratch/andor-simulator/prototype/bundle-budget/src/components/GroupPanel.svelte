<script>
  import { app, EMOJI } from '../lib/state.svelte.js';
  import { m } from '../lib/i18n.js';
  import NumberField from './NumberField.svelte';
  import SelectField from './SelectField.svelte';
  import Roster from './Roster.svelte';
  import Help from './Help.svelte';

  let override = $state(false);
  const difficulties = [
    { value: 'easy', label: m.difficultyEasy() },
    { value: 'normal', label: m.difficultyNormal() }
  ];
  let playerCount = $state(4);
</script>

<section class="panel p-4">
  <header class="mb-3 flex items-baseline gap-2">
    <h2 class="text-xl"><span aria-hidden="true">🛡️</span> {m.group()}</h2>
    <Help topic="round" />
  </header>

  <div class="mb-4">
    <h3 class="mb-2 text-sm tracking-wider text-ink-soft uppercase">
      {m.order()} <span class="normal-case tracking-normal">— {m.dragToReorder()}</span>
    </h3>
    <Roster />
  </div>

  <div class="mb-4">
    <h3 class="mb-2 text-sm tracking-wider text-ink-soft uppercase">{m.ally()}</h3>
    <div class="flex flex-wrap gap-2">
      <label class="flex items-center gap-2 rounded border border-rule bg-panel-2 px-3 py-2 text-sm">
        <input type="checkbox" bind:checked={app.allies.thorald} />
        <span aria-hidden="true">{EMOJI.ally}</span> {m.allyThorald()}
      </label>
      <label class="flex items-center gap-2 rounded border border-rule bg-panel-2 px-3 py-2 text-sm">
        <input type="checkbox" bind:checked={app.allies.dwarves} />
        <span aria-hidden="true">{EMOJI.ally}</span> {m.allyDwarves()}
      </label>
    </div>
    <p class="mt-2 text-sm text-ink-faint">{m.allyBonus()}</p>
  </div>

  <div class="grid gap-3 sm:grid-cols-2">
    <label class="flex flex-col gap-1 text-sm text-ink-soft">
      {m.difficulty()}
      <SelectField bind:value={app.difficulty} items={difficulties} label={m.difficulty()} />
    </label>
    <div class="flex flex-col gap-1 text-sm text-ink-soft">
      <span class="flex items-center gap-2">
        {m.playerCount()}
        <label class="flex items-center gap-1 text-xs">
          <input type="checkbox" bind:checked={override} />
          {m.playerCountOverride()}
        </label>
      </span>
      <NumberField bind:value={playerCount} min={2} max={4} label={m.playerCount()} />
    </div>
  </div>
</section>
