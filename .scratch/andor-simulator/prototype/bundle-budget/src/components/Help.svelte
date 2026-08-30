<script>
  /* 10: ~30 `?` help modals. Tooltips were found invisible to touch users, so
     this is a real button opening a real modal, and the copy is Markdown
     loaded per topic per locale (12). */
  import { app } from '../lib/state.svelte.js';
  import { m } from '../lib/i18n.js';
  let { topic } = $props();
</script>

<button
  type="button"
  class="grid size-5 place-items-center rounded-full border border-rule text-xs
         text-ink-faint hover:border-wax hover:text-wax"
  aria-label={m.explain()}
  onclick={() => (app.helpTopic = topic)}
>?</button>
