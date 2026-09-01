<script lang="ts">
  import {
    HERO_BOARDS,
    diceCountForWillpower,
    type HeroKind,
    type HeroState,
    type Issue,
  } from '../engine';
  import { heroLabel, m } from '../i18n';
  import {
    HERB_SLOTS,
    type HerbSlotId,
    assignHerbSlot,
    herbSlotStates,
    setHerbSlotLocked,
  } from './herb-tokens';
  import { fieldIssue, issueText } from './issue-text';
  import HelpButton from './HelpButton.svelte';
  import NumberField from './NumberField.svelte';
  import Track from './Track.svelte';

  /**
   * A single hero's panel (spec §13.4): strength above willpower, hours/overtime/retreat above
   * both, items as emoji + name with a legend line, a notes row carrying what tooltips used to
   * hide, and the three herb tokens assignable from here regardless of who holds them. Reads and
   * writes through `heroes`/`onUpdate` rather than owning a copy — herb reassignment touches two
   * heroes at once, so there is no per-hero-only update path to begin with.
   */
  let {
    kind,
    heroes,
    issues,
    onUpdate,
  }: {
    kind: HeroKind;
    heroes: readonly HeroState[];
    issues: readonly Issue[];
    onUpdate: (updater: (heroes: HeroState[]) => HeroState[]) => void;
  } = $props();

  const hero = $derived(heroes.find((h) => h.kind === kind)!);
  const board = $derived(HERO_BOARDS[kind]);
  const label = $derived(heroLabel(kind));

  function updateHero(fn: (hero: HeroState) => HeroState): void {
    onUpdate((list) => list.map((h) => (h.kind === kind ? fn(h) : h)));
  }

  function issueForField(field: string): Issue | undefined {
    return fieldIssue(issues, { kind: 'hero', hero: kind, field });
  }

  const strengthIssue = $derived(issueForField('strength'));
  const willpowerIssue = $derived(issueForField('currentWillpower'));
  const helmIssue = $derived(issueForField('helm'));

  const willpowerBands = [
    { upTo: 6, color: 'var(--color-band-lo)' },
    { upTo: 13, color: 'var(--color-band-mid)' },
    { upTo: 20, color: 'var(--color-band-hi)' },
  ];

  function willpowerValueText(value: number): string {
    const count = diceCountForWillpower({ die: 'd6', counts: board.dieCounts }, value);
    return `${m.track_value_of_max({ value, max: 20 })} - ${m.track_dice_note({ count })}`;
  }

  const willpowerLegend = $derived(
    [
      m.track_dice_legend_first({ from: 1, to: 6, count: board.dieCounts[0] }),
      m.track_dice_legend_rest({ from: 7, to: 13, count: board.dieCounts[1] }),
      m.track_dice_legend_rest({ from: 14, to: 20, count: board.dieCounts[2] }),
    ].join('  '),
  );

  // Items — emoji + name, never emoji alone (spec §13.4).
  const helmActive = $derived(hero.items.helm && board.helmEffective);

  function toggleDot(current: number, index: number): number {
    // Tapping the k-th dot sets the level to k, unless it is already there, in which case it
    // steps back to k-1 — the usual "rating widget" gesture.
    const target = index + 1;
    return current === target ? target - 1 : target;
  }

  function brewDotLabel(index: number): string {
    return m.item_use_dot_label({ item: m.item_brew(), index: index + 1, max: 2 });
  }
  function shieldDotLabel(index: number): string {
    return m.item_use_dot_label({ item: m.item_shield(), index: index + 1, max: 2 });
  }

  const herbSlots = $derived(herbSlotStates(heroes));
  const heroHerbTokens = $derived(herbSlots.filter((slot) => slot.holder === kind));
  const otherHerbSlots = $derived(herbSlots.filter((slot) => slot.holder !== kind));

  function herbSlotLabel(id: HerbSlotId): string {
    const bonus = HERB_SLOTS.find((s) => s.id === id)!.bonus;
    return bonus === 3 ? m.herb_slot_plus3() : m.herb_slot_plus4();
  }

  function takeHerbSlot(id: HerbSlotId): void {
    onUpdate((list) => assignHerbSlot(list, id, kind));
  }

  function toggleHerbLock(id: HerbSlotId, locked: boolean): void {
    onUpdate((list) => setHerbSlotLocked(list, id, locked));
  }

  // Notes row: what tooltips used to hide (spec §13.4). Not `role="alert"` — these assist, they
  // never interrupt (spec §13.10).
  const notes = $derived(
    [
      hero.items.helm && !board.helmEffective ? m.note_inert_helm({ hero: label }) : null,
      hero.items.runeStones ? m.note_rune_stones() : null,
      ...heroHerbTokens.filter((slot) => slot.locked).map(() => m.note_herb_locked()),
      heroHerbTokens.length >= 2 ? m.herb_two_note() : null,
    ].filter((note): note is NonNullable<typeof note> => note !== null),
  );
