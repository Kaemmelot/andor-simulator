<script lang="ts">
  import { SHADOW_ITEM_MARKER_PROPERTY_NAME, dndzone, setAriaStrings } from 'svelte-dnd-action';
  import {
    HERO_BOARDS,
    diceCountForWillpower,
    effectiveWillpower,
    type HeroKind,
    type HeroState,
  } from '../engine';
  import { heroLabel, m } from '../i18n';
  import ChipTile from './ChipTile.svelte';
  import { HERO_EMOJI } from './emoji';

  /**
   * Row 1 (spec §13.1): the four hero chips, both the panel selector and — dragged via
   * `svelte-dnd-action` (spec §13.3) — the hero order itself. `.roster { touch-action: none }` is
   * the cost of mandatory touch support: a drag starting on a chip must not also scroll the page.
   * `setAriaStrings` is re-wired to the Paraglide catalogue whenever `locale` changes, or a
   * German-default app narrates its own reorder in English (spec §13.3).
   *
   * Takes the whole `HeroState` list, not just the order: a chip carries the hero's strength,
   * willpower and die count, which is what makes the row a legible summary of the group rather
   * than four names.
   */
  let {
    heroes,
    selected,
    locale,
    onselect,
    onreorder,
    participationLocked = false,
    onparticipate,
  }: {
    heroes: readonly HeroState[];
    selected: HeroKind | null;
    locale: string;
    onselect: (kind: HeroKind) => void;
    onreorder: (order: HeroKind[]) => void;
    /** Mid-round, who takes part is fixed (CONTEXT.md: Current values). */
    participationLocked?: boolean;
    onparticipate: (kind: HeroKind, participating: boolean) => void;
  } = $props();

  /** The checkbox sits inside a drag item: keep its presses from starting a drag (pointer or
   *  keyboard). `svelte-dnd-action` listens on the item itself, so this must be a direct
   *  listener; Svelte's delegated `on…` handlers run at the root, too late to stop it. */
  function keepOutOfDrag(element: HTMLElement): () => void {
    const stop = (event: Event) => event.stopPropagation();
    const events = ['mousedown', 'touchstart', 'keydown'] as const;
    for (const type of events) element.addEventListener(type, stop);
    return () => {
      for (const type of events) element.removeEventListener(type, stop);
    };
  }

  // `dndzone` injects a synthetic shadow item mid-drag, marked by this property. Within one zone
  // it keeps the dragged item's own `id`, but a placeholder arriving from elsewhere carries an id
  // that is not a `HeroKind` at all — which is what threw when it was rendered through
  // `heroLabel`. `chipFor` therefore looks the id up and falls back rather than indexing blind.
  type Item = { id: HeroKind; [SHADOW_ITEM_MARKER_PROPERTY_NAME]?: boolean };

  // `dndzone` owns this array mid-drag — a writable `$derived` (Svelte 5.25+: reassigning a
  // `$derived` overrides it until its own dependencies next change), not a plain `$state` frozen
  // at mount. `onconsider` fires on every pointer move and expects its `items` back synchronously;
  // routing that round trip through the parent's own state (async relative to the drag) is what
  // made the dragged chip disappear mid-gesture. Only `finalize` (the drop) reports back up via
  // `onreorder`; reassigning here is purely local until `heroes` itself changes for some other
  // reason (a live-state reload, another tab, …), which recomputes `items` from scratch again.
  let items = $derived(heroes.map((hero) => ({ id: hero.kind }) as Item));

  interface Chip {
    emoji: string;
    name: string;
    hints: string[];
    dimmed: boolean;
    ariaLabel: string;
  }

  function chipFor(kind: HeroKind): Chip {
    const hero = heroes.find((h) => h.kind === kind) ?? heroes[0]!;
    const board = HERO_BOARDS[hero.kind];
    const dice = diceCountForWillpower(
      { die: 'd6', counts: board.dieCounts },
      effectiveWillpower(hero),
    );
    const name = heroLabel(hero.kind);
    return {
      emoji: HERO_EMOJI[hero.kind],
      name,
      // Two lines, both spelled out in the accessible name below: no abbreviation reaches the
      // user (spec §13.4), so the visible `6/14` is only ever a shorthand for sighted scanning
      // and never the only rendering of the number.
      hints: [`${hero.strength}/${hero.currentWillpower}`, m.track_dice_note({ count: dice })],
      dimmed: !hero.participating,
      ariaLabel: m.roster_chip_label({
        hero: name,
        strength: hero.strength,
        willpower: hero.currentWillpower,
        dice,
      }),
    };
  }

  function handleConsider(event: CustomEvent<{ items: Item[] }>): void {
    items = event.detail.items;
  }

  function handleFinalize(event: CustomEvent<{ items: Item[] }>): void {
    items = event.detail.items;
    onreorder(items.map((item) => item.id));
  }

  $effect(() => {
    // Re-runs whenever `locale` changes (read here so Svelte tracks it) — see the module comment.
    void locale;
    setAriaStrings({
      dragStarted: ({ itemLabel, zoneLabel, position, count }) =>
        m.dnd_drag_started({ itemLabel, zoneLabel, position, count }),
      movedToPosition: ({ itemLabel, zoneLabel, position, count }) =>
        m.dnd_moved({ itemLabel, zoneLabel, position, count }),
      movedToZoneStart: ({ itemLabel, zoneLabel, position, count }) =>
        m.dnd_moved({ itemLabel, zoneLabel, position, count }),
      movedToZoneEnd: ({ itemLabel, zoneLabel, position, count }) =>
        m.dnd_moved({ itemLabel, zoneLabel, position, count }),
      dropped: ({ itemLabel, zoneLabel, position, count }) =>
        m.dnd_dropped({ itemLabel, zoneLabel, position, count }),
      zoneActiveInstruction: m.dnd_zone_instruction(),
      zoneDragDisabledInstruction: m.dnd_zone_disabled_instruction(),
    });
  });
