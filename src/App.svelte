<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { APP_VERSION, DEFAULT_TEXT_SIZE_PX, TEXT_SIZE_LADDER } from './config';
  import type { CreatureState, HeroKind, HeroState, PolicySettings, SetupInputs } from './engine';
  import { reseed } from './engine';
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
  import HistoryList from './ui/HistoryList.svelte';
  import HistoryNotices from './ui/HistoryNotices.svelte';
  import { reorderHeroesByKind } from './ui/hero-order';
  import { applyHarnessParams, markHarnessReadiness, readHarnessParams } from './ui/harness';
  import RoundSheet from './ui/RoundSheet.svelte';
  import RunRail from './ui/RunRail.svelte';
  import SelectorRow from './ui/SelectorRow.svelte';
  import SettingsPanel from './ui/SettingsPanel.svelte';
  import UpdateLamp from './ui/UpdateLamp.svelte';
  import { applyUpdate } from './ui/update.svelte';

  // The render harness's URL parameters (spec §13.9); all unset in the real app.
  const harness = readHarnessParams(window.location.search);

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
  let openPanel = $state<PanelId | null>(PANEL_IDS.find((id) => id === harness.panel) ?? null);

  // The rail's `[ Game values | Next step ]` switch (spec §10.2, §10.5's own ASCII, ticket 15):
  // exclusive views, local to this component rather than persisted — it is "which half of the
  // screen you're looking at right now", not a fact about the battle. Only `play` has a round
  // sheet to switch to in `odds`, so leaving for it drops straight back to `Game values` rather
  // than stranding the switch on a view with nothing to show.
  let showRoundSheet = $state(false);

  // Below 1000 px the history column is a full-screen sheet; this is whether it is up (spec §13.7).
  let historyOpen = $state(false);

  $effect(() => {
    let cancelled = false;
    createAppState({ inMemoryStorage: harness.inMemoryStorage }).then((created) => {
      if (cancelled) created.destroy();
      else appState = created;
    });
    return () => {
      cancelled = true;
      appState?.destroy();
    };
  });

  // Whichever hero list actually produced the on-screen aggregate (spec §8.5) is also the one the
  // config cards edit: `workingState` (spec §14.1).
  const editableState = $derived(appState?.workingState ?? null);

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
    if (mode === 'odds') showRoundSheet = false; // `odds` has no round sheet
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

  /** Unpins the dragon stack and deals a fresh one: `reseed` re-deals an unpinned stack, and needs a
   *  seed that differs from the last or the "new" stack would be the same one again. */
  function reshuffleDragon(): void {
    // Mid-fight the stack records which cards the table has used up; re-dealing would bring them back.
    appState?.editBattleState((s) =>
      s.round > 0
        ? s
        : reseed(
            { ...s, creature: { ...s.creature, dragonCardsPinned: false } },
            Math.floor(Math.random() * 2 ** 32),
          ),
    );
  }

  /** Difficulty and player count both re-fill the creature's preset-derived fields (spec §13.5) —
   *  the same rule `CreaturePanel`'s own preset `<select>` applies, just triggered from elsewhere. */
  function updateSetup(patch: Partial<SetupInputs>): void {
    appState?.editBattleState((s) => {
      const setup = { ...s.setup, ...patch };
      const { presetKind } = s.creature;
      return {
        ...s,
        setup,
        creature:
          presetKind === null
            ? s.creature
            : applyCreaturePreset(
                s.creature,
                presetKind,
                setup.difficulty,
                effectivePlayerCount(s.heroes, setup.playerCountOverride),
              ),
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

  // Reactive, so `system` follows the OS switching theme while the app is open.
  const prefersDark = new MediaQuery('(prefers-color-scheme: dark)');
  const themeDataAttr = $derived.by(() => {
    if (harness.theme === 'leather') return 'leather';
    if (harness.theme === 'parchment') return '';
    const theme = appState?.settings.theme ?? 'system';
    if (theme === 'dark') return 'leather';
    if (theme === 'light') return '';
    return prefersDark.current ? 'leather' : '';
  });

  const textSizePx = $derived(
    (TEXT_SIZE_LADDER as readonly number[]).includes(harness.size)
      ? harness.size
      : (appState?.settings.textSizePx ?? DEFAULT_TEXT_SIZE_PX),
  );

  $effect(() => {
    document.documentElement.dataset.theme = themeDataAttr;
    document.documentElement.style.setProperty('--app-text-size', `${textSizePx}px`);
  });

  let harnessApplied = false;
  $effect(() => {
    const state = appState;
    if (state === null) return;
    markHarnessReadiness(state);
    if (harnessApplied) return;
    harnessApplied = true;
    if (applyHarnessParams(state, harness)) showRoundSheet = true;
  });
</script>

{#if appState === null}
  <p class="p-6">{m.app_loading()}</p>
{:else}
  {@const state = appState}
  {@const editable = editableState}
  {@const hasRoundSheet = state.mode !== 'odds'}
  {@const showingRoundSheet = hasRoundSheet && showRoundSheet}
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
      trace={state.winChanceTrace}
      precisionTarget={state.settings.autoRunPrecision}
      isDragonFight={editable?.creature.health.unit === 'lives'}
      runDisabled={state.hasBlockingError}
      {onModeChange}
      onRun={() => state.runManual()}
      onStop={() => state.cancelRun()}
      onOpenExampleFight={(fightIndex) => state.openExampleFight(fightIndex)}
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

      <div class="flex items-center gap-2 self-start">
        <button type="button" class="selector-tab lg:hidden" onclick={() => (historyOpen = true)}>
          {m.history_open()}
        </button>
        <!-- Spec §15.3. The reload is the user's gesture, and the live state is flushed first
             (§14.8) — an unapplied round sheet is the one thing a bare reload would lose. -->
        <UpdateLamp onApply={() => applyUpdate(() => state.flushForReload())} />
      </div>

      <HistoryNotices
        viewingName={state.viewingEntry === null
          ? null
          : (state.viewingEntry.name ?? new Date(state.viewingEntry.savedAt).toLocaleString())}
        viewingVersion={state.viewingEntry?.appVersion ?? ''}
        readOnly={state.viewingReadOnly}
        warnings={state.viewingWarnings}
        statsVersion={state.aggregate?.appVersion ?? null}
        appVersion={APP_VERSION}
        onReturnToLive={() => state.returnToLive()}
        onRerun={() => state.runManual()}
      />

      {#if hasRoundSheet}
        <!-- The two-way switch (spec §10.2's own ASCII, ticket 15): exclusive views, the pending
             prompt never mirrored into it. -->
        <div class="flex flex-wrap items-center gap-2">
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
          <button
            type="button"
            class="selector-tab ml-auto"
            disabled={state.readOnly || !state.canStartNewBattle}
            onclick={() => state.newBattle()}
          >
            {m.new_battle()}
          </button>
        </div>
      {/if}

      {#if showingRoundSheet}
        <RoundSheet
          autopilot={state.mode === 'autopilot'}
          showWizardFlipHint={state.mode === 'play' && state.settings.showWizardFlipHint}
          showProjectedBattleValue={state.mode === 'play' &&
            state.settings.showProjectedBattleValue}
          onAdvance={() => state.autopilotStep()}
          onAdvanceToEnd={() => state.autopilotToEnd()}
          initialSteps={harness.sheetSteps}
          initialHeadExpanded={harness.sheetHeadOpen}
          battleState={state.battleState}
          snapshots={state.snapshots}
          marginalNotes={state.marginalNotes}
          finishedFightAutosaveId={state.finishedFightAutosaveId}
          onStep={(answer, at) => state.step(answer, at)}
          onEditBattleState={(updater) => state.editBattleState(updater)}
          onStepBack={() => state.stepBack()}
          onNameFight={(name) => state.nameFinishedFight(name)}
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

      {#if !showingRoundSheet && openPanel !== null && editable !== null}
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
              onReshuffle={reshuffleDragon}
              fightStarted={editable.round > 0}
            />
          {:else if openPanel === 'group'}
            <GroupPanel
              allies={editable.allies}
              setup={editable.setup}
              heroes={editable.heroes}
              issues={state.issues}
              onUpdateAllies={updateAllies}
              onUpdateSetup={(value) => updateSetup({ playerCountOverride: value })}
            />
          {:else if openPanel === 'settings'}
            <SettingsPanel
              settings={state.settings}
              policy={editable.policy}
              difficulty={editable.setup.difficulty}
              seed={editable.seed}
              mode={state.mode}
              onSetSetting={setSetting}
              onUpdateDifficulty={(value) => updateSetup({ difficulty: value })}
              onUpdatePolicy={updatePolicy}
              onSetSeed={setSeed}
            />
          {/if}
        </div>
      {/if}
    </section>

    <!-- "History is its own scroll container ... It never rides the page" (spec §13.7): a sticky
         column from 1000 px, a full-screen sheet below it — one element, so one filter state. -->
    <aside
      class="panel fixed inset-0 z-40 flex-col gap-2 overflow-y-auto p-4 lg:sticky lg:inset-auto lg:top-4 lg:z-auto lg:flex lg:max-h-[calc(100dvh-2rem)]"
      class:flex={historyOpen}
      class:hidden={!historyOpen}
    >
      <div class="flex items-center justify-between">
        <h2 class="text-lg">{m.history_heading()}</h2>
        <button type="button" class="selector-tab lg:hidden" onclick={() => (historyOpen = false)}>
          {m.history_close()}
        </button>
      </div>
      <!-- Keyed on the sheet: opening it remounts the list, so the mode filter resets to "all". -->
      {#key historyOpen}
        <HistoryList
          entries={state.historyEntries}
          viewingId={state.viewingEntry?.id ?? null}
          onSelect={(id) => {
            void state.openHistoryEntry(id);
            historyOpen = false;
          }}
          onReturnToLive={() => {
            state.returnToLive();
            historyOpen = false;
          }}
          onRename={(id, name) => void state.renameHistoryEntry(id, name)}
          onDelete={(id) => void state.deleteHistoryEntry(id)}
          onRemoveAutosaves={() => void state.removeAutosaves()}
          onClearAll={() => void state.clearHistory()}
        />
      {/key}
    </aside>
  </main>
{/if}
