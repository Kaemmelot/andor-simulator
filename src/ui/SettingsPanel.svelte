<script lang="ts">
  import {
    AUTO_RUN_DELAY_LADDER,
    FIGHT_COUNT_LADDER,
    TARGET_PRECISION_LADDER,
    TEXT_SIZE_LADDER,
  } from '../config';
  import type { Difficulty, PolicySettings } from '../engine';
  import { m } from '../i18n';
  import type { BattleMode, Settings } from '../state';
  import HelpButton from './HelpButton.svelte';
  import NumberField from './NumberField.svelte';

  /**
   * The Settings card (spec §13.5): difficulty, run sizing (fights per manual run, auto-run
   * precision/delay, time budget), the seed, the auto-policy knobs, the two `play` advisories,
   * locale and appearance. **The seed appears only here** — it was tried in the rail and could not
   * be typed into there. In `play`, every auto-policy knob is inert and hidden (spec §7): a human
   * answers each decision directly, so `itemsPolicy` and its three thresholds mean nothing there.
   */
  let {
    settings,
    policy,
    difficulty,
    seed,
    mode,
    onSetSetting,
    onUpdateDifficulty,
    onUpdatePolicy,
    onSetSeed,
  }: {
    settings: Settings;
    policy: PolicySettings;
    difficulty: Difficulty;
    seed: number;
    mode: BattleMode;
    onSetSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
    onUpdateDifficulty: (value: Difficulty) => void;
    onUpdatePolicy: (updater: (policy: PolicySettings) => PolicySettings) => void;
    onSetSeed: (seed: number) => void;
  } = $props();

  let seedText = $state<string | null>(null);
  const seedDisplay = $derived(seedText ?? seed.toString(36));

  function commitSeedText(): void {
    const parsed = parseInt(seedDisplay, 36);
    seedText = null;
    if (Number.isFinite(parsed) && parsed >= 0) {
      onSetSeed(parsed >>> 0);
    }
  }

  function drawNewSeed(): void {
    onSetSeed(Math.floor(Math.random() * 0x1_0000_0000) >>> 0);
  }

  const delayIsOff = $derived(settings.autoRunDelayMs === null);
  const delayValue = $derived(settings.autoRunDelayMs ?? 0);
</script>