</script>

<div class="flex flex-col gap-4">
  <label class="flex items-center gap-2">
    <input
      type="checkbox"
      checked={hero.participating}
      onchange={(e) => updateHero((h) => ({ ...h, participating: e.currentTarget.checked }))}
    />
    {m.hero_panel_participating()}
  </label>

  <div class="flex flex-wrap gap-4">
    <NumberField
      value={hero.hours}
      min={0}
      max={7}
      label={m.numberfield_hours_label()}
      decreaseLabel={m.numberfield_decrease({ field: m.numberfield_hours_label() })}
      increaseLabel={m.numberfield_increase({ field: m.numberfield_hours_label() })}
      onchange={(v) => updateHero((h) => ({ ...h, hours: v }))}
    />
    <NumberField
      value={hero.overtime}
      min={0}
      max={3}
      label={m.hero_panel_overtime_label()}
      decreaseLabel={m.numberfield_decrease({ field: m.hero_panel_overtime_label() })}
      increaseLabel={m.numberfield_increase({ field: m.hero_panel_overtime_label() })}
      onchange={(v) => updateHero((h) => ({ ...h, overtime: v }))}
    />
    <div class="flex flex-col gap-1">
      <NumberField
        value={hero.retreatThreshold}
        min={0}
        max={20}
        label={m.hero_panel_retreat_label()}
        decreaseLabel={m.numberfield_decrease({ field: m.hero_panel_retreat_label() })}
        increaseLabel={m.numberfield_increase({ field: m.hero_panel_retreat_label() })}
        onchange={(v) => updateHero((h) => ({ ...h, retreatThreshold: v }))}
      />
      <p class="text-xs text-(--color-ink-soft)">{m.hero_panel_retreat_zero()}</p>
    </div>
  </div>

  <div class="flex flex-col gap-1">
    <Track
      min={1}
      max={14}
      value={hero.strength}
      label={m.track_strength_label()}
      invalid={strengthIssue !== undefined}
      describedBy={strengthIssue ? `${kind}-strength-issue` : undefined}
      onchange={(v) => updateHero((h) => ({ ...h, strength: v }))}
    />
    {#if hero.strModifier !== 0}
      <p class="nums text-sm">
        <strong>{hero.strModifier > 0 ? '+' : ''}{hero.strModifier}</strong>
      </p>
    {/if}
    <div class="flex items-end gap-2">
      <NumberField
        value={hero.strModifier}
        min={-20}
        max={20}
        label={m.modifier_strength_label()}
        decreaseLabel={m.numberfield_decrease({ field: m.modifier_strength_label() })}
        increaseLabel={m.numberfield_increase({ field: m.modifier_strength_label() })}
        onchange={(v) => updateHero((h) => ({ ...h, strModifier: v }))}
      />
      <HelpButton label={m.modifier_help_label()} text={m.modifier_help_text()} />
    </div>
    {#if strengthIssue}
      <p id="{kind}-strength-issue" class="text-xs text-(--color-wax)">
        {issueText(strengthIssue)}
      </p>
    {/if}
  </div>

  <div class="flex flex-col gap-1">
    <Track
      min={1}
      max={20}
      value={hero.currentWillpower}
      label={m.track_willpower_label()}
      bands={willpowerBands}
      legend={willpowerLegend}
      valueText={willpowerValueText}
      invalid={willpowerIssue !== undefined}
      describedBy={willpowerIssue ? `${kind}-willpower-issue` : undefined}
      onchange={(v) => updateHero((h) => ({ ...h, currentWillpower: v }))}
    />
    {#if hero.wpModifier !== 0}
      <p class="nums text-sm">
        <strong>{hero.wpModifier > 0 ? '+' : ''}{hero.wpModifier}</strong>
      </p>
    {/if}
    <div class="flex items-end gap-2">
      <NumberField
        value={hero.wpModifier}
        min={-20}
        max={20}
        label={m.modifier_willpower_label()}
        decreaseLabel={m.numberfield_decrease({ field: m.modifier_willpower_label() })}
        increaseLabel={m.numberfield_increase({ field: m.modifier_willpower_label() })}
        onchange={(v) => updateHero((h) => ({ ...h, wpModifier: v }))}
      />
      <HelpButton label={m.modifier_help_label()} text={m.modifier_help_text()} />
    </div>
    {#if willpowerIssue}
      <p id="{kind}-willpower-issue" class="text-xs text-(--color-wax)">
        {issueText(willpowerIssue)}
      </p>
    {/if}
  </div>

  <div class="flex flex-col gap-2">
    <h3 class="text-sm text-(--color-ink-soft)">{m.hero_panel_items_heading()}</h3>
    <div class="flex flex-wrap items-center gap-3">
      <button
        type="button"
        class="selector-tab"
        class:selector-tab-pressed={hero.items.helm}
        class:opacity-50={!helmActive}
        aria-pressed={hero.items.helm}
        aria-label={m.item_helm_toggle()}
        onclick={() => updateHero((h) => ({ ...h, items: { ...h.items, helm: !h.items.helm } }))}
      >
        ⛑️ {m.item_helm()}
      </button>

      <button
        type="button"
        class="selector-tab"
        class:selector-tab-pressed={hero.items.runeStones}
        aria-pressed={hero.items.runeStones}
        aria-label={m.item_rune_stones_toggle()}
        onclick={() =>
          updateHero((h) => ({ ...h, items: { ...h.items, runeStones: !h.items.runeStones } }))}
      >
        🔮 {m.item_rune_stones()}
      </button>

      <div class="flex items-center gap-1">
        <span>🧪 {m.item_brew()}</span>
        {#each [0, 1] as i (i)}
          <button
            type="button"
            class="dot"
            class:filled={hero.items.brewPortions > i}
            aria-label={brewDotLabel(i)}
            onclick={() =>
              updateHero((h) => ({
                ...h,
                items: {
                  ...h.items,
                  brewPortions: toggleDot(h.items.brewPortions, i) as 0 | 1 | 2,
                },
              }))}
          >
            {hero.items.brewPortions > i ? '●' : '○'}
          </button>
        {/each}
        <button
          type="button"
          class="lock"
          aria-pressed={hero.locks.brew}
          aria-label={hero.locks.brew
            ? m.item_unlock({ item: m.item_brew() })
            : m.item_lock({ item: m.item_brew() })}
          onclick={() => updateHero((h) => ({ ...h, locks: { ...h.locks, brew: !h.locks.brew } }))}
        >
          {hero.locks.brew ? '🔒' : '🔓'}
        </button>
      </div>

      <div class="flex items-center gap-1">
        <span>🛡️ {m.item_shield()}</span>
        {#each [0, 1] as i (i)}
          <button
            type="button"
            class="dot"
            class:filled={hero.items.shieldUses > i}
            aria-label={shieldDotLabel(i)}
            onclick={() =>
              updateHero((h) => ({
                ...h,
                items: {
                  ...h.items,
                  shieldUses: toggleDot(h.items.shieldUses, i) as 0 | 1 | 2,
                },
              }))}
          >
            {hero.items.shieldUses > i ? '●' : '○'}
          </button>
        {/each}
        <button
          type="button"
          class="lock"
          aria-pressed={hero.locks.shield}
          aria-label={hero.locks.shield
            ? m.item_unlock({ item: m.item_shield() })
            : m.item_lock({ item: m.item_shield() })}
          onclick={() =>
            updateHero((h) => ({ ...h, locks: { ...h.locks, shield: !h.locks.shield } }))}
        >
          {hero.locks.shield ? '🔒' : '🔓'}
        </button>
      </div>

      {#each heroHerbTokens as slot (slot.id)}
        <div class="selector-tab flex items-center gap-1">
          <span>🌿 {herbSlotLabel(slot.id)}</span>
          <button
            type="button"
            class="lock"
            aria-pressed={slot.locked}
            aria-label={slot.locked
              ? m.item_unlock({ item: herbSlotLabel(slot.id) })
              : m.item_lock({ item: herbSlotLabel(slot.id) })}
            onclick={() => toggleHerbLock(slot.id, !slot.locked)}
          >
            {slot.locked ? '🔒' : '🔓'}
          </button>
        </div>
      {/each}

      {#each otherHerbSlots as slot (slot.id)}
        <button type="button" class="selector-tab" onclick={() => takeHerbSlot(slot.id)}>
          🌿 {herbSlotLabel(slot.id)} -
          {slot.holder === null
            ? m.herb_slot_unassigned()
            : m.herb_slot_held_by({ hero: heroLabel(slot.holder) })}
        </button>
      {/each}
    </div>
    <p class="text-xs text-(--color-ink-soft)">{m.hero_panel_legend()}</p>
    {#if helmIssue}
      <p class="text-xs text-(--color-wax)">{issueText(helmIssue)}</p>
    {/if}
  </div>

  {#if notes.length > 0}
    <div role="note" class="flex flex-col gap-1 text-sm text-(--color-ink-soft)">
      {#each notes as note, noteIndex (noteIndex)}
        <p>{note}</p>
      {/each}
    </div>
  {/if}
</div>

<style>
  .dot {
    display: inline-grid;
    place-items: center;
    width: 1.5rem;
    height: 1.5rem;
    border: none;
    background: transparent;
    color: var(--color-wax);
    cursor: pointer;
    font-size: var(--text-lg);
  }

  .dot:not(.filled) {
    color: var(--color-ink-faint);
  }

  .lock {
    display: inline-grid;
    place-items: center;
    width: 1.5rem;
    height: 1.5rem;
    border: none;
    background: transparent;
    cursor: pointer;
  }
</style>
