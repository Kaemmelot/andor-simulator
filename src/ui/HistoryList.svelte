<script lang="ts">
  import { m, modeLabel } from '../i18n';
  import type { BattleMode, HistorySummary } from '../state';
  import { formatPercent } from './format';
  import { HISTORY_EMOJI } from './emoji';

  /**
   * The history column's contents (spec §13.7): the live battle pinned on top — concatenated here,
   * in the UI, because that is what "pinned as the newest, special entry" means — then every saved
   * entry, newest first, each with its `origin` spelled out (auto entries are the ones that can
   * vanish). The scroll container belongs to the caller; this only fills it.
   *
   * The mode filter is deliberately plain component state: it is gone when the column is closed or
   * reloaded, so a filter whose origin the user can no longer see never hides an entry for good.
   */
  let {
    entries,
    viewingId,
    onSelect,
    onReturnToLive,
    onRename,
    onDelete,
    onRemoveAutosaves,
    onClearAll,
  }: {
    entries: readonly HistorySummary[];
    viewingId: number | null;
    onSelect: (id: number) => void;
    onReturnToLive: () => void;
    onRename: (id: number, name: string) => void;
    onDelete: (id: number) => void;
    onRemoveAutosaves: () => void;
    onClearAll: () => void;
  } = $props();

  const MODES: readonly BattleMode[] = ['odds', 'autopilot', 'play'];

  let filter = $state<'all' | BattleMode>('all');
  let renamingId = $state<number | null>(null);
  let draftName = $state('');

  const shown = $derived(filter === 'all' ? entries : entries.filter((e) => e.mode === filter));

  function startRename(entry: HistorySummary): void {
    renamingId = entry.id;
    draftName = entry.name ?? '';
  }

  function commitRename(): void {
    if (renamingId !== null) onRename(renamingId, draftName);
    renamingId = null;
  }
</script>

<div class="flex flex-col gap-2">
  <button
    type="button"
    class="entry live"
    class:on={viewingId === null}
    aria-pressed={viewingId === null}
    onclick={onReturnToLive}
  >
    <span class="font-semibold">{m.history_live_entry()}</span>
  </button>

  <label class="flex items-center gap-2 text-sm">
    {m.history_filter_label()}
    <select class="native-select" bind:value={filter}>
      <option value="all">{m.history_filter_all()}</option>
      {#each MODES as mode (mode)}
        <option value={mode}>{modeLabel(mode)}</option>
      {/each}
    </select>
  </label>

  {#if shown.length === 0}
    <p class="text-sm text-(--color-ink-soft)">{m.history_empty()}</p>
  {/if}

  <ul class="flex flex-col gap-2">
    {#each shown as entry (entry.id)}
      {const win = $derived(entry.winChance === null ? null : formatPercent(entry.winChance))}
      <li class="flex flex-col gap-1">
        <div class="flex items-stretch gap-1">
          <button
            type="button"
            class="entry min-w-0"
            class:on={viewingId === entry.id}
            aria-pressed={viewingId === entry.id}
            onclick={() => onSelect(entry.id)}
          >
            <span class:italic={entry.name === null}>{entry.name ?? m.history_unnamed()}</span>
            <span class="meta">
              <span class="origin" class:auto={entry.origin === 'auto'}>
                {entry.origin === 'auto' ? m.history_origin_auto() : m.history_origin_manual()}
              </span>
              · {modeLabel(entry.mode)}
              {#if win !== null}· {m.history_win_chance({ percent: win })}{/if}
            </span>
            <span class="meta">{new Date(entry.savedAt).toLocaleString()}</span>
          </button>
          {#if renamingId !== entry.id}
            <div class="flex flex-col gap-1">
              <button
                type="button"
                class="entry-action"
                aria-label={m.history_rename()}
                title={m.history_rename()}
                onclick={() => startRename(entry)}
              >
                <span aria-hidden="true">{HISTORY_EMOJI.rename}</span>
              </button>
              <button
                type="button"
                class="entry-action"
                aria-label={m.history_delete()}
                title={m.history_delete()}
                onclick={() => onDelete(entry.id)}
              >
                <span aria-hidden="true">{HISTORY_EMOJI.delete}</span>
              </button>
            </div>
          {/if}
        </div>
        {#if renamingId === entry.id}
          <form
            class="flex gap-1"
            onsubmit={(event) => {
              event.preventDefault();
              commitRename();
            }}
          >
            <input
              class="text-input min-w-0 flex-1"
              aria-label={m.history_rename_label()}
              bind:value={draftName}
              onkeydown={(event) => event.key === 'Escape' && (renamingId = null)}
            />
            <button type="submit" class="selector-tab">{m.history_rename_save()}</button>
          </form>
        {/if}
      </li>
    {/each}
  </ul>

  <div class="flex flex-wrap gap-2">
    <button type="button" class="selector-tab" onclick={onRemoveAutosaves}>
      {m.history_remove_autosaves()}
    </button>
    <button
      type="button"
      class="selector-tab"
      onclick={() => confirm(m.history_clear_all_confirm()) && onClearAll()}
    >
      {m.history_clear_all()}
    </button>
  </div>
</div>

<style>
  /* Rename and delete, stacked beside the entry: small, so the entry keeps the width. */
  .entry-action {
    display: grid;
    place-items: center;
    flex: 1;
    width: 1.75rem;
    border: 1px solid var(--color-rule);
    border-radius: var(--radius);
    background: var(--color-panel-2);
    font-size: var(--text-xs);
    line-height: 1;
    cursor: pointer;
  }

  .entry {
    appearance: none;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    width: 100%;
    gap: 0.1rem;
    padding: 0.4rem 0.6rem;
    border: 1px solid var(--color-rule);
    border-radius: var(--radius);
    background: var(--color-panel-2);
    color: var(--color-ink);
    text-align: left;
    cursor: pointer;
  }
  .entry.on {
    border-color: var(--color-wax);
    box-shadow: inset 0 0 0 1px var(--color-wax);
  }
  .meta {
    font-size: var(--text-sm);
    color: var(--color-ink-soft);
  }
  /* Auto entries are the ones that can vanish, so that word is the one that is set apart. */
  .origin.auto {
    color: var(--color-wax);
  }
</style>
