<script>
  /* 10: touch drag is mandatory, so the roster takes svelte-dnd-action —
     native HTML5 drag has no touch path. */
  import { dndzone } from 'svelte-dnd-action';
  import { app, EMOJI } from '../lib/state.svelte.js';
  import { m } from '../lib/i18n.js';

  let items = $state(app.order.map((k) => ({ id: k })));

  function consider(e) { items = e.detail.items; }
  function finalize(e) {
    items = e.detail.items;
    app.order = items.map((i) => i.id);
  }
</script>

<div
  class="flex flex-wrap gap-2"
  aria-label={m.order()}
  use:dndzone={{ items, flipDurationMs: 150, dropTargetStyle: {} }}
  onconsider={consider}
  onfinalize={finalize}
>
  {#each items as item (item.id)}
    {@const h = app.heroes[item.id]}
    <button
      type="button"
      class="flex items-center gap-2 rounded border px-3 py-2 text-sm
             {app.selected === item.id
               ? 'border-wax bg-panel shadow-panel'
               : 'border-rule bg-panel-2'}
             {h.participating ? '' : 'opacity-45 line-through'}"
      onclick={() => (app.selected = item.id)}
    >
      <span aria-hidden="true">{EMOJI[item.id]}</span>
      <span>{m[item.id]()}</span>
      <span class="nums text-xs text-ink-faint">{h.wp}/{h.str}</span>
    </button>
  {/each}
</div>
