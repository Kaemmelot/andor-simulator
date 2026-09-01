<script lang="ts">
  /**
   * One tile of either selector row (spec §13.1): emoji over name over up to two hint lines, with
   * the drag-order number in the corner for the hero row. Both rows are "styled identically" per
   * §13.1, which is this component — a hero chip and the Creature chip differ only in what they
   * are handed.
   *
   * The tile is deliberately taller and wider than a text pill: at ≥1000 px the roster is four
   * equal columns and the config row three, so a tile has a *fixed* share of the row and the
   * hints wrap inside it instead of reflowing the row. That fixed share is also what makes the
   * drag placeholder work — see `HeroRoster`.
   */
  let {
    emoji,
    name,
    hints = [],
    selected = false,
    dimmed = false,
    order = null,
    ariaLabel,
    ghost = false,
    onselect,
  }: {
    emoji: string;
    name: string;
    hints?: readonly string[];
    selected?: boolean;
    dimmed?: boolean;
    /** 1-based position, shown in the corner where the order is draggable (spec §13.3). */
    order?: number | null;
    ariaLabel?: string;
    /** The drag placeholder: same box, no interaction, invisible but still occupying its cell. */
    ghost?: boolean;
    onselect?: () => void;
  } = $props();
</script>

{#snippet body()}
  {#if order !== null}<span class="ord" aria-hidden="true">{order}</span>{/if}
  <span class="em" aria-hidden="true">{emoji}</span>
  <span class="name">{name}</span>
  {#each hints as hint, index (index)}
    <span class="hint">{hint}</span>
  {/each}
{/snippet}

{#if ghost}
  <div class="chip ghost" aria-hidden="true">{@render body()}</div>
{:else}
  <button
    type="button"
    role="tab"
    class="chip"
    class:on={selected}
    class:dim={dimmed}
    aria-selected={selected}
    aria-label={ariaLabel}
    onclick={onselect}
  >
    {@render body()}
  </button>
{/if}

<style>
  .chip {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.05rem;
    min-width: 0;
    padding: 0.5rem 0.3rem;
    border: 1px solid var(--color-rule);
    border-radius: var(--radius);
    background: var(--color-panel-2);
    color: var(--color-ink);
    font-family: inherit;
    font-size: var(--text-sm);
    text-align: center;
    cursor: pointer;
  }

  /* The selected border is an inset shadow, not a second border pixel: growing the border to 2px
     shifts the tile's content by 1px on selection, and with four tiles in a fixed grid that reads
     as a jitter across the whole row. */
  .chip.on {
    border-color: var(--color-wax);
    box-shadow: inset 0 0 0 1px var(--color-wax);
    background: var(--color-panel);
  }

  /* A hero who is not fighting (spec §13.4's `participating`) — still selectable, still readable,
     visibly out. */
  .chip.dim {
    opacity: 0.55;
  }

  .chip.ghost {
    visibility: hidden;
  }

  /* ink-soft, not ink-faint: the harness measured the faint token at 4.46:1 on the chip's own
     background, just under the 4.5:1 body-text floor. Same finding, same fix as the track's
     legend — ink-faint is not a body-text colour on parchment. */
  .ord {
    position: absolute;
    top: 0.1rem;
    left: 0.3rem;
    font-size: var(--text-xs);
    color: var(--color-ink-soft);
    font-variant-numeric: tabular-nums;
  }

  .em {
    font-size: var(--text-xl);
    line-height: 1.1;
  }

  /* `break-word` + hyphenation, not `anywhere`: `anywhere` snaps a word at whatever character
     happens to reach the edge, which turned `BOGENSCHÜTZE` into `BOGENSC / HÜTZE`. German
     compounds are long enough that this row will always need *some* breaking; it should look
     like a hyphenated word rather than a truncation. */
  .name {
    font-family: var(--font-display);
    font-weight: var(--font-weight-semibold);
    overflow-wrap: break-word;
    hyphens: auto;
  }

  .hint {
    font-size: var(--text-xs);
    color: var(--color-ink-soft);
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
  }
</style>
