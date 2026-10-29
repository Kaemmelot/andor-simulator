<script lang="ts">
  import { DEFAULT_TEXT_SIZE_PX, TEXT_SIZE_LADDER } from './config';
  import type {
    BattleOutcome,
    CreaturePreset,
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
  import {
    applyCreaturePreset,
    creatureDisplayName,
    effectivePlayerCount,
  } from './ui/creature-presets';
  import { PANEL_EMOJI } from './ui/emoji';
  import GroupPanel from './ui/GroupPanel.svelte';
  import HeroPanel from './ui/HeroPanel.svelte';
  import HeroRoster from './ui/HeroRoster.svelte';
  import { reorderHeroesByKind } from './ui/hero-order';
  import RoundSheet from './ui/RoundSheet.svelte';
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
  // `panel=hero:warrior` / `panel=creature` … — the harness's only way to screenshot an *open*
  // panel, since the app starts with all of them closed and the harness cannot click. Read once,
  // as the initial value of `openPanel` below, so it is a starting point and not a lock.
  const requestedPanel = params.get('panel');
  // `run=2000` — likewise the harness's only way to photograph the rail with numbers in it. The
  // whole of §8.6's three tiers (the win chance, the outcome bars, the per-hero table, the
  // histogram) exists only after a run has finished, so without this the app's single most
  // important surface is the one surface never measured. A count, not a flag: the harness wants a
  // few thousand fights that finish immediately, not the 10 000 a user would ask for.
  const requestedRun = Number(params.get('run'));
  // `sheet=2` — the round sheet's own version of `run=` and `panel=`: switch to `play`, show the
  // `Next step` view, and press `Next` that many times. Everything spec §10 describes (a resolved
  // row, the committed foot, the head's hours line, the creature's own value on a round that has
  // closed) exists only after the sheet has been stepped, and the harness cannot click.
  // `creature=troll` — the default Gor dies in round 1, which is the one round the harness steps,
  // so `Apply` (a round that ended without the *fight* ending) is otherwise unphotographable. Any
  // willpower preset by name; the dragon is ticket 21's and the engine refuses it.
  const requestedCreature = params.get('creature');
  // `creatureHealth=60` — no willpower preset survives a well-rolled four-hero round, and a fight
  // that ends has an outcome block (ticket 17) where `Apply` would be, so the one control that
  // means "this round is over, the fight is not" needs a creature that outlasts a round.
  const requestedCreatureHealth = Number(params.get('creatureHealth'));
  // `sheetHead=open` — the head is a one-line summary until tapped (spec §10.6), so its hours line
  // and per-hero modifiers never reach a screenshot without this.
  const sheetHeadOpen = params.get('sheetHead') === 'open';
  const rawSheetSteps = Number(params.get('sheet'));
  const requestedSheetSteps =
    Number.isFinite(rawSheetSteps) && rawSheetSteps > 0 ? rawSheetSteps : 0;
  // `storage=memory` — the harness declining IndexedDB up front instead of booting through the 3 s
  // timeout that a headless Chromium always spends anyway. Deterministic and immediate, which is
  // what a screenshot pipeline needs; the fallback itself still ships and is unit-tested.
  const inMemoryStorage = params.get('storage') === 'memory';

  /**
   * The app's real frame (spec §13.1): two selector rows and exactly one open panel, the rail, and
   * a reserved history column. Ticket 14 fills in the four config cards this shell was built to
   * host; the history column itself is ticket 22's.
   */
  type PanelId = `hero:${HeroKind}` | 'creature' | 'group' | 'settings';

  const PANEL_IDS: readonly PanelId[] = [
    'hero:warrior',
    'hero:archer',
    'hero:dwarf',
    'hero:wizard',
    'creature',
    'group',
    'settings',
  ];

  let appState = $state<AppState | null>(null);
  let openPanel = $state<PanelId | null>(PANEL_IDS.find((id) => id === requestedPanel) ?? null);

  // The rail's `[ Game values | Next step ]` switch (spec §10.2, §10.5's own ASCII, ticket 15):
  // exclusive views, local to this component rather than persisted — it is "which half of the
  // screen you're looking at right now", not a fact about the battle. Only `play` has a round
  // sheet to switch to yet (`autopilot` sharing it is ticket 18's), so leaving the mode drops
  // straight back to `Game values` rather than stranding the switch on a view with nothing to show.
  let showRoundSheet = $state(false);

  $effect(() => {
    let cancelled = false;
    createAppState({ inMemoryStorage }).then((created) => {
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
  const configPanels = $derived<{ id: PanelId; label: string; emoji: string; hints: string[] }[]>([
    {
      id: 'creature',
      label: m.panel_creature(),
      emoji: PANEL_EMOJI.creature,
      hints:
        editableState === null
          ? []
          : [
              creatureDisplayName(editableState.creature),
              `${m.track_strength_label()} ${editableState.creature.strength}`,
            ],
    },
    {
      id: 'group',
      label: m.panel_group(),
      emoji: PANEL_EMOJI.group,
      hints:
        editableState === null
          ? []
          : [
              allySummary(editableState.allies),
              `${m.group_panel_player_count_label()} ${effectivePlayerCount(
                editableState.heroes,
                editableState.setup.playerCountOverride,
              )}`,
            ],
    },
    {
      id: 'settings',
      label: m.panel_settings(),
      emoji: PANEL_EMOJI.settings,
      hints:
        appState === null
          ? []
          : [
              m.chip_hint_fights({ count: appState.settings.manualFightCount }),
              editableState === null
                ? ''
                : editableState.setup.difficulty === 'easy'
                  ? m.difficulty_easy()
                  : m.difficulty_normal(),
            ],
    },
  ]);

  function allySummary(allies: { thorald: boolean; dwarves: boolean }): string {
    const names = [
      allies.thorald ? m.ally_thorald() : null,
      allies.dwarves ? m.ally_dwarves() : null,
    ].filter((name): name is NonNullable<typeof name> => name !== null);
    return names.length === 0 ? m.chip_hint_no_ally() : names.join(', ');
  }

  function selectPanel(id: PanelId): void {
    openPanel = openPanel === id ? null : id;
  }

  function onModeChange(mode: BattleMode): void {
    appState?.setMode(mode);
    if (mode !== 'play') showRoundSheet = false;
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
    appState?.editBattleState((s) => ({ ...s, heroes: updater(s.heroes) }), { configEvent: true });
  }

  function reorderHeroes(order: HeroKind[]): void {
    appState?.editBattleState((s) => ({ ...s, heroes: reorderHeroesByKind(s.heroes, order) }), {
      configEvent: true,
    });
  }

  function updateCreature(updater: (creature: CreatureState) => CreatureState): void {
    appState?.editBattleState((s) => ({ ...s, creature: updater(s.creature) }), {
      configEvent: true,
    });
  }

  function updateAllies(
    updater: (allies: { thorald: boolean; dwarves: boolean }) => {
      thorald: boolean;
      dwarves: boolean;
    },
  ): void {
    appState?.editBattleState((s) => ({ ...s, allies: updater(s.allies) }), {
      configEvent: true,
    });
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

  // The render harness's readiness signal (spec §13.9): `createAppState` is async, so "the page
  // loaded" and "the app rendered" are different moments, and every harness invocation that
  // guessed at the gap between them measured the loading paragraph instead of the app. This is
  // the event they wait on. Set from an effect rather than at module scope so it means *the
  // config surface is on screen*, which is what the harness is there to photograph.
  $effect(() => {
    if (appState !== null) document.documentElement.dataset.appReady = 'true';
  });

  // `run=`'s half of the same contract. The run is asynchronous twice over — a worker computes it
  // and streams partial aggregates back — so "the app is up" says nothing about whether the rail
  // has numbers in it yet. `data-run-complete` is set only once a run has actually finished *and*
  // produced an aggregate, and the harness refuses to score a `run=` combo without it: a rail
  // screenshotted mid-run, or after a run that silently never started, must fail rather than
  // quietly photograph an empty column.
  let runStarted = false;
  $effect(() => {
    const state = appState;
    if (state === null || runStarted || !Number.isFinite(requestedRun) || requestedRun <= 0) return;
    runStarted = true;
    state.setSetting('manualFightCount', requestedRun);
    state.runManual();
  });

  let sheetOpened = false;
  $effect(() => {
    const state = appState;
    if (state === null || sheetOpened || requestedSheetSteps === 0) return;
    sheetOpened = true;
    if (requestedCreature !== null && requestedCreature !== 'dragon') {
      const preset = requestedCreature as CreaturePreset;
      state.editConfig((config) => ({
        ...config,
        creature: applyCreaturePreset(
          config.creature,
          preset,
          config.setup.difficulty,
          effectivePlayerCount(config.heroes, config.setup.playerCountOverride),
        ),
      }));
    }
    if (Number.isFinite(requestedCreatureHealth) && requestedCreatureHealth > 0) {
      state.editConfig((config) => ({
        ...config,
        creature: {
          ...config.creature,
          health: { unit: 'willpower', current: requestedCreatureHealth },
        },
      }));
    }
    state.setMode('play');
    showRoundSheet = true;
  });

  $effect(() => {
    const state = appState;
    if (state === null) return;
    if (state.run.kind === 'done' && state.aggregate !== null) {
      document.documentElement.dataset.runComplete = 'true';
    }
  });
</script>

{#if appState === null}
  <p class="p-6">{m.app_loading()}</p>
{:else}
  {@const state = appState}
  {@const editable = editableState}
  <!-- The two side columns are sized in `rem`, never in `px`: `html { font-size }` *is* the
       text-size setting (spec §13.8), so a `280px` rail keeps its width while everything inside it
       grows, and at 21/24 px every label in the rail wrapped. In `rem` the three columns scale
       with the type, exactly as `max-w-6xl` already does. -->
  <main
    class="mx-auto flex max-w-6xl flex-col gap-4 p-4 lg:grid lg:grid-cols-[18rem_minmax(0,1fr)_20rem] lg:items-start lg:gap-6"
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
      <!-- Spec §14.10: everything works, nothing survives a reload, and the app says so rather
           than letting the user configure a battle it is quietly going to forget. -->
      {#if !state.storageAvailable}
        <p
          role="note"
          class="rounded border border-(--color-wax) bg-(--color-panel-2) p-2 text-sm text-(--color-wax)"
        >
          {m.storage_unavailable()}
        </p>
      {/if}
      {#if state.saveFailed}
        <p
          role="status"
          class="rounded border border-(--color-wax) bg-(--color-panel-2) p-2 text-sm text-(--color-wax)"
        >
          {m.storage_save_failed()}
        </p>
      {/if}
      <!-- Spec §14.8: another tab's write was re-read here; brief, and never focus-stealing. -->
      {#if state.updatedInAnotherTab}
        <p role="status" class="rounded bg-(--color-panel-2) p-2 text-sm">
          {m.storage_updated_in_another_tab()}
        </p>
      {/if}

      {#if state.mode === 'play'}
        <!-- The two-way switch (spec §10.2's own ASCII, ticket 15): exclusive views, the pending
             prompt never mirrored into it. -->
        <div role="tablist" aria-label={m.round_sheet_view_next_step()} class="flex gap-2">
          <button
            type="button"
            role="tab"
            class="selector-tab"
            class:selector-tab-pressed={!showRoundSheet}
            aria-selected={!showRoundSheet}
            onclick={() => (showRoundSheet = false)}
          >
            {m.round_sheet_view_game_values()}
          </button>
          <button
            type="button"
            role="tab"
            class="selector-tab"
            class:selector-tab-pressed={showRoundSheet}
            aria-selected={showRoundSheet}
            onclick={() => (showRoundSheet = true)}
          >
            {m.round_sheet_view_next_step()}
          </button>
        </div>
      {/if}

      {#if state.mode === 'play' && showRoundSheet}
        <RoundSheet
          initialSteps={requestedSheetSteps}
          initialHeadExpanded={sheetHeadOpen}
          battleState={state.battleState}
          snapshots={state.snapshots}
          marginalNotes={state.marginalNotes}
          finishedFightAutosaveId={state.finishedFightAutosaveId}
          onStep={(answer, at) => state.step(answer, at)}
          onEditBattleState={(updater) => state.editBattleState(updater)}
          onStepBack={() => state.stepBack()}
          onNameFight={(name) => void state.nameFinishedFight(name)}
        />
      {:else}
        <HeroRoster
          heroes={editable?.heroes ?? []}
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
      {/if}

      {#if !(state.mode === 'play' && showRoundSheet) && openPanel !== null && editable !== null}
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

    <!-- "History is its own scroll container ... It never rides the page" (spec §13.7). -->
    <aside
      class="panel sticky top-4 hidden max-h-[calc(100dvh-2rem)] flex-col gap-2 overflow-y-auto p-4 lg:flex"
    >
      <h2 class="text-lg">{m.history_heading()}</h2>
    </aside>
  </main>
{/if}
