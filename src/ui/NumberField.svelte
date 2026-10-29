<script lang="ts">
  import { type HelpTopic, m } from '../i18n';
  import HelpButton from './HelpButton.svelte';
  import { clampToField, parseFieldText, stepField } from './number-field';

  /**
   * The hand-built replacement for `input type="number"` (spec §13.3, §13.10): `(− value +)`,
   * sizing to its own content so a value like `10000` never clips. Owes back everything the
   * native control gave up — `inputmode="numeric"` for the touch keypad, `role="spinbutton"` with
   * the three `aria-value*` attributes, `↑`/`↓` stepping, `Home`/`End` to the bounds — and keeps
   * the `−`/`+` as real, separately-focusable buttons for switch- and voice-control users who have
   * no arrow keys.
   *
   * Validation lands here too: `invalid` sets `aria-invalid` and `describedBy` points at the
   * issue text (spec §6, §13.10). A rules remark attaches the same way but is the caller's job —
   * `describedBy` doesn't care which kind of note it points to.
   */
  let {
    value,
    min,
    max,
    step = 1,
    label,
    help,
    invalid = false,
    disabled = false,
    describedBy,
    onchange,
  }: {
    value: number;
    min: number;
    max: number;
    step?: number;
    label: string;
    /** A `?` beside the label opening this help topic (spec §13.6). */
    help?: HelpTopic;
    invalid?: boolean;
    /** Read-only rather than absent — a frozen round sheet (spec §10.5) still shows its round
     *  number, it just cannot be retyped. `aria-disabled` on the spinbutton, `disabled` on the
     *  two step buttons: the value stays reachable and announced either way. */
    disabled?: boolean;
    describedBy?: string;
    onchange: (value: number) => void;
  } = $props();

  const uid = $props.id();
  const labelId = `${uid}-numberfield-label`;
  const decreaseLabel = $derived(m.numberfield_decrease({ field: label }));
  const increaseLabel = $derived(m.numberfield_increase({ field: label }));

  // The input is a controlled text field: `localText` is what the user is typing, `value` is the
  // last committed number. `null` means "not editing" — `text` then just reflects `value`, which
  // is what keeps it in sync with external changes without needing an effect. They diverge on
  // purpose while typing (`"-"`, a leading zero, …) and are resynced on blur.
  let localText = $state<string | null>(null);
  const text = $derived(localText ?? String(value));

  function commit(next: number): void {
    if (disabled) return;
    localText = null;
    if (next !== value) onchange(next);
  }

  function onInput(raw: string): void {
    localText = raw;
    const parsed = parseFieldText(raw);
    if (parsed !== null) {
      const clamped = clampToField(parsed, min, max);
      if (clamped !== value) onchange(clamped);
    }
  }

  function onBlur(): void {
    const parsed = parseFieldText(text);
    commit(parsed === null ? value : clampToField(parsed, min, max));
  }

  function step_(delta: number): void {
    commit(stepField(value, delta, step, min, max));
  }

  function onKeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowUp':
        event.preventDefault();
        step_(1);
        break;
      case 'ArrowDown':
        event.preventDefault();
        step_(-1);
        break;
      case 'Home':
        event.preventDefault();
        commit(min);
        break;
      case 'End':
        event.preventDefault();
        commit(max);
        break;
    }
  }
</script>

<div class="number-field">
  <div class="flex items-center gap-1">
    <span id={labelId} class="number-field-label">{label}</span>
    {#if help}<HelpButton topic={help} {label} />{/if}
  </div>
  <div class="number-field-controls">
    <button
      type="button"
      class="step"
      {disabled}
      aria-label={decreaseLabel}
      onclick={() => step_(-1)}
    >
      −
    </button>
    <span class="sizer" data-value={text === '' ? ' ' : text}>
      <!-- `size="1"`, and it is load-bearing: a text input's *intrinsic* width comes from `size`,
           which defaults to 20 characters, and a percentage `width` does not reduce an intrinsic
           contribution. The ghost `::after` below was therefore never what sized the field —
           every one of them was ~20ch wide, a `7` in a 200 px box, which is the opposite of
           §13.3's "sizes to its content". With `size="1"` the ghost wins the grid column, as it
           was always meant to. -->
      <input
        class="value"
        type="text"
        size="1"
        inputmode="numeric"
        role="spinbutton"
        aria-labelledby={labelId}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-invalid={invalid || undefined}
        aria-disabled={disabled || undefined}
        readonly={disabled}
        aria-describedby={describedBy}
        value={text}
        oninput={(event) => onInput(event.currentTarget.value)}
        onblur={onBlur}
        onkeydown={onKeydown}
      />
    </span>
    <button
      type="button"
      class="step"
      {disabled}
      aria-label={increaseLabel}
      onclick={() => step_(1)}
    >
      +
    </button>
  </div>
</div>

<style>
  .number-field {
    display: inline-flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .number-field-label {
    font-size: var(--text-sm);
    color: var(--color-ink-soft);
  }

  .number-field-controls {
    display: inline-flex;
    align-items: stretch;
    gap: 0.25rem;
  }

  .step {
    appearance: none;
    min-width: 2.25rem;
    min-height: 2.25rem;
    border: 1px solid var(--color-rule);
    border-radius: var(--radius);
    background: var(--color-panel-2);
    color: var(--color-ink);
    font-size: var(--text-lg);
    line-height: 1;
    cursor: pointer;
  }

  .step:active {
    background: var(--color-wax);
    border-color: var(--color-wax);
    color: var(--color-parchment);
  }

  /* Sizes to content (spec §13.3): the ghost `::after` and the real input share the same grid
     cell, so the wrapper's intrinsic width follows whatever the input's own value renders as —
     `10 000` cannot clip because there is no fixed `size`/`width` to clip against. */
  .sizer {
    display: inline-grid;
    align-items: stretch;
  }

  .sizer::after {
    content: attr(data-value);
    visibility: hidden;
    white-space: pre;
    grid-area: 1 / 1;
    padding: 0 0.6rem;
    font-variant-numeric: tabular-nums;
  }

  .value {
    grid-area: 1 / 1;
    width: 100%;
    min-width: 2.25rem;
    border: 1px solid var(--color-rule);
    border-radius: var(--radius);
    background: var(--color-panel);
    color: var(--color-ink);
    padding: 0 0.6rem;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  .value[aria-invalid='true'] {
    border-color: var(--color-wax);
  }
</style>
