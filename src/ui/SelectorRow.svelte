<script lang="ts" generics="Id extends string">
  /**
   * One of the two selector rows (spec §13.1): a row of same-styled tabs, at most one open at a
   * time, `role="tablist"` over `role="tab"` so a screen reader states the group and which member
   * is current. Row 1 (heroes) and row 2 (Creature/Group/Settings) are the same component with a
   * different `items` list — nothing about "you never see a hero and the creature at once" lives
   * here; the caller enforces it by sharing one `openPanel` value across both rows.
   */
  let {
    items,
    openId,
    label,
    onselect,
  }: {
    items: readonly { id: Id; label: string }[];
    openId: Id | null;
    label: string;
    onselect: (id: Id) => void;
  } = $props();
</script>

<div role="tablist" aria-label={label} class="flex flex-wrap gap-2">
  {#each items as item (item.id)}
    <button
      type="button"
      role="tab"
      class="selector-tab"
      class:selector-tab-pressed={openId === item.id}
      aria-selected={openId === item.id}
      onclick={() => onselect(item.id)}
    >
      {item.label}
    </button>
  {/each}
</div>
