<script lang="ts">
  import { type HelpTopic, helpBlocks, m } from '../i18n';
  import Modal from './Modal.svelte';

  /**
   * A `?` button that opens a modal explanation (spec §13.6) — a real, tappable control, never a
   * hover tooltip (spec §13.4). `topic` names the Markdown under `src/i18n/help/`; `label` is the
   * thing being explained, for the accessible name.
   */
  let { topic, label }: { topic: HelpTopic; label: string } = $props();

  let open = $state(false);
  const blocks = $derived(open ? helpBlocks(topic) : []);
  const title = $derived(blocks[0]?.kind === 'heading' ? blocks[0].text : label);
</script>

<button
  type="button"
  class="help-button"
  aria-haspopup="dialog"
  aria-label={m.help_about({ topic: label })}
  onclick={() => (open = true)}
>
  ?
</button>
{#if open}
  <Modal label={title} onclose={() => (open = false)}>
    <div class="help-copy">
      {#each blocks as block, i (i)}
        {#if block.kind === 'heading'}
          {#if i === 0}<h2 class="text-lg">{block.text}</h2>{:else}<h3>{block.text}</h3>{/if}
        {:else if block.kind === 'paragraph'}
          <p>{@render runs(block.runs)}</p>
        {:else}
          <ul>
            {#each block.items as item, j (j)}<li>{@render runs(item)}</li>{/each}
          </ul>
        {/if}
      {/each}
    </div>
    <button type="button" class="selector-tab self-start" onclick={() => (open = false)}>
      {m.help_close()}
    </button>
  </Modal>
{/if}

{#snippet runs(items: { text: string; bold: boolean }[])}
  {#each items as run, i (i)}{#if run.bold}<strong>{run.text}</strong>{:else}{run.text}{/if}{/each}
{/snippet}

<style>
  .help-button {
    display: inline-grid;
    place-items: center;
    width: 1.5rem;
    height: 1.5rem;
    border: 1px solid var(--color-rule);
    border-radius: 999px;
    background: var(--color-panel-2);
    color: var(--color-ink-soft);
    font-size: var(--text-xs);
    line-height: 1;
    cursor: pointer;
  }

  .help-copy {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .help-copy ul {
    margin: 0;
    padding-left: 1.2rem;
    list-style: disc;
  }

  .help-copy h3 {
    margin-top: 0.4rem;
    color: var(--color-ink-soft);
  }
</style>
