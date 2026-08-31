<script lang="ts">
  import { DEFAULT_TEXT_SIZE_PX } from './config';
  import type { BattleOutcome, HeroKind } from './engine';
  import { deriveFightSeed, reseed } from './engine';
  import { heroLabel, m } from './i18n';
  import { type AppState, type BattleMode, createAppState } from './state';
  import RunRail from './ui/RunRail.svelte';
  import SelectorRow from './ui/SelectorRow.svelte';

  // `theme`/`size` URL params (ticket 11, spec §13.9): the render harness's own contrast pass
  // still drives every combination this way — there is no Settings-card theme switch until ticket
  // 14, so this is also, for now, the *only* way to reach `leather` or a non-default text size.
  // Once a real switch exists these params keep working as an override on top of it.
  const TEXT_SIZES = [16, 18, 21, 24] as const;
  const params = new URLSearchParams(window.location.search);
  const requestedTheme = params.get('theme');
  const requestedSize = Number(params.get('size'));

  /**
   * The app's real frame (spec §13.1, ticket 13): two selector rows and exactly one open panel,
   * the rail, and a reserved history column. The panels themselves are stubs — tickets 14-21 fill
   * them in; this ticket only has to get "you never see a hero and the creature at once" and the
   * two-breakpoint layout right, with the rail wired to a live `AppState`.
   */
  type PanelId = `hero:${HeroKind}` | 'creature' | 'group' | 'settings';

  let appState = $state<AppState | null>(null);
  let openPanel = $state<PanelId | null>(null);

  $effect(() => {
    let cancelled = false;
    createAppState().then((created) => {
      if (!cancelled) appState = created;
    });
    return () => {
      cancelled = true;
      appState?.destroy();
    };
  });

  // Whichever hero list actually produced the on-screen aggregate (spec §8.5): `odds` runs off
  // `configState`, `autopilot`/`play` off the live `battleState` (spec §11.6's "mid-round progress
  // included").
  const reportSourceState = $derived(
    appState === null
      ? null
      : appState.mode === 'odds'
        ? appState.configState
        : appState.battleState,
  );

  const heroPanels = $derived(
    (reportSourceState?.heroes ?? []).map((hero) => ({
      id: `hero:${hero.kind}` as PanelId,
      label: heroLabel(hero.kind),
    })),
  );

  // `$derived`, not a plain const (unlike `MODES`/`OUTCOME_BUTTONS` in `RunRail`, which store
  // message *functions* and call them at render time): this stores the called-through *strings*,
  // so it has to re-run on every locale switch rather than freezing whichever locale was active
  // when the component first mounted.
  const configPanels = $derived<{ id: PanelId; label: string }[]>([
    { id: 'creature', label: m.panel_creature() },
    { id: 'group', label: m.panel_group() },
    { id: 'settings', label: m.panel_settings() },
  ]);

  function selectPanel(id: PanelId): void {
    openPanel = openPanel === id ? null : id;
  }

  function onModeChange(mode: BattleMode): void {
    appState?.setMode(mode);
  }

  /** "Open an example win / wipe / withdrawal", and "open an aborted fight" (spec §8.4, ticket
   *  13): reproduces fight `fightIndex` of the finished run from `runSeed + index` and drops the
   *  user into `play` on it, ready to step through what actually happened. */
  function onOpenExampleFight(_outcome: BattleOutcome, fightIndex: number): void {
    const state = appState;
    if (state === null || state.lastRun === null) return;
    const seed = deriveFightSeed(state.lastRun.runSeed, fightIndex);
    state.editConfig((config) => reseed(config, seed));
    state.setMode('play');
  }

  const themeDataAttr = $derived.by(() => {
    if (requestedTheme === 'leather') return 'leather';
    if (requestedTheme === 'parchment') return '';
    const theme = appState?.settings.theme ?? 'system';
    if (theme === 'dark') return 'leather';
    if (theme === 'light') return '';
    return (window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false) ? 'leather' : '';
  });

  const textSizePx = $derived(
    (TEXT_SIZES as readonly number[]).includes(requestedSize)
      ? requestedSize
      : (appState?.settings.textSizePx ?? DEFAULT_TEXT_SIZE_PX),
  );

  $effect(() => {
    document.documentElement.dataset.theme = themeDataAttr;
    document.documentElement.style.setProperty('--app-text-size', `${textSizePx}px`);
  });
</script>

{#if appState === null}
  <p class="p-6">{m.app_loading()}</p>
{:else}
  {@const state = appState}
  <main
    class="mx-auto flex max-w-6xl flex-col gap-4 p-4 lg:grid lg:grid-cols-[280px_1fr_320px] lg:items-start lg:gap-6"
  >
    <RunRail
      mode={state.mode}
      run={state.run}
      aggregate={state.aggregate}
      heroes={reportSourceState?.heroes ?? []}
      lastRun={state.lastRun}
      manualFightCap={state.settings.manualFightCount}
      isDragonFight={reportSourceState?.creature.health.unit === 'lives'}
      {onModeChange}
      onRun={() => state.runManual()}
      onStop={() => state.cancelRun()}
      {onOpenExampleFight}
    />

    <section class="flex flex-col gap-4">
      <SelectorRow
        items={heroPanels}
        openId={openPanel}
        label={m.selector_row_heroes()}
        onselect={selectPanel}
      />
      <SelectorRow
        items={configPanels}
        openId={openPanel}
        label={m.selector_row_config()}
        onselect={selectPanel}
      />

      {#if openPanel !== null}
        <div class="panel p-4">
          <p class="text-(--color-ink-soft)">
            {openPanel.startsWith('hero:') ? heroLabel(openPanel.slice(5) as HeroKind) : openPanel}
          </p>
        </div>
      {/if}
    </section>

    <aside class="panel hidden flex-col gap-2 p-4 lg:flex">
      <h2 class="text-lg">{m.history_heading()}</h2>
    </aside>
  </main>
{/if}
