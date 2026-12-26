<script lang="ts">
  import { m } from '../i18n';

  /** The three willpower bands and the dice each rolls, one row per band, as printed on the
   *  boards. `dieLabel` is the hero's die type or the creature's die colour. `compact` is the hint
   *  under the hero's willpower strip: smaller and muted. */
  let {
    counts,
    dieLabel,
    compact = false,
  }: {
    counts: readonly (number | null)[];
    dieLabel: string;
    compact?: boolean;
  } = $props();

  const rows = [
    { from: 1, to: 6 },
    { from: 7, to: 13 },
    { from: 14, to: 20 },
  ] as const;
</script>

<table class="nums {compact ? 'text-xs text-(--color-ink-soft)' : 'text-sm'}">
  <tbody>
    {#each rows as row, i (i)}
      {const count = $derived(counts[i] ?? null)}
      <tr>
        <td class="pr-2">{row.from}-{row.to}</td>
        <td>
          {count === null ? m.creature_panel_dice_none() : m.dice_count({ count, die: dieLabel })}
        </td>
      </tr>
    {/each}
  </tbody>
</table>
