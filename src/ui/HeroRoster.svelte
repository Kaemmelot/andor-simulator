<script lang="ts">
  import { SHADOW_ITEM_MARKER_PROPERTY_NAME, dndzone, setAriaStrings } from 'svelte-dnd-action';
  import type { HeroKind } from '../engine';
  import { heroLabel, m } from '../i18n';

  /**
   * Row 1 (spec §13.1): the four hero chips, both the panel selector and — dragged via
   * `svelte-dnd-action` (spec §13.3) — the hero order itself. `.roster { touch-action: none }` is
   * the cost of mandatory touch support: a drag starting on a chip must not also scroll the page.
   * `setAriaStrings` is re-wired to the Paraglide catalogue whenever `locale` changes, or a
   * German-default app narrates its own reorder in English (spec §13.3).
   */
  let {
    order,
    selected,
    locale,
    onselect,
    onreorder,
  }: {
    order: readonly HeroKind[];
    selected: HeroKind | null;
    locale: string;
    onselect: (kind: HeroKind) => void;
    onreorder: (order: HeroKind[]) => void;
  } = $props();

  // `dndzone` injects a synthetic shadow item mid-drag, marked by this property, whose `id` is not
  // a real `HeroKind` — rendering it through `heroLabel` is what threw (spec §13.3's roster still
  // has to render *something* there, just not a hero's name).
  type Item = { id: HeroKind; [SHADOW_ITEM_MARKER_PROPERTY_NAME]?: boolean };

  // `dndzone` owns this array mid-drag — a writable `$derived` (Svelte 5.25+: reassigning a
  // `$derived` overrides it until its own dependencies next change), not a plain `$state` frozen
  // at mount. `onconsider` fires on every pointer move and expects its `items` back synchronously;
  // routing that round trip through the parent's own state (async relative to the drag) is what
  // made the dragged chip disappear mid-gesture. Only `finalize` (the drop) reports back up via
  // `onreorder`; reassigning here is purely local until `order` itself changes for some other
  // reason (a live-state reload, another tab, …), which recomputes `items` from scratch again.
  let items = $derived(order.map((kind) => ({ id: kind }) as Item));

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

<div class="flex flex-col gap-1">
  <div
    class="roster flex flex-wrap gap-2"
    role="tablist"
    aria-label={m.roster_heading()}
    use:dndzone={{ items, flipDurationMs: 150 }}
    onconsider={handleConsider}
    onfinalize={handleFinalize}
  >
    {#each items as item (item.id)}
      {#if item[SHADOW_ITEM_MARKER_PROPERTY_NAME]}
        <div class="selector-tab" aria-hidden="true" style="visibility: hidden"></div>
      {:else}
        <button
          type="button"
          role="tab"
          class="selector-tab"
          class:selector-tab-pressed={selected === item.id}
          aria-selected={selected === item.id}
          onclick={() => onselect(item.id)}
        >
          {heroLabel(item.id)}
        </button>
      {/if}
    {/each}
  </div>
  <p class="text-xs text-(--color-ink-soft)">{m.roster_bias_note()}</p>
</div>

<style>
  .roster {
    touch-action: none;
  }
</style>
