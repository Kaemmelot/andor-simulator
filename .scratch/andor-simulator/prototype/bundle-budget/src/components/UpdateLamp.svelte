<script>
  /* 12: registerType 'prompt' surfaced as a slowly pulsing lamp button beside
     history, opening a Yes / Later modal. Background-tap is Later. */
  import { app } from '../lib/state.svelte.js';
  import { m } from '../lib/i18n.js';

  let open = $state(false);
</script>

{#if app.updateReady}
  <button
    type="button"
    class="lamp grid size-10 place-items-center rounded-full border border-gold text-gold"
    aria-label={m.updateAvailable()}
    onclick={() => (open = true)}
  >💡</button>
{/if}

{#if open}
  <div class="fixed inset-0 z-50 grid place-items-center p-6">
    <!-- 12: background-tap is Later -->
    <button
      type="button"
      class="absolute inset-0 cursor-default bg-ink/40"
      aria-label={m.updateLater()}
      onclick={() => (open = false)}
    ></button>
    <div
      class="panel relative max-w-sm bg-parchment-2 p-6 shadow-lift"
      role="dialog"
      aria-modal="true"
      tabindex="-1"
    >
      <p class="mb-4">{m.updateAvailable()}</p>
      <div class="flex gap-2">
        <button type="button" class="rounded border border-rule-strong bg-parchment-3 px-4 py-2">
          {m.updateNow()}
        </button>
        <button type="button" class="rounded border border-rule px-4 py-2" onclick={() => (open = false)}>
          {m.updateLater()}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .lamp { animation: pulse 2.6s var(--ease-out) infinite; }
  @keyframes pulse {
    0%, 100% { opacity: 0.45; }
    50% { opacity: 1; }
  }
  @media (prefers-reduced-motion: reduce) {
    .lamp { animation: none; opacity: 1; }
  }
</style>