<div class="flex flex-col gap-4">
  <div class="flex flex-col gap-1">
    <label for="settings-difficulty" class="text-sm text-(--color-ink-soft)"
      >{m.settings_difficulty_label()}</label
    >
    <select
      id="settings-difficulty"
      class="native-select"
      value={difficulty}
      onchange={(e) => onUpdateDifficulty(e.currentTarget.value as Difficulty)}
    >
      <option value="easy">{m.difficulty_easy()}</option>
      <option value="normal">{m.difficulty_normal()}</option>
    </select>
  </div>

  <div class="flex flex-col gap-1">
    <span class="text-sm text-(--color-ink-soft)">{m.settings_manual_fight_count_label()}</span>
    <div class="flex flex-wrap items-center gap-2">
      <select
        class="native-select"
        value={String(settings.manualFightCount)}
        onchange={(e) => onSetSetting('manualFightCount', Number(e.currentTarget.value))}
      >
        {#each FIGHT_COUNT_LADDER as rung (rung)}
          <option value={String(rung)}>{rung}</option>
        {/each}
      </select>
      <NumberField
        value={settings.manualFightCount}
        min={1}
        max={1_000_000}
        label={m.settings_manual_fight_count_label()}
        decreaseLabel={m.numberfield_decrease({ field: m.settings_manual_fight_count_label() })}
        increaseLabel={m.numberfield_increase({ field: m.settings_manual_fight_count_label() })}
        onchange={(v) => onSetSetting('manualFightCount', v)}
      />
    </div>
  </div>

  <div class="flex flex-col gap-1">
    <span class="text-sm text-(--color-ink-soft)">{m.settings_precision_label()}</span>
    <div class="flex flex-wrap items-center gap-2">
      <select
        class="native-select"
        value={String(settings.autoRunPrecision)}
        onchange={(e) => onSetSetting('autoRunPrecision', Number(e.currentTarget.value))}
      >
        {#each TARGET_PRECISION_LADDER as rung (rung)}
          <option value={String(rung)}>{(rung * 100).toFixed(1)}</option>
        {/each}
      </select>
      <NumberField
        value={Math.round(settings.autoRunPrecision * 100)}
        min={1}
        max={50}
        label={m.settings_precision_label()}
        decreaseLabel={m.numberfield_decrease({ field: m.settings_precision_label() })}
        increaseLabel={m.numberfield_increase({ field: m.settings_precision_label() })}
        onchange={(v) => onSetSetting('autoRunPrecision', v / 100)}
      />
    </div>
  </div>

  <div class="flex flex-col gap-1">
    <label class="flex items-center gap-2">
      <input
        type="checkbox"
        checked={!delayIsOff}
        onchange={(e) => onSetSetting('autoRunDelayMs', e.currentTarget.checked ? 0 : null)}
      />
      {m.settings_delay_on_label()}
      {#if delayIsOff}({m.settings_delay_off()}){/if}
    </label>
    {#if !delayIsOff}
      <span class="text-sm text-(--color-ink-soft)">{m.settings_delay_label()}</span>
      <div class="flex flex-wrap items-center gap-2">
        <select
          class="native-select"
          value={String(delayValue)}
          onchange={(e) => onSetSetting('autoRunDelayMs', Number(e.currentTarget.value))}
        >
          {#each AUTO_RUN_DELAY_LADDER as rung (rung)}
            <option value={String(rung)}>{rung}</option>
          {/each}
        </select>
        <NumberField
          value={delayValue}
          min={0}
          max={60_000}
          step={50}
          label={m.settings_delay_label()}
          decreaseLabel={m.numberfield_decrease({ field: m.settings_delay_label() })}
          increaseLabel={m.numberfield_increase({ field: m.settings_delay_label() })}
          onchange={(v) => onSetSetting('autoRunDelayMs', v)}
        />
      </div>
    {/if}
  </div>

  <NumberField
    value={Math.round(settings.timeBudgetMs / 1000)}
    min={0}
    max={600}
    label={m.settings_time_budget_label()}
    decreaseLabel={m.numberfield_decrease({ field: m.settings_time_budget_label() })}
    increaseLabel={m.numberfield_increase({ field: m.settings_time_budget_label() })}
    onchange={(v) => onSetSetting('timeBudgetMs', v * 1000)}
  />

  <div class="flex flex-col gap-1">
    <span class="text-sm text-(--color-ink-soft)">{m.settings_seed_label()}</span>
    <div class="flex flex-wrap items-center gap-2">
      <input
        type="text"
        class="text-input nums"
        value={seedDisplay}
        oninput={(e) => (seedText = e.currentTarget.value)}
        onblur={commitSeedText}
      />
      <button type="button" class="selector-tab" onclick={drawNewSeed}>
        {m.settings_seed_new()}
      </button>
    </div>
  </div>

  {#if mode !== 'play'}
    <div class="flex flex-col gap-2">
      <h3 class="text-sm text-(--color-ink-soft)">{m.settings_policy_heading()}</h3>
      <div class="flex flex-col gap-1">
        <label for="settings-items-policy" class="text-sm text-(--color-ink-soft)"
          >{m.settings_items_policy_label()}</label
        >
        <select
          id="settings-items-policy"
          class="native-select"
          value={policy.itemsPolicy}
          onchange={(e) =>
            onUpdatePolicy((p) => ({
              ...p,
              itemsPolicy: e.currentTarget.value as PolicySettings['itemsPolicy'],
            }))}
        >
          <option value="auto">{m.items_policy_auto()}</option>
          <option value="always">{m.items_policy_always()}</option>
          <option value="never">{m.items_policy_never()}</option>
        </select>
      </div>
      <NumberField
        value={policy.shieldThreshold}
        min={0}
        max={20}
        label={m.settings_shield_threshold_label()}
        decreaseLabel={m.numberfield_decrease({ field: m.settings_shield_threshold_label() })}
        increaseLabel={m.numberfield_increase({ field: m.settings_shield_threshold_label() })}
        onchange={(v) => onUpdatePolicy((p) => ({ ...p, shieldThreshold: v }))}
      />
      <NumberField
        value={policy.brewThreshold}
        min={0}
        max={20}
        label={m.settings_brew_threshold_label()}
        decreaseLabel={m.numberfield_decrease({ field: m.settings_brew_threshold_label() })}
        increaseLabel={m.numberfield_increase({ field: m.settings_brew_threshold_label() })}
        onchange={(v) => onUpdatePolicy((p) => ({ ...p, brewThreshold: v }))}
      />
      <NumberField
        value={policy.strengthThreshold}
        min={0}
        max={20}
        label={m.settings_strength_threshold_label()}
        decreaseLabel={m.numberfield_decrease({ field: m.settings_strength_threshold_label() })}
        increaseLabel={m.numberfield_increase({ field: m.settings_strength_threshold_label() })}
        onchange={(v) => onUpdatePolicy((p) => ({ ...p, strengthThreshold: v }))}
      />
    </div>
  {/if}

  <div class="flex flex-col gap-2">
    <h3 class="text-sm text-(--color-ink-soft)">{m.settings_advisory_heading()}</h3>
    <div class="flex items-center gap-2">
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          checked={settings.showWizardFlipHint}
          onchange={(e) => onSetSetting('showWizardFlipHint', e.currentTarget.checked)}
        />
        {m.settings_advisory_wizard_flip_label()}
      </label>
      <HelpButton
        label={m.settings_advisory_wizard_flip_label()}
        text={m.settings_advisory_wizard_flip_help()}
      />
    </div>
    <div class="flex items-center gap-2">
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          checked={settings.showProjectedBattleValue}
          onchange={(e) => onSetSetting('showProjectedBattleValue', e.currentTarget.checked)}
        />
        {m.settings_advisory_projected_value_label()}
      </label>
      <HelpButton
        label={m.settings_advisory_projected_value_label()}
        text={m.settings_advisory_projected_value_help()}
      />
    </div>
  </div>

  <div class="flex flex-col gap-1">
    <label for="settings-locale" class="text-sm text-(--color-ink-soft)"
      >{m.settings_locale_label()}</label
    >
    <select
      id="settings-locale"
      class="native-select"
      value={settings.locale}
      onchange={(e) => onSetSetting('locale', e.currentTarget.value)}
    >
      <option value="de">{m.locale_de()}</option>
      <option value="en">{m.locale_en()}</option>
    </select>
  </div>

  <div class="flex flex-col gap-1">
    <label for="settings-theme" class="text-sm text-(--color-ink-soft)"
      >{m.settings_theme_label()}</label
    >
    <select
      id="settings-theme"
      class="native-select"
      value={settings.theme}
      onchange={(e) => onSetSetting('theme', e.currentTarget.value as Settings['theme'])}
    >
      <option value="light">{m.theme_light()}</option>
      <option value="dark">{m.theme_dark()}</option>
      <option value="system">{m.theme_system()}</option>
    </select>
  </div>

  <div class="flex flex-col gap-1">
    <label for="settings-text-size" class="text-sm text-(--color-ink-soft)"
      >{m.settings_text_size_label()}</label
    >
    <select
      id="settings-text-size"
      class="native-select"
      value={String(settings.textSizePx)}
      onchange={(e) => onSetSetting('textSizePx', Number(e.currentTarget.value))}
    >
      {#each TEXT_SIZE_LADDER as size (size)}
        <option value={String(size)}>{size}</option>
      {/each}
    </select>
  </div>
</div>
