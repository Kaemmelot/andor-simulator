<script lang="ts">
  import { m } from '../i18n';
  import Modal from './Modal.svelte';
  import { updateState } from './update.svelte';

  /**
   * A slowly pulsing lamp beside the history button once a new version is waiting (spec §15.3).
   * Tapping it asks; *Later* and tapping the backdrop (which `Modal` routes to the same `onclose`)
   * are identical and leave the lamp pulsing. `onApply` flushes the live state first.
   */
  let { onApply }: { onApply: () => Promise<void> } = $props();

  let asking = $state(false);
</script>

{#if updateState.ready}
  <button
    type="button"
    class="lamp"
    aria-label={m.update_lamp_label()}
    aria-haspopup="dialog"
    onclick={() => (asking = true)}
  >
    <span aria-hidden="true">💡</span>
    {m.update_lamp_label()}
  </button>
{/if}

{#if asking}
  <Modal label={m.update_lamp_label()} onclose={() => (asking = false)}>
    <p>{m.update_prompt()}</p>
    <div class="flex gap-2">
      <button type="button" class="selector-tab" onclick={onApply}>{m.update_yes()}</button>
      <button type="button" class="selector-tab" onclick={() => (asking = false)}>
        {m.update_later()}
      </button>
    </div>
  </Modal>
{/if}

<style>
  .lamp {
    display: inline-grid;
    place-items: center;
    grid-auto-flow: column;
    gap: 0.4rem;
    padding: 0.25rem 0.75rem;
    border: 1px solid var(--color-gold);
    border-radius: 999px;
    background: var(--color-panel-2);
    cursor: pointer;
    animation: pulse 2.8s ease-in-out infinite;
  }

  @keyframes pulse {
    0%,
    100% {
      opacity: 0.5;
    }
    50% {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .lamp {
      animation: none;
    }
  }
</style>
