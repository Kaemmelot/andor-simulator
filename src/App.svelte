<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { APP_VERSION, DEFAULT_TEXT_SIZE_PX, TEXT_SIZE_LADDER } from './config';
  import type {
    BattleState,
    CreatureState,
    HeroKind,
    HeroState,
    PolicySettings,
    SetupInputs,
  } from './engine';
  import { reseed, validate } from './engine';
  import { m } from './i18n';
  import {
    type AppState,
    type BattleMode,
    type Settings,
    SIDEBAR_WIDTH_REM,
    createAppState,
  } from './state';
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
  import ResizeHandle from './ui/ResizeHandle.svelte';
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

  // The tab strip (CONTEXT.md: Starting values, Current values): `Spielwerte | Runde 1 … n |
  // Aktuelle Werte`. Local to this component rather than persisted — it is "which part of the
  // battle you're looking at right now", not a fact about the battle. `odds` has no rounds, so
  // it only ever shows the starting values.
  type Tab = 'start' | 'rounds' | 'current';
  let tab = $state<Tab>('rounds');
  /** A past round's tab; `null` for the live round's. */
  let viewRound = $state<number | null>(null);
  let sheetRounds = $state<{ past: number[]; live: number | null }>({ past: [], live: null });
  let tablist = $state<HTMLElement | null>(null);

  // Below 1000 px the history column is a full-screen sheet; this is whether it is up (spec §13.7).
  let historyOpen = $state(false);
  /** A sidebar's width while it is being dragged; the setting is written once, on release. */
  let dragWidth = $state<{ rail?: number; history?: number }>({});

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
  const battleStarted = $derived(appState?.canStartNewBattle ?? false);
  const editingCurrent = $derived(
    appState !== null && appState.mode !== 'odds' && tab === 'current' && battleStarted,
  );
  const editableState = $derived(
    appState === null ? null : editingCurrent ? appState.battleState : appState.configState,
  );
  const editableIssues = $derived(editableState === null ? [] : validate(editableState));

  /** Every config-card edit: a config event on the current values, otherwise an edit to the
   *  starting values — which, once the battle has started, starts a new one. */
  function edit(updater: (state: BattleState) => BattleState): void {
    if (editingCurrent) appState?.editBattleState(updater, { configEvent: true });
    else appState?.editStartingValues(updater);
  }

  // A tab that no longer exists (a new battle, a step back) falls back to the live round.
  $effect(() => {
    if (viewRound !== null && !sheetRounds.past.includes(viewRound)) viewRound = null;
    if (tab === 'current' && !battleStarted) tab = 'start';
  });
  $effect(() => {
    void tab;
    void viewRound;
    tablist
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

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
    if (mode === 'odds') {
      tab = 'start'; // `odds` has no round sheet
      viewRound = null;
    } else if (tab === 'start') tab = 'rounds';
  }

  // -------------------------------------------------------------------------
  // Config-card edits (spec §13.4, §13.5) — every one funnels through `editBattleState`, which is
  // itself `odds`'s round-0 document under `odds` and the live battle everywhere else (spec
  // §14.1), so nothing here has to branch on mode.
  // -------------------------------------------------------------------------

  function updateHeroes(updater: (heroes: HeroState[]) => HeroState[]): void {
    edit((s) => ({ ...s, heroes: updater(s.heroes) }));
  }

  function reorderHeroes(order: HeroKind[]): void {
    edit((s) => ({ ...s, heroes: reorderHeroesByKind(s.heroes, order) }));
  }

  function updateCreature(updater: (creature: CreatureState) => CreatureState): void {
    edit((s) => ({ ...s, creature: updater(s.creature) }));
  }

  function updateAllies(
    updater: (allies: { thorald: boolean; dwarves: boolean }) => {
      thorald: boolean;
      dwarves: boolean;
    },
  ): void {
    edit((s) => ({ ...s, allies: updater(s.allies) }));
  }

  /** Unpins the dragon stack and deals a fresh one: `reseed` re-deals an unpinned stack, and needs a
   *  seed that differs from the last or the "new" stack would be the same one again. */
  function reshuffleDragon(): void {
    // Mid-fight the stack records which cards the table has used up; re-dealing would bring them back.
    edit((s) =>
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
    edit((s) => {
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
    edit((s) => ({ ...s, policy: updater(s.policy) }));
  }

  /** The seed is a round-0 concept (spec §13.5's "the seed appears only in Settings"): unlike
   *  every other config-card field, this always targets the round-0 document via `reseed`, which
   *  also re-deals an unpinned dragon stack — not `editBattleState`, which would silently reseed a
   *  live mid-fight PRNG stream out from under its own decision log. */
  function setSeed(seed: number): void {
    appState?.editStartingValues((s) => reseed(s, seed));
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
    if (applyHarnessParams(state, harness)) tab = 'rounds';
  });
</script>

{#if appState === null}
  <p class="p-6">{m.app_loading()}</p>
{:else}
  {const state = $derived(appState)}
  {const editable = $derived(editableState)}
  {const hasRoundSheet = $derived(state.mode !== 'odds')}
  {const showingRoundSheet = $derived(hasRoundSheet && tab === 'rounds')}
  <!-- The two side columns are sized in `rem`, never in `px`: `html { font-size }` *is* the
       text-size setting (spec §13.8), so a `280px` rail keeps its width while everything inside it
       grows, and at 21/24 px every label in the rail wrapped. In `rem` the three columns scale
       with the type. -->
  {const railRem = $derived(dragWidth.rail ?? state.settings.railWidthRem)}
  {const historyRem = $derived(dragWidth.history ?? state.settings.historyWidthRem)}
  {const historyShown = $derived(state.settings.historyVisible)}
  <!-- Full width: the theme resets Tailwind's `--container-*` scale, so there is no page cap. The
       handles are grid columns of their own in what used to be the 1.5 rem gap. -->
  <main
    class="flex flex-col gap-4 p-4 lg:grid lg:grid-cols-(--main-cols) lg:items-start lg:gap-x-0 lg:gap-y-6"
    style:--main-cols="{railRem}rem 1.5rem minmax(0, 1fr){historyShown
      ? ` 1.5rem ${historyRem}rem`
      : ''}"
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
      endedOutcome={state.mode === 'odds' ? null : state.battleState.outcome}
      historyVisible={historyShown}
      onToggleHistory={() => setSetting('historyVisible', !historyShown)}
    />
    {@render resizeHandle('rail', railRem)}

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
        <!-- Scrolls sideways once the rounds outgrow the width; the active tab is kept in view. -->
        <div
          role="tablist"
          aria-label={m.tabs_label()}
          class="flex gap-2 overflow-x-auto pb-1"
          bind:this={tablist}
        >
          {@render tabButton(
            m.round_sheet_view_game_values(),
            tab === 'start',
            () => (tab = 'start'),
          )}
          {#each sheetRounds.past as round (round)}
            {@render tabButton(
              m.tab_round({ round }),
              tab === 'rounds' && viewRound === round,
              () => {
                tab = 'rounds';
                viewRound = round;
              },
            )}
          {/each}
          {@render tabButton(
            sheetRounds.live === null ? m.tab_result() : m.tab_round({ round: sheetRounds.live }),
            tab === 'rounds' && viewRound === null,
            () => {
              tab = 'rounds';
              viewRound = null;
            },
          )}
          {#if battleStarted}
            {@render tabButton(m.tab_current_values(), tab === 'current', () => (tab = 'current'))}
          {/if}
        </div>
        {#if tab === 'start' && battleStarted}
          <p role="note" class="text-sm text-(--color-ink-soft)">{m.starting_values_note()}</p>
        {/if}
      {/if}

      {#if hasRoundSheet}
        <div hidden={!showingRoundSheet}>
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
            onReopenRound={() => state.reopenLastRound()}
            onRevertEdit={() => state.revertEdit()}
            onNewBattle={() => state.newBattle()}
            onNextBattle={() => state.nextBattle()}
            roundInProgress={state.roundInProgress}
            roundBroken={state.roundBroken}
            canRevertEdit={state.canRevertEdit}
            canStartNewBattle={!state.readOnly && state.canStartNewBattle}
            {viewRound}
            bind:rounds={sheetRounds}
          />
        </div>
      {/if}
      {#if !showingRoundSheet}
        <HeroRoster
          heroes={editable?.heroes ?? []}
          selected={openPanel?.startsWith('hero:') ? (openPanel.slice(5) as HeroKind) : null}
          locale={state.settings.locale}
          onselect={(kind) => selectPanel(`hero:${kind}`)}
          onreorder={reorderHeroes}
          participationLocked={editingCurrent && !state.canChangeParticipation}
          onparticipate={(kind, participating) =>
            updateHeroes((list) =>
              list.map((h) => (h.kind === kind ? { ...h, participating } : h)),
            )}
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
            {const kind = $derived(openPanel.slice(5) as HeroKind)}
            <HeroPanel
              {kind}
              heroes={editable.heroes}
              issues={editableIssues}
              onUpdate={updateHeroes}
            />
          {:else if openPanel === 'creature'}
            <CreaturePanel
              creature={editable.creature}
              setup={editable.setup}
              heroes={editable.heroes}
              issues={editableIssues}
              onUpdate={updateCreature}
              onReshuffle={reshuffleDragon}
              fightStarted={editable.round > 0}
            />
          {:else if openPanel === 'group'}
            <GroupPanel
              allies={editable.allies}
              setup={editable.setup}
              heroes={editable.heroes}
              issues={editableIssues}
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
    {#if historyShown}{@render resizeHandle('history', historyRem)}{/if}
    <aside
      class="panel fixed inset-0 z-40 flex-col gap-2 overflow-y-auto p-4 lg:sticky lg:inset-auto lg:top-4 lg:z-auto lg:max-h-[calc(100dvh-2rem)] {historyShown
        ? 'lg:flex'
        : 'lg:hidden'}"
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

{#snippet resizeHandle(side: 'rail' | 'history', value: number)}
  <ResizeHandle
    {side}
    {value}
    min={SIDEBAR_WIDTH_REM[side].min}
    max={SIDEBAR_WIDTH_REM[side].max}
    label={side === 'rail' ? m.resize_rail() : m.resize_history()}
    oninput={(rem) => (dragWidth = { ...dragWidth, [side]: rem })}
    onchange={(rem) => {
      setSetting(side === 'rail' ? 'railWidthRem' : 'historyWidthRem', rem);
      dragWidth = { ...dragWidth, [side]: undefined };
    }}
  />
{/snippet}

{#snippet tabButton(label: string, selected: boolean, onselect: () => void)}
  <button
    type="button"
    role="tab"
    class="selector-tab shrink-0"
    class:selector-tab-pressed={selected}
    aria-selected={selected}
    onclick={onselect}
  >
    {label}
  </button>
{/snippet}
