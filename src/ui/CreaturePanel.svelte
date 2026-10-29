<script lang="ts">
  import {
    type CardId,
    DRAGON_CARDS,
    type CreaturePreset,
    type CreatureState,
    type HeroState,
    type Issue,
    type SetupInputs,
  } from '../engine';
  import { m } from '../i18n';
  import {
    applyCreaturePreset,
    creaturePresetLabel,
    effectivePlayerCount,
  } from './creature-presets';
  import { fieldIssue, issueText } from './issue-text';
  import { resizeStack } from './dragon-card';
  import DragonStackEditor from './DragonStackEditor.svelte';
  import HelpButton from './HelpButton.svelte';
  import NumberField from './NumberField.svelte';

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

  const dieLabel = $derived(creature.dice.die === 'd6' ? m.die_d6() : m.die_black());
  const diceRows = [
    { from: 1, to: 6 },
    { from: 7, to: 13 },
    { from: 14, to: 20 },
  ] as const;
</script>

<div class="flex flex-col gap-4">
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

  <div class="flex flex-col gap-1">
    <NumberField
      value={creature.strength}
      min={0}
      max={99}
      label={m.track_strength_label()}
      invalid={strengthIssue !== undefined}
      describedBy={strengthIssue ? 'creature-strength-issue' : undefined}
      onchange={(v) => onUpdate((c) => ({ ...c, strength: v }))}
    />
    {#if strengthIssue}
      <p id="creature-strength-issue" class="text-xs text-(--color-wax)">
        {issueText(strengthIssue)}
      </p>
    {/if}
  </div>

  <div class="flex flex-col gap-1">
    {#if creature.health.unit === 'willpower'}
      <NumberField
        value={creature.health.current}
        min={0}
        max={99}
        label={m.creature_panel_health_label()}
        invalid={healthIssue !== undefined}
        describedBy={healthIssue ? 'creature-health-issue' : undefined}
        onchange={(v) =>
          onUpdate((c) =>
            c.health.unit === 'willpower' ? { ...c, health: { unit: 'willpower', current: v } } : c,
          )}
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
    <h3 class="text-sm text-(--color-ink-soft)">{m.creature_panel_dice_heading()}</h3>
    <table class="nums text-sm">
      <tbody>
        {#each diceRows as row, i (i)}
          <tr>
            <td class="pr-2">{row.from}-{row.to}</td>
            <td>
              {#if creature.dice.counts[i] === null}
                {m.creature_panel_dice_none()}
              {:else}
                {creature.dice.counts[i]} &times; {dieLabel}
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <div class="flex flex-wrap gap-4">
    <div class="flex items-end gap-2">
      <NumberField
        value={creature.strModifier}
        min={-99}
        max={99}
        label={m.modifier_strength_label()}
        onchange={(v) => onUpdate((c) => ({ ...c, strModifier: v }))}
      />
      <HelpButton
        label={m.modifier_help_label({ field: m.modifier_strength_label() })}
        text={m.modifier_help_text()}
      />
    </div>
    <div class="flex items-end gap-2">
      <NumberField
        value={creature.wpModifier}
        min={-99}
        max={99}
        label={m.modifier_willpower_label()}
        onchange={(v) => onUpdate((c) => ({ ...c, wpModifier: v }))}
      />
      <HelpButton
        label={m.modifier_help_label({ field: m.modifier_willpower_label() })}
        text={m.modifier_help_text()}
      />
    </div>
  </div>
</div>
