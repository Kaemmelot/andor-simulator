<script>
  /* 10: two selector rows — four heroes, then Creature · Group · Settings —
     with exactly ONE panel open. Two layouts, not three: one centred column,
     and at >=1000px the run rail becomes a left sidebar with history as a
     third column. */
  import { app, EMOJI } from './lib/state.svelte.js';
  import { m } from './lib/i18n.js';
  import Roster from './components/Roster.svelte';
  import HeroPanel from './components/HeroPanel.svelte';
  import CreaturePanel from './components/CreaturePanel.svelte';
  import GroupPanel from './components/GroupPanel.svelte';
  import SettingsPanel from './components/SettingsPanel.svelte';
  import RoundSheet from './components/RoundSheet.svelte';
  import Rail from './components/Rail.svelte';
  import HistoryList from './components/HistoryList.svelte';
  import HelpModal from './components/HelpModal.svelte';
  import UpdateLamp from './components/UpdateLamp.svelte';

  const secondRow = [
    ['creature', m.creature(), EMOJI.creature],
    ['group', m.group(), '🛡️'],
    ['settings', m.settings(), '⚙️']
  ];

  $effect(() => {
    document.documentElement.style.setProperty('--app-text-size', app.textSize + 'px');
    document.documentElement.lang = app.locale;
  });
</script>

<div class="relative z-10 mx-auto grid max-w-[1600px] gap-4 p-3 sm:p-4
            lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start
            {app.historyOpen ? 'lg:grid-cols-[320px_minmax(0,1fr)_300px]' : ''}">

  <header class="flex items-center gap-3 lg:col-span-full">
    <h1 class="font-display text-xl sm:text-2xl">{m.appName()}</h1>
    <div class="ml-auto"><UpdateLamp /></div>
  </header>

  <div class="lg:sticky lg:top-4">
    <Rail />
  </div>

  <main class="flex flex-col gap-4">
    <Roster />

    <nav class="flex flex-wrap gap-2" aria-label="panels">
      {#each secondRow as [v, label, icon]}
        <button
          type="button"
          class="flex items-center gap-2 rounded border px-3 py-2 text-sm
                 {app.selected === v ? 'border-wax bg-panel shadow-panel' : 'border-rule bg-panel-2'}"
          onclick={() => (app.selected = v)}
        >
          <span aria-hidden="true">{icon}</span>{label}
        </button>
      {/each}
    </nav>

    {#if app.mode === 'play'}
      <RoundSheet />
    {/if}

    {#if app.selected === 'creature'}
      <CreaturePanel />
    {:else if app.selected === 'group'}
      <GroupPanel />
    {:else if app.selected === 'settings'}
      <SettingsPanel />
    {:else}
      <HeroPanel kind={app.selected} />
    {/if}
  </main>

  {#if app.historyOpen}
    <div class="fixed inset-x-0 bottom-0 z-40 max-h-[70dvh] lg:static lg:z-auto lg:max-h-[85dvh]">
      <HistoryList />
    </div>
  {/if}
</div>

<HelpModal />
