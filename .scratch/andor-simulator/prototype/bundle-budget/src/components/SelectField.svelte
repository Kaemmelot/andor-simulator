<script>
  /* Was `bits-ui`. The split build priced that at 23.1 kB gzip — larger than
     the Svelte runtime and larger than all our own code — for this one
     control, so it is gone. A native `<select>` with `appearance: none` takes
     the parchment skin on the trigger and hands the list itself to the
     platform: zero bytes, correct ARIA for free, and on a phone the system
     picker beats any custom listbox. 09 already found every other control has
     to be hand-skinned regardless, so nothing else was leaning on it. */
  let { value = $bindable(''), items = [], label = '' } = $props();
</script>

<div class="relative">
  <select
    class="w-full appearance-none rounded border border-rule bg-panel-2 px-3 py-2 pr-9
           outline-none hover:border-rule-strong"
    aria-label={label}
    bind:value
  >
    {#each items as item (item.value)}
      <option value={item.value}>{item.label}</option>
    {/each}
  </select>
  <span class="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-ink-faint">
    ▾
  </span>
</div>
