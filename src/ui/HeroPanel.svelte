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
    releaseHerbSlot,
    setHerbSlotLocked,
  } from './herb-tokens';
  import { fieldIssue, issueText } from './issue-text';
  import { HERO_EMOJI, ITEM_EMOJI, LOCK_EMOJI, usePips } from './emoji';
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

  const diceCount = $derived(
    diceCountForWillpower({ die: 'd6', counts: board.dieCounts }, hero.currentWillpower),
  );

  /** A depletable's next value when its chip is pressed: 0 → 1 → 2 → 0 (spec §4.4's two
   *  two-use items). One control, one gesture, and — unlike two separately clickable dots —
   *  every state including *not carried at all* is reachable by pressing the same thing again. */
  function cycleUses(current: 0 | 1 | 2): 0 | 1 | 2 {
    return ((current + 1) % 3) as 0 | 1 | 2;
  }

  const herbSlots = $derived(herbSlotStates(heroes));

  const heroHerbTokens = $derived(herbSlots.filter((slot) => slot.holder === kind));

  function herbSlotLabel(id: HerbSlotId): string {
    const bonus = HERB_SLOTS.find((s) => s.id === id)!.bonus;
    return bonus === 3 ? m.herb_slot_plus3() : m.herb_slot_plus4();
  }

  function toggleHerbSlot(id: HerbSlotId, held: boolean): void {
    onUpdate((list) => (held ? releaseHerbSlot(list, id) : assignHerbSlot(list, id, kind)));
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
  <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
    <h2 class="panel-title">
      <span aria-hidden="true">{HERO_EMOJI[kind]}</span>
      {label}
    </h2>
    <span class="dice-chip nums">{m.track_dice_note({ count: diceCount })}</span>
    <span class="grow"></span>
    <label class="flex items-center gap-2">
      <input
        type="checkbox"
        checked={hero.participating}
        onchange={(e) => updateHero((h) => ({ ...h, participating: e.currentTarget.checked }))}
      />
      {m.hero_panel_participating()}
    </label>
  </div>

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
    <!-- 0-20, three rows of seven, and the 0 is printed but refused (spec §13.2 as amended): with
         the 0 the rows break 0-6 / 7-13 / 14-20, which is both the printed board and exactly
         where the die-count bands change. Starting the strip at 1 broke the rows 1-7 / 8-14 /
         15-20 and left every band colour cutting across the middle of a row. -->
    <Track
      min={0}
      minSelectable={1}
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
    <!-- One bordered chip per item, dimmed when the hero is not carrying it (spec §13.4's legend
         line covers `●○`, the lock and the dimming). Pressing the chip changes what is *carried*;
         the lock is a separate button inside the chip and changes only the lock, so neither
         gesture can be mistaken for the other. -->
    <div class="items">
      <div class="item" class:off={!hero.items.helm} class:inert={hero.items.helm && !helmActive}>
        <button
          type="button"
          class="item-main"
          aria-pressed={hero.items.helm}
          aria-label={m.item_helm_toggle()}
          onclick={() => updateHero((h) => ({ ...h, items: { ...h.items, helm: !h.items.helm } }))}
        >
          <span class="em" aria-hidden="true">{ITEM_EMOJI.helm}</span>
          {m.item_helm()}
        </button>
      </div>

      <div class="item" class:off={!hero.items.runeStones}>
        <button
          type="button"
          class="item-main"
          aria-pressed={hero.items.runeStones}
          aria-label={m.item_rune_stones_toggle()}
          onclick={() =>
            updateHero((h) => ({ ...h, items: { ...h.items, runeStones: !h.items.runeStones } }))}
        >
          <span class="em" aria-hidden="true">{ITEM_EMOJI.runeStones}</span>
          {m.item_rune_stones()}
        </button>
      </div>

      <div
        class="item"
        class:off={hero.items.brewPortions === 0}
        class:locked={hero.locks.brew && hero.items.brewPortions > 0}
      >
        <button
          type="button"
          class="item-main"
          aria-label={m.item_uses_cycle({
            item: m.item_brew(),
            count: hero.items.brewPortions,
            max: 2,
          })}
          onclick={() =>
            updateHero((h) => ({
              ...h,
              items: { ...h.items, brewPortions: cycleUses(h.items.brewPortions) },
            }))}
        >
          <span class="em" aria-hidden="true">{ITEM_EMOJI.brew}</span>
          {m.item_brew()}
          <span class="pips" aria-hidden="true">{usePips(hero.items.brewPortions, 2)}</span>
        </button>
        {@render lockButton(m.item_brew(), hero.locks.brew, () =>
          updateHero((h) => ({ ...h, locks: { ...h.locks, brew: !h.locks.brew } })),
        )}
      </div>

      <div
        class="item"
        class:off={hero.items.shieldUses === 0}
        class:locked={hero.locks.shield && hero.items.shieldUses > 0}
      >
        <button
          type="button"
          class="item-main"
          aria-label={m.item_uses_cycle({
            item: m.item_shield(),
            count: hero.items.shieldUses,
            max: 2,
          })}
          onclick={() =>
            updateHero((h) => ({
              ...h,
              items: { ...h.items, shieldUses: cycleUses(h.items.shieldUses) },
            }))}
        >
          <span class="em" aria-hidden="true">{ITEM_EMOJI.shield}</span>
          {m.item_shield()}
          <span class="pips" aria-hidden="true">{usePips(hero.items.shieldUses, 2)}</span>
        </button>
        {@render lockButton(m.item_shield(), hero.locks.shield, () =>
          updateHero((h) => ({ ...h, locks: { ...h.locks, shield: !h.locks.shield } })),
        )}
      </div>

      <!-- All three tokens, always, in one row: "the three herb tokens are assigned from any
           hero's panel, each chip naming the hero who holds it otherwise" (spec §13.4). The chips
           this hero holds are simply the ones that are *on*; pressing one puts it back down. -->
      {#each herbSlots as slot (slot.id)}
        {@const held = slot.holder === kind}
        <div class="item" class:off={!held} class:locked={held && slot.locked}>
          <button
            type="button"
            class="item-main"
            aria-pressed={held}
            aria-label={held
              ? m.herb_slot_release({ item: herbSlotLabel(slot.id) })
              : m.herb_slot_take({ hero: label })}
            onclick={() => toggleHerbSlot(slot.id, held)}
          >
            <span class="em" aria-hidden="true">{ITEM_EMOJI.herb}</span>
            {herbSlotLabel(slot.id)}
            {#if !held}
              <span class="holder">
                {slot.holder === null
                  ? m.herb_slot_unassigned()
                  : m.herb_slot_held_by({ hero: heroLabel(slot.holder) })}
              </span>
            {/if}
          </button>
          {#if held}
            {@render lockButton(herbSlotLabel(slot.id), slot.locked, () =>
              toggleHerbLock(slot.id, !slot.locked),
            )}
          {/if}
        </div>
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

{#snippet lockButton(item: string, locked: boolean, toggle: () => void)}
  <button
    type="button"
    class="lock"
    aria-pressed={locked}
    aria-label={locked ? m.item_unlock({ item }) : m.item_lock({ item })}
    onclick={toggle}
  >
    {locked ? LOCK_EMOJI.locked : LOCK_EMOJI.unlocked}
  </button>
{/snippet}

<style>
  .panel-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--text-xl);
    color: var(--color-wax);
  }

  .dice-chip {
    border: 1px solid var(--color-rule);
    border-radius: var(--radius);
    padding: 0.1rem 0.4rem;
    font-size: var(--text-sm);
    color: var(--color-ink-soft);
  }

  .grow {
    flex: 1;
  }

  .items {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: center;
  }

  /* The chip is the border, so "carried" needs no legend of its own; the lock lives inside it as
     a sibling button, which is why pressing the lock cannot also change what is carried. */
  .item {
    display: inline-flex;
    align-items: stretch;
    border: 1px solid var(--color-rule);
    border-radius: var(--radius);
    background: var(--color-panel-2);
  }

  .item.off {
    opacity: 0.5;
  }

  /* An item that is carried but has no effect for this hero (the archer's helm, spec §6) — a
     warning, never a ban, so it is dashed rather than dimmed away. */
  .item.inert {
    border-style: dashed;
  }

  .item.locked {
    border-color: var(--color-wax);
  }

  .item-main {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    border: none;
    border-radius: var(--radius);
    background: transparent;
    color: var(--color-ink);
    font-family: inherit;
    font-size: var(--text-sm);
    padding: 0.25rem 0.5rem;
    cursor: pointer;
  }

  .em {
    font-size: var(--text-lg);
    line-height: 1;
  }

  .pips {
    color: var(--color-wax);
    letter-spacing: -0.05em;
  }

  .holder {
    color: var(--color-ink-soft);
  }

  .lock {
    display: inline-grid;
    place-items: center;
    width: 1.75rem;
    border: none;
    border-left: 1px solid var(--color-rule);
    background: transparent;
    cursor: pointer;
    font-size: var(--text-sm);
  }
</style>
