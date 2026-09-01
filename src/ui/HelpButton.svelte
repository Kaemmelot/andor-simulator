<script lang="ts">
  import { m } from '../i18n';

  /**
   * A `?` button that opens a small explanation panel (spec §13.6) — a real, tappable control,
   * never a hover tooltip ("tooltips do not exist and are used nowhere", spec §13.4). Ticket 14
   * only owes back the handful of help icons its own acceptance list names (the per-round
   * modifier, the two `play` advisories); the ~30-topic Markdown catalogue and its modal chrome
   * are ticket 23's job. This component's contract — a labelled `?` button plus the text it
   * explains — is what that later modal can drop in behind without touching any caller.
   */
  let { label, text }: { label: string; text: string } = $props();

  let open = $state(false);
  const uid = $props.id();
  const panelId = `${uid}-help-panel`;
</script>

<span class="help">
  <button
    type="button"
    class="help-button"
    aria-expanded={open}
    aria-controls={panelId}
    aria-label={label}
    onclick={() => (open = !open)}
  >
    ?
  </button>
  {#if open}
    <div id={panelId} class="help-panel">
      <p>{text}</p>
      <button type="button" class="selector-tab" onclick={() => (open = false)}>
        {m.help_close()}
      </button>
    </div>
  {/if}
</span>

<style>
  .help {
    position: relative;
    display: inline-block;
  }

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

  .help-panel {
    position: absolute;
    z-index: 20;
    top: calc(100% + 0.25rem);
    left: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    width: max-content;
    max-width: 18rem;
    padding: 0.75rem;
    border: 1px solid var(--color-rule);
    border-radius: var(--radius);
    background: var(--color-parchment);
    box-shadow: var(--shadow-panel);
  }

  .help-panel p {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--color-ink);
  }
</style>
