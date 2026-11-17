<script lang="ts">
  import {
    type CardId,
    DRAGON_CARDS,
    type CreaturePreset,
    type CreatureState,
    type HeroState,
    type Issue,
    type SetupInputs,
    effectiveCreatureWillpower,
    willpowerBand,
  } from '../engine';
  import { m } from '../i18n';
  import {
    applyCreaturePreset,
    creatureDisplayName,
    creaturePresetLabel,
    effectivePlayerCount,
  } from './creature-presets';
  import { fieldIssue, issueText } from './issue-text';
  import { resizeStack } from './dragon-card';
  import DiceTable from './DiceTable.svelte';
  import DragonStackEditor from './DragonStackEditor.svelte';
  import { PANEL_EMOJI } from './emoji';
  import HelpButton from './HelpButton.svelte';
  import NumberField from './NumberField.svelte';
  import Track from './Track.svelte';
  import { WILLPOWER_BANDS } from './track';

  /**
   * The creature card (spec §13.5): presets, name, note, strength, health, the dice table and the
   * temporary modifiers. A `'lives'` creature takes "lives remaining" (which leaves the stack
   * unpinned, dealt as a random N-of-5 per fight) and, behind a collapsed disclosure, the dragon
   * stack editor (spec §4.3, §9.8) — whose confirming pins it.
   */
  let {
    creature,
    setup,
    heroes,
    issues,
    onUpdate,
    onReshuffle,
    fightStarted = false,
  }: {
    creature: CreatureState;
    setup: SetupInputs;
    heroes: readonly HeroState[];
    issues: readonly Issue[];
    onUpdate: (updater: (creature: CreatureState) => CreatureState) => void;
    /** Unpins the dragon stack and deals a fresh one (spec §9.8, §13.5). */
    onReshuffle: () => void;
    /** Once a round has been played the stack is the table's record of used cards: no re-deal. */
    fightStarted?: boolean;
  } = $props();

  const ALL_CARDS: CardId[] = DRAGON_CARDS.map((card) => card.id);

  const PRESETS: readonly CreaturePreset[] = [
    'gor',
    'skral',
    'wardrak',
    'troll',
    'towerSkral',
    'dragon',
  ];

  function issueForField(field: string): Issue | undefined {
    return fieldIssue(issues, { kind: 'creature', field });
  }
  const strengthIssue = $derived(issueForField('strength'));
  const healthIssue = $derived(issueForField('health'));
  const dragonCardsIssue = $derived(issueForField('dragonCards'));

  function onPresetChange(value: string): void {
    if (value === 'custom') {
      onUpdate((c) => ({ ...c, presetKind: null }));
      return;
    }
    const preset = value as CreaturePreset;
    const playerCount = effectivePlayerCount(heroes, setup.playerCountOverride);
    onUpdate((c) => applyCreaturePreset(c, preset, setup.difficulty, playerCount));
  }

  // A creature's dice are told apart by colour at the table — red, or the large black die.
  const dieLabel = $derived(creature.dice.die === 'd6' ? m.die_red() : m.die_black());
  /** What it rolls now, as the engine counts it; `null` where the willpower has no dice row. */
  const diceCount = $derived(
    creature.health.unit === 'lives'
      ? creature.dice.counts[0]
      : (creature.dice.counts[willpowerBand(effectiveCreatureWillpower(creature))] ?? null),
  );

  function setWillpower(v: number): void {
    onUpdate((c) =>
      c.health.unit === 'willpower' ? { ...c, health: { unit: 'willpower', current: v } } : c,
    );
  }
</script>

