<script lang="ts">
  import { heroLabel, m } from '../i18n';
  import { DRAGON_EMOJI, outcomeLabel, sectionLines } from './dragon-card';
  import type { CardResolution } from './round-sheet';

  /**
   * A finished round's card, read back from the round's own point and answer (spec §10.12: the log
   * is the sheets, not a second rendering) — the section the round selected, then what the group did.
   */
  let { card, cardWillpowerGain }: { card: CardResolution; cardWillpowerGain: number } = $props();
</script>

<p class="py-2 text-sm">
  {DRAGON_EMOJI}
  <span class="text-(--color-ink-soft)">{outcomeLabel(card.point.outcome)}:</span>
  {#each sectionLines(card.point.card, card.point.outcome, cardWillpowerGain) as line, i (i)}
    {#if i > 0}<span class="text-(--color-ink-soft)"> {m.card_effect_or()} </span>{/if}
    <span>{line.emoji} {line.text}</span>
  {/each}
  &middot;
  {#if card.answer.kind === 'shield'}
    {m.dragon_card_resolved_shield({ hero: heroLabel(card.answer.hero) })}
  {:else}
    {m.dragon_card_resolved_effect()}
  {/if}
</p>
