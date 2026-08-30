<script>
  /* 10: `input type="number"` appears nowhere. One hand-built field that sizes
     to its content, with hold-to-repeat on the steppers. */
  let { value = $bindable(0), min = 0, max = 99, step = 1, label = '', suffix = '' } = $props();

  let timer = null;
  const clamp = (v) => Math.max(min, Math.min(max, v));
  const bump = (d) => { value = clamp(value + d * step); };

  function hold(d) {
    bump(d);
    timer = setTimeout(() => { timer = setInterval(() => bump(d), 70); }, 380);
  }
  function release() { clearTimeout(timer); clearInterval(timer); timer = null; }

  function onInput(e) {
    const n = parseInt(e.currentTarget.value.replace(/\D/g, ''), 10);
    value = Number.isFinite(n) ? clamp(n) : min;
  }
</script>

<div class="inline-flex items-stretch rounded border border-rule bg-panel-2 select-none">
  <button
    type="button"
    class="px-2 text-ink-soft hover:text-ink disabled:opacity-30"
    aria-label="−"
    disabled={value <= min}
    onpointerdown={() => hold(-1)}
    onpointerup={release}
    onpointerleave={release}
  >−</button>
  <label class="flex items-baseline gap-1 px-1">
    <span class="sr-only">{label}</span>
    <input
      class="nums w-[3ch] bg-transparent text-center outline-none"
      style="width: {String(max).length + 1}ch"
      inputmode="numeric"
      value={value}
      oninput={onInput}
      aria-label={label}
    />
    {#if suffix}<span class="text-xs text-ink-faint">{suffix}</span>{/if}
  </label>
  <button
    type="button"
    class="px-2 text-ink-soft hover:text-ink disabled:opacity-30"
    aria-label="+"
    disabled={value >= max}
    onpointerdown={() => hold(1)}
    onpointerup={release}
    onpointerleave={release}
  >+</button>
</div>

<style>
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