</script>

<div class="roster-wrap flex flex-col gap-1">
  <div
    class="roster"
    role="tablist"
    aria-label={m.roster_heading()}
    use:dndzone={{ items, flipDurationMs: 150 }}
    onconsider={handleConsider}
    onfinalize={handleFinalize}
  >
    {#each items as item, index (item.id)}
      {const chip = $derived(chipFor(item.id))}
      <!-- The placeholder is a full chip, not an empty box: `svelte-dnd-action` morphs the
           floating dragged element to match the shadow placeholder's measured size, so an empty
           `<div>` here collapsed the thing under the finger to its own padding and the hero's
           name spilled out of it. Same content, same grid cell, `visibility: hidden`. -->
      {const ghost = $derived(item[SHADOW_ITEM_MARKER_PROPERTY_NAME] === true)}
      {const hero = $derived(heroes.find((h) => h.kind === item.id))}
      <!-- The checkbox is a sibling of the chip's button, never inside it: a control inside a
           button is invalid and its press would also select the chip. -->
      <div class="cell">
        <ChipTile
          {...chip}
          order={index + 1}
          {ghost}
          selected={selected === item.id}
          onselect={() => onselect(item.id)}
        />
        {#if !ghost && hero !== undefined}
          <input
            type="checkbox"
            class="take-part"
            aria-label={m.roster_participating({ hero: chip.name })}
            title={participationLocked ? m.participation_locked() : m.hero_panel_participating()}
            checked={hero.participating}
            disabled={participationLocked}
            onchange={(e) => onparticipate(item.id, e.currentTarget.checked)}
            {@attach keepOutOfDrag}
          />
        {/if}
      </div>
    {/each}
  </div>
  {#if participationLocked}
    <p class="text-xs text-(--color-ink-soft)">{m.participation_locked()}</p>
  {/if}
  <p class="text-xs text-(--color-ink-soft)">{m.roster_bias_note()}</p>
</div>

<style>
  /* A *container* query, not a media query, because the thing that overflows this row is not the
     viewport — it is the text-size setting (spec §13.8). Media-query `em` resolves against the
     initial 16 px no matter what the root is set to, so a media query cannot see the setting at
     all; inside a container query `em` is the container's own font size, which is exactly the
     knob the user turned. At 24 px on a 390 px screen four columns gave each chip ~85 px and
     broke `KRIEGER` into `KRIE/GER`. */
  .roster-wrap {
    container-type: inline-size;
  }

  .roster {
    /* Equal columns rather than a wrapping flex row: a dragged chip leaves a placeholder behind,
       and only a fixed track keeps the other three from resizing under the finger. */
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.4rem;
    touch-action: none;
  }

  .cell {
    position: relative;
    display: grid;
    min-width: 0;
  }

  .take-part {
    position: absolute;
    top: 0.3rem;
    right: 0.3rem;
  }

  /* Two by two, which keeps the four heroes a single block and keeps hero order readable as
     reading order. Four chips are never split 3 + 1. */
  @container (max-width: 22em) {
    .roster {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
