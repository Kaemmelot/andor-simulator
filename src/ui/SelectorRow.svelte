<script lang="ts" generics="Id extends string">
  import ChipTile from './ChipTile.svelte';

  /**
   * One of the two selector rows (spec §13.1): a row of same-styled chips, at most one open at a
   * time, `role="tablist"` over `role="tab"` so a screen reader states the group and which member
   * is current. Row 1 (heroes, in `HeroRoster` because it also drags) and row 2 (Creature / Group
   * / Settings) render the same `ChipTile` — "styled identically" is that shared component, not a
   * convention. Nothing about "you never see a hero and the creature at once" lives here; the
   * caller enforces it by sharing one `openPanel` value across both rows.
   */
  let {
    items,
    openId,
    label,
    onselect,
  }: {
    items: readonly { id: Id; label: string; emoji: string; hints?: readonly string[] }[];
    openId: Id | null;
    label: string;
    onselect: (id: Id) => void;
  } = $props();
</script>

<div class="row-wrap">
  <div role="tablist" aria-label={label} class="row" style="--row-count: {items.length}">
    {#each items as item (item.id)}
      <ChipTile
        emoji={item.emoji}
        name={item.label}
        hints={item.hints}
        selected={openId === item.id}
        onselect={() => onselect(item.id)}
      />
    {/each}
  </div>
</div>

<style>
  /* Same container query as the roster's, same reason (spec §13.8's text-size setting is invisible
     to a media query): at 24 px on a 390 px screen three columns broke `EINSTELLUNGEN` across two
     lines with a single orphaned `N`. */
  .row-wrap {
    container-type: inline-size;
  }

  .row {
    display: grid;
    grid-template-columns: repeat(var(--row-count), minmax(0, 1fr));
    gap: 0.4rem;
  }

  @container (max-width: 22em) {
    .row {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
