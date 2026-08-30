<script>
  import { app } from '../lib/state.svelte.js';
  import { m } from '../lib/i18n.js';
  import { loadTopic } from '../lib/md.js';

  let html = $state('');

  $effect(() => {
    const t = app.helpTopic;
    if (!t) { html = ''; return; }
    let alive = true;
    loadTopic(t, app.locale).then((h) => { if (alive) html = h; });
    return () => { alive = false; };
  });
</script>

{#if app.helpTopic}
  <div class="fixed inset-0 z-50 grid place-items-end sm:place-items-center p-0 sm:p-6">
    <!-- the backdrop is a real button, so dismissing works from the keyboard
         and needs no click handler on a non-interactive element -->
    <button
      type="button"
      class="absolute inset-0 cursor-default bg-ink/40"
      aria-label={m.close()}
      onclick={() => (app.helpTopic = null)}
    ></button>
    <div
      class="panel relative max-h-[85dvh] w-full max-w-2xl overflow-y-auto bg-parchment-2 p-6 shadow-lift"
      role="dialog"
      aria-modal="true"
      tabindex="-1"
    >
      <div class="prose-parchment">
        {@html html}
      </div>
      <button
        type="button"
        class="mt-6 rounded border border-rule bg-panel-2 px-4 py-2 hover:border-rule-strong"
        onclick={() => (app.helpTopic = null)}
      >{m.close()}</button>
    </div>
  </div>
{/if}

<style>
  /* the help copy is the one place with long-form prose, so it gets a small
     hand-written type scale rather than a typography plugin */
  .prose-parchment :global(h1) { font-size: var(--text-xl); margin-bottom: 0.5rem; }
  .prose-parchment :global(h2) { font-size: var(--text-lg); margin: 1.2rem 0 0.4rem; }
  .prose-parchment :global(p) { margin: 0 0 0.8rem; line-height: var(--leading-relaxed); }
  .prose-parchment :global(ul) { margin: 0 0 0.8rem 1.1rem; list-style: disc; }
  .prose-parchment :global(li) { margin-bottom: 0.3rem; }
  .prose-parchment :global(code) { font-family: var(--font-mono); font-size: 0.9em; }
</style>
