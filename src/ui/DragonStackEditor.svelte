<script lang="ts">
  import { SHADOW_ITEM_MARKER_PROPERTY_NAME, dndzone } from 'svelte-dnd-action';
  import { type CardId, DRAGON_CARDS } from '../engine';
  import { m } from '../i18n';
  import {
    CARD_OUTCOMES,
    cardSignature,
    outcomeLabel,
    sectionLines,
    stackRows,
    type StackRow,
  } from './dragon-card';

  /**
   * The dragon stack editor (spec §9.8, §13.5): the cards as reorderable rows — three lines each,
   * win / draw / lose, in our own wording — with a present/removed toggle per card. Lives is not a
   * field of its own; the stack is the thing you set. Confirming **pins** the stack, so every
   * simulated fight starts from it; **Reshuffle** unpins and deals a fresh one.
   */
  let {
    stack,
    pinned,
    cardWillpowerGain,
    onConfirm,
    onReshuffle,
    reshuffleDisabled = false,
  }: {
    stack: readonly CardId[];
    pinned: boolean;
    cardWillpowerGain: number;
    onConfirm: (cards: CardId[]) => void;
    onReshuffle: () => void;
    reshuffleDisabled?: boolean;
  } = $props();

  type Item = StackRow & { [SHADOW_ITEM_MARKER_PROPERTY_NAME]?: boolean };

  // Same writable-`$derived` idiom as `HeroRoster`: `dndzone` owns the array mid-drag, and a change
  // to the stack from elsewhere (a preset, a reshuffle, another tab) recomputes it from scratch.
  let rows = $derived<Item[]>(
    stackRows(
      stack,
      DRAGON_CARDS.map((card) => card.id),
    ),
  );
  const presentCount = $derived(rows.filter((row) => row.present).length);

  function toggle(id: CardId): void {
    rows = rows.map((row) => (row.id === id ? { ...row, present: !row.present } : row));
  }
</script>

<div class="flex flex-col gap-2">
  <p class="text-xs text-(--color-ink-soft)">{m.stack_editor_intro()}</p>
  <ul
    class="flex flex-col gap-2"
    use:dndzone={{ items: rows, flipDurationMs: 150 }}
    onconsider={(e) => (rows = e.detail.items)}
    onfinalize={(e) => (rows = e.detail.items)}
  >
    {#each rows as row, index (row.id)}
      <li
        class="panel flex flex-col gap-1 p-2 text-sm"
        class:opacity-50={!row.present}
        class:invisible={row[SHADOW_ITEM_MARKER_PROPERTY_NAME] === true}
        aria-label={m.stack_editor_row_label({
          position: index + 1,
          count: rows.length,
          summary: cardSignature(row.id, cardWillpowerGain),
        })}
      >
        {#each CARD_OUTCOMES as outcome (outcome)}
          <p>
            <span class="text-(--color-ink-soft)">{outcomeLabel(outcome)}:</span>
            {#each sectionLines(row.id, outcome, cardWillpowerGain) as line, i (i)}
              {#if i > 0}<span class="text-(--color-ink-soft)"> {m.card_effect_or()} </span>{/if}
              <span>{line.emoji} {line.text}</span>
            {/each}
          </p>
        {/each}
        <label class="flex items-center gap-2">
          <input type="checkbox" checked={row.present} onchange={() => toggle(row.id)} />
          {m.stack_editor_present()}
        </label>
      </li>
    {/each}
  </ul>

  <div class="flex flex-wrap items-center gap-2">
    <button
      type="button"
      class="selector-tab"
      disabled={presentCount === 0}
      onclick={() => onConfirm(rows.filter((row) => row.present).map((row) => row.id))}
    >
      {m.stack_editor_confirm()}
    </button>
    <button type="button" class="selector-tab" disabled={reshuffleDisabled} onclick={onReshuffle}>
      {m.stack_editor_reshuffle()}
    </button>
  </div>
  {#if presentCount === 0}
    <p class="text-xs text-(--color-wax)">{m.stack_editor_empty()}</p>
  {/if}
  <p class="text-xs text-(--color-ink-soft)">
    {pinned ? m.stack_editor_pinned() : m.stack_editor_unpinned()}
    {m.stack_editor_confirm_note()}
    {m.stack_editor_reshuffle_note()}
  </p>
</div>