<div class="flex flex-col gap-4">
  <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
    <h2 class="panel-title">
      <span aria-hidden="true">{PANEL_EMOJI.creature}</span>
      {creatureDisplayName(creature)}
    </h2>
    <span class="dice-chip nums">
      {diceCount === null ? m.dice_chip_none() : m.dice_count({ count: diceCount, die: dieLabel })}
    </span>
  </div>

  <div class="flex flex-col gap-1">
    <label for="creature-preset" class="text-sm text-(--color-ink-soft)"
      >{m.creature_panel_preset_label()}</label
    >
    <select
      id="creature-preset"
      class="native-select"
      value={creature.presetKind ?? 'custom'}
      onchange={(e) => onPresetChange(e.currentTarget.value)}
    >
      <option value="custom">{m.creature_preset_custom()}</option>
      {#each PRESETS as preset (preset)}
        <option value={preset}>{creaturePresetLabel(preset)}</option>
      {/each}
    </select>
  </div>

  <label class="flex flex-col gap-1">
    <span class="text-sm text-(--color-ink-soft)">{m.creature_panel_name_label()}</span>
    <input
      type="text"
      class="text-input"
      placeholder={m.creature_panel_name_placeholder()}
      value={creature.name ?? ''}
      oninput={(e) => {
        const v = e.currentTarget.value;
        onUpdate((c) => ({ ...c, name: v === '' ? null : v }));
      }}
    />
  </label>

  <label class="flex flex-col gap-1">
    <span class="text-sm text-(--color-ink-soft)">{m.creature_panel_note_label()}</span>
    <textarea
      class="text-input"
      value={creature.note}
      oninput={(e) => {
        const v = e.currentTarget.value;
        onUpdate((c) => ({ ...c, note: v }));
      }}></textarea>
  </label>

  <!-- The strip covers the common range, as on the hero panel; the stepper beside it reaches
       the legend creatures' strengths (up to 58) and willpower above 20. -->
  <div class="flex flex-col gap-1">
    <Track
      min={1}
      max={14}
      value={creature.strength}
      label={m.track_strength_label()}
      invalid={strengthIssue !== undefined}
      describedBy={strengthIssue ? 'creature-strength-issue' : undefined}
      onchange={(v) => onUpdate((c) => ({ ...c, strength: v }))}
    />
    <div class="flex flex-wrap gap-4">
      <NumberField
        value={creature.strength}
        min={0}
        max={99}
        label={m.track_strength_label()}
        invalid={strengthIssue !== undefined}
        describedBy={strengthIssue ? 'creature-strength-issue' : undefined}
        onchange={(v) => onUpdate((c) => ({ ...c, strength: v }))}
      />
      <NumberField
        value={creature.strModifier}
        min={-99}
        max={99}
        label={m.modifier_strength_label()}
        onchange={(v) => onUpdate((c) => ({ ...c, strModifier: v }))}
        help="modifiers"
      />
    </div>
    {#if strengthIssue}
      <p id="creature-strength-issue" class="text-xs text-(--color-wax)">
        {issueText(strengthIssue)}
      </p>
    {/if}
  </div>

  <div class="flex flex-col gap-1">
    {#if creature.health.unit === 'willpower'}
      <Track
        min={0}
        minSelectable={1}
        max={20}
        value={creature.health.current}
        label={m.creature_panel_health_label()}
        bands={WILLPOWER_BANDS}
        invalid={healthIssue !== undefined}
        describedBy={healthIssue ? 'creature-health-issue' : undefined}
        onchange={setWillpower}
      />
    {/if}
    <div class="flex flex-wrap gap-4">
      {#if creature.health.unit === 'willpower'}
        <NumberField
          value={creature.health.current}
          min={0}
          max={99}
          label={m.creature_panel_health_label()}
          invalid={healthIssue !== undefined}
          describedBy={healthIssue ? 'creature-health-issue' : undefined}
          onchange={setWillpower}
        />
      {:else}
        <NumberField
          value={creature.dragonCards.length}
          min={1}
          max={ALL_CARDS.length}
          label={m.creature_panel_lives_label()}
          onchange={(v) =>
            onUpdate((c) => ({
              ...c,
              dragonCards: resizeStack(c.dragonCards, ALL_CARDS, v),
              dragonCardsPinned: false,
            }))}
        />
      {/if}
      <NumberField
        value={creature.wpModifier}
        min={-99}
        max={99}
        label={m.modifier_willpower_label()}
        onchange={(v) => onUpdate((c) => ({ ...c, wpModifier: v }))}
        help="modifiers"
      />
    </div>
    {#if creature.health.unit === 'lives'}
      <p class="text-xs text-(--color-ink-soft)">{m.creature_panel_lives_note()}</p>
      <p class="text-xs text-(--color-ink-soft)">{m.creature_panel_dragon_note()}</p>
    {/if}
    {#if healthIssue}
      <p id="creature-health-issue" class="text-xs text-(--color-wax)">
        {issueText(healthIssue)}
      </p>
    {/if}
    {#if dragonCardsIssue}
      <p class="text-xs text-(--color-wax)">{issueText(dragonCardsIssue)}</p>
    {/if}
  </div>

  {#if creature.health.unit === 'lives'}
    <details>
      <summary class="cursor-pointer text-sm">{m.stack_editor_summary()}</summary>
      <div class="mt-2">
        <DragonStackEditor
          stack={creature.dragonCards}
          pinned={creature.dragonCardsPinned}
          cardWillpowerGain={creature.cardWillpowerGain}
          onConfirm={(cards) =>
            onUpdate((c) => ({ ...c, dragonCards: cards, dragonCardsPinned: true }))}
          {onReshuffle}
          reshuffleDisabled={fightStarted}
        />
      </div>
    </details>
  {/if}

  <div class="flex flex-col gap-1">
    <div class="flex items-center gap-2">
      <h3 class="text-sm text-(--color-ink-soft)">{m.creature_panel_dice_heading()}</h3>
      <HelpButton topic="dice" label={m.creature_panel_dice_heading()} />
    </div>
    <DiceTable counts={creature.dice.counts} {dieLabel} />
  </div>
</div>
