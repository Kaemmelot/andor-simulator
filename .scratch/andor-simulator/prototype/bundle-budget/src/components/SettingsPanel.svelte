<script>
  /* 10: the fourth card charting did not anticipate — difficulty, fight count,
     the editable seed, auto-run delay, the auto-policy thresholds, the
     advisories and appearance. The seed lives only here. */
  import { app } from '../lib/state.svelte.js';
  import { m, setLocale } from '../lib/i18n.js';
  import NumberField from './NumberField.svelte';
  import SelectField from './SelectField.svelte';
  import Help from './Help.svelte';

  const counts = [1000, 10000, 100000];
  const policies = [
    { value: 'auto', label: m.itemsAuto() },
    { value: 'always', label: m.itemsAlways() },
    { value: 'never', label: m.itemsNever() }
  ];
  const locales = [{ value: 'de', label: 'Deutsch' }, { value: 'en', label: 'English' }];

  let advisoryFlip = $state(false);
  let advisoryValue = $state(true);

  function applyLocale(v) { app.locale = v; setLocale(v); }
  function applyTheme(v) {
    app.theme = v;
    document.documentElement.dataset.theme = v;
  }
</script>

<section class="panel p-4">
  <h2 class="mb-3 text-xl"><span aria-hidden="true">⚙️</span> {m.settings()}</h2>

  <div class="mb-5">
    <div class="mb-2 flex items-baseline gap-2">
      <h3 class="text-sm tracking-wider text-ink-soft uppercase">{m.fights()}</h3>
      <Help topic="wilson" />
    </div>
    <div class="flex flex-wrap items-center gap-2">
      {#each counts as n}
        <button
          type="button"
          class="nums rounded border px-3 py-2 text-sm
                 {app.fights === n ? 'border-wax bg-panel' : 'border-rule bg-panel-2'}"
          onclick={() => (app.fights = n)}
        >{n.toLocaleString('de-DE')}</button>
      {/each}
      <NumberField bind:value={app.fights} min={100} max={999999} step={1000} label={m.fights()} />
    </div>
  </div>

  <div class="mb-5 grid gap-3 sm:grid-cols-2">
    <label class="flex flex-col gap-1 text-sm text-ink-soft">
      {m.autoRunDelay()}
      <NumberField bind:value={app.autoRunDelay} min={0} max={5000} step={50} suffix="ms" label={m.autoRunDelay()} />
    </label>
    <div class="flex flex-col gap-1 text-sm text-ink-soft">
      {m.seed()}
      <div class="flex items-center gap-2">
        <input class="nums w-full rounded border border-rule bg-panel-2 px-3 py-2 outline-none" bind:value={app.seed} />
        <button type="button" class="rounded border border-rule bg-panel-2 px-3 py-2" aria-label={m.newSeed()}>⟳</button>
      </div>
    </div>
  </div>

  <div class="mb-5">
    <h3 class="mb-2 text-sm tracking-wider text-ink-soft uppercase">{m.itemsPolicy()}</h3>
    <div class="grid gap-3 sm:grid-cols-4">
      <SelectField bind:value={app.policy.itemsPolicy} items={policies} label={m.itemsPolicy()} />
      <label class="flex flex-col gap-1 text-sm text-ink-soft">
        {m.shieldThreshold()}
        <NumberField bind:value={app.policy.shieldThreshold} min={0} max={20} label={m.shieldThreshold()} />
      </label>
      <label class="flex flex-col gap-1 text-sm text-ink-soft">
        {m.brewThreshold()}
        <NumberField bind:value={app.policy.brewThreshold} min={0} max={12} label={m.brewThreshold()} />
      </label>
      <label class="flex flex-col gap-1 text-sm text-ink-soft">
        {m.strengthThreshold()}
        <NumberField bind:value={app.policy.strengthThreshold} min={0} max={9} label={m.strengthThreshold()} />
      </label>
    </div>
  </div>

  <div class="mb-5 space-y-2 text-sm">
    <label class="flex items-center gap-2">
      <input type="checkbox" bind:checked={advisoryFlip} /> {m.wizardFlipHint(2)}
    </label>
    <label class="flex items-center gap-2">
      <input type="checkbox" bind:checked={advisoryValue} /> {m.projectedValue(31)}
    </label>
  </div>

  <div class="grid gap-3 sm:grid-cols-3">
    <label class="flex flex-col gap-1 text-sm text-ink-soft">
      {m.language()}
      <SelectField bind:value={() => app.locale, applyLocale} items={locales} label={m.language()} />
    </label>
    <div class="flex flex-col gap-1 text-sm text-ink-soft">
      {m.appearance()}
      <div class="flex gap-2">
        {#each [['parchment', m.themeParchment()], ['leather', m.themeLeather()]] as [v, label]}
          <button
            type="button"
            class="flex-1 rounded border px-3 py-2 text-sm
                   {app.theme === v ? 'border-wax bg-panel' : 'border-rule bg-panel-2'}"
            onclick={() => applyTheme(v)}
          >{label}</button>
        {/each}
      </div>
    </div>
    <label class="flex flex-col gap-1 text-sm text-ink-soft">
      {m.textSize()}
      <NumberField bind:value={app.textSize} min={14} max={26} suffix="px" label={m.textSize()} />
    </label>
  </div>
</section>
