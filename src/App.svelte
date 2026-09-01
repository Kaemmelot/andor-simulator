<script lang="ts">
  import { DEFAULT_TEXT_SIZE_PX, TEXT_SIZE_LADDER } from './config';
  import type {
    BattleOutcome,
    CreatureState,
    Difficulty,
    HeroKind,
    HeroState,
    PolicySettings,
  } from './engine';
  import { deriveFightSeed, reseed } from './engine';
  import { m } from './i18n';
  import { type AppState, type BattleMode, type Settings, createAppState } from './state';
  import CreaturePanel from './ui/CreaturePanel.svelte';
  import { applyCreaturePreset, effectivePlayerCount } from './ui/creature-presets';
  import GroupPanel from './ui/GroupPanel.svelte';
  import HeroPanel from './ui/HeroPanel.svelte';
  import HeroRoster from './ui/HeroRoster.svelte';
  import { reorderHeroesByKind } from './ui/hero-order';
  import RunRail from './ui/RunRail.svelte';
  import SelectorRow from './ui/SelectorRow.svelte';
  import SettingsPanel from './ui/SettingsPanel.svelte';

  // `theme`/`size` URL params (ticket 11, spec §13.9): the render harness's own contrast pass
  // still drives every combination this way, on top of the real Settings-card switch ticket 14
  // adds — a param present in the URL always wins, which is what lets the harness force a
  // combination regardless of whatever the user's own settings say.
  const params = new URLSearchParams(window.location.search);
  const requestedTheme = params.get('theme');
  const requestedSize = Number(params.get('size'));

  /**
   * The app's real frame (spec §13.1): two selector rows and exactly one open panel, the rail, and
   * a reserved history column. Ticket 14 fills in the four config cards this shell was built to
   * host; the history column itself is ticket 22's.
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
  // included"). Every config-card edit reads and writes through this same object — `editBattleState`
  // (spec §10) already resolves to `configState` under `odds` and to the live state otherwise, so
  // there is exactly one document in play at a time here too (spec §14.1).
  const editableState = $derived(
    appState === null
      ? null
      : appState.mode === 'odds'
        ? appState.configState
        : appState.battleState,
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

  // -------------------------------------------------------------------------
  // Config-card edits (spec §13.4, §13.5) — every one funnels through `editBattleState`, which is
  // itself `odds`'s round-0 document under `odds` and the live battle everywhere else (spec
  // §14.1), so nothing here has to branch on mode.
  // -------------------------------------------------------------------------

  function updateHeroes(updater: (heroes: HeroState[]) => HeroState[]): void {
    appState?.editBattleState((s) => ({ ...s, heroes: updater(s.heroes) }));
  }

  function reorderHeroes(order: HeroKind[]): void {
    appState?.editBattleState((s) => ({ ...s, heroes: reorderHeroesByKind(s.heroes, order) }));
  }

  function updateCreature(updater: (creature: CreatureState) => CreatureState): void {
    appState?.editBattleState((s) => ({ ...s, creature: updater(s.creature) }));
  }

  function updateAllies(
    updater: (allies: { thorald: boolean; dwarves: boolean }) => {
      thorald: boolean;
      dwarves: boolean;
    },
  ): void {
    appState?.editBattleState((s) => ({ ...s, allies: updater(s.allies) }));
  }

  /** Difficulty and player count both re-fill the creature's preset-derived fields (spec §13.5) —
   *  the same rule `CreaturePanel`'s own preset `<select>` applies, just triggered from elsewhere. */
  function refilledCreature(
    creature: CreatureState,
    difficulty: Difficulty,
    heroes: readonly HeroState[],
    playerCountOverride: number | null,
  ): CreatureState {
    if (creature.presetKind === null) return creature;
    return applyCreaturePreset(
      creature,
      creature.presetKind,
      difficulty,
      effectivePlayerCount(heroes, playerCountOverride),
    );
  }

  function updateDifficulty(value: Difficulty): void {
    appState?.editBattleState((s) => {
      const setup = { ...s.setup, difficulty: value };
      return {
        ...s,
        setup,
        creature: refilledCreature(s.creature, value, s.heroes, setup.playerCountOverride),
      };
    });
  }

  function updatePlayerCountOverride(value: number | null): void {
    appState?.editBattleState((s) => {
      const setup = { ...s.setup, playerCountOverride: value };
      return {
        ...s,
        setup,
        creature: refilledCreature(s.creature, s.setup.difficulty, s.heroes, value),
      };
    });
  }

  function updatePolicy(updater: (policy: PolicySettings) => PolicySettings): void {
    appState?.editBattleState((s) => ({ ...s, policy: updater(s.policy) }));
  }

  /** The seed is a round-0 concept (spec §13.5's "the seed appears only in Settings"): unlike
   *  every other config-card field, this always targets the round-0 document via `reseed`, which
   *  also re-deals an unpinned dragon stack — not `editBattleState`, which would silently reseed a
   *  live mid-fight PRNG stream out from under its own decision log. */
  function setSeed(seed: number): void {
    appState?.editConfig((s) => reseed(s, seed));
  }

  function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    appState?.setSetting(key, value);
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
    (TEXT_SIZE_LADDER as readonly number[]).includes(requestedSize)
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
  {@const editable = editableState}
  <main
    class="mx-auto flex max-w-6xl flex-col gap-4 p-4 lg:grid lg:grid-cols-[280px_1fr_320px] lg:items-start lg:gap-6"
  >
    <RunRail
      mode={state.mode}
      run={state.run}
      aggregate={state.aggregate}
      heroes={editable?.heroes ?? []}
      lastRun={state.lastRun}
      manualFightCap={state.settings.manualFightCount}
      isDragonFight={editable?.creature.health.unit === 'lives'}
      runDisabled={state.hasBlockingError}
      {onModeChange}
      onRun={() => state.runManual()}
      onStop={() => state.cancelRun()}
      {onOpenExampleFight}
    />

    <section class="flex flex-col gap-4">
      <HeroRoster
        order={(editable?.heroes ?? []).map((hero) => hero.kind)}
        selected={openPanel?.startsWith('hero:') ? (openPanel.slice(5) as HeroKind) : null}
        locale={state.settings.locale}
        onselect={(kind) => selectPanel(`hero:${kind}`)}
        onreorder={reorderHeroes}
      />
      <SelectorRow
        items={configPanels}
        openId={openPanel}
        label={m.selector_row_config()}
        onselect={selectPanel}
      />

      {#if openPanel !== null && editable !== null}
        <div class="panel p-4">
          {#if openPanel.startsWith('hero:')}
            {@const kind = openPanel.slice(5) as HeroKind}
            <HeroPanel
              {kind}
              heroes={editable.heroes}
              issues={state.issues}
              onUpdate={updateHeroes}
            />
          {:else if openPanel === 'creature'}
            <CreaturePanel
              creature={editable.creature}
              setup={editable.setup}
              heroes={editable.heroes}
              issues={state.issues}
              onUpdate={updateCreature}
            />
          {:else if openPanel === 'group'}
            <GroupPanel
              allies={editable.allies}
              setup={editable.setup}
              heroes={editable.heroes}
              issues={state.issues}
              onUpdateAllies={updateAllies}
              onUpdateSetup={updatePlayerCountOverride}
            />
          {:else if openPanel === 'settings'}
            <SettingsPanel
              settings={state.settings}
              policy={editable.policy}
              difficulty={editable.setup.difficulty}
              seed={editable.seed}
              mode={state.mode}
              onSetSetting={setSetting}
              onUpdateDifficulty={updateDifficulty}
              onUpdatePolicy={updatePolicy}
              onSetSeed={setSeed}
            />
          {/if}
        </div>
      {/if}
    </section>

    <aside class="panel hidden flex-col gap-2 p-4 lg:flex">
      <h2 class="text-lg">{m.history_heading()}</h2>
    </aside>
  </main>
{/if}
