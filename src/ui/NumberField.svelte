<script lang="ts">
  import { tick } from 'svelte';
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
   *
   * `presets` adds a `▾` inside the field that opens a list of suggested values under it — the
   * input keeps its spinbutton role and its free typing, the `▾` is its own button.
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
    presets,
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
    /** Suggested values, offered in a list the `▾` opens (Alt+↓ from the input too). */
    presets?: readonly number[];
    onchange: (value: number) => void;
  } = $props();

  const uid = $props.id();
  const labelId = `${uid}-numberfield-label`;
  const decreaseLabel = $derived(m.numberfield_decrease({ field: label }));
  const increaseLabel = $derived(m.numberfield_increase({ field: label }));
  const presetsLabel = $derived(m.numberfield_presets({ field: label }));
  const listId = `${uid}-numberfield-presets`;
  // Wide enough for the longest value the bounds allow, so the field never jumps while typing.
  const fieldChars = $derived(Math.max(String(min).length, String(max).length));

  let listOpen = $state(false);
  let input: HTMLInputElement;
  let list = $state<HTMLElement>();

  const optionElements = (): HTMLElement[] => [
    ...(list?.querySelectorAll<HTMLElement>('[role="option"]') ?? []),
  ];

  async function openList(): Promise<void> {
    if (disabled) return;
    listOpen = true;
    await tick();
    const options = optionElements();
    (options.find((o) => o.getAttribute('aria-selected') === 'true') ?? options[0])?.focus();
  }

  function closeList(refocus: boolean): void {
    listOpen = false;
    if (refocus) input.focus();
  }

  function pick(preset: number): void {
    commit(clampToField(preset, min, max));
    closeList(true);
  }

  function onOptionKeydown(event: KeyboardEvent, preset: number): void {
    const options = optionElements();
    const at = options.indexOf(event.currentTarget as HTMLElement);
    const focusAt = (i: number) => options[Math.max(0, Math.min(options.length - 1, i))]?.focus();
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        focusAt(at + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusAt(at - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusAt(0);
        break;
      case 'End':
        event.preventDefault();
        focusAt(options.length - 1);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        pick(preset);
        break;
      case 'Escape':
        event.preventDefault();
        closeList(true);
        break;
      case 'Tab':
        closeList(false);
        break;
    }
  }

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
    if (presets && event.altKey && event.key === 'ArrowDown') {
      event.preventDefault();
      void openList();
      return;
    }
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
    <!-- Closing on focus leaving the whole combo covers clicks elsewhere and Tab alike. -->
    <span
      class="combo"
      class:has-presets={presets !== undefined}
      style:--field-chars={fieldChars}
      onfocusout={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) listOpen = false;
      }}
    >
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
          bind:this={input}
        />
      </span>
      {#if presets}
        <button
          type="button"
          class="preset-toggle"
          {disabled}
          aria-label={presetsLabel}
          aria-haspopup="listbox"
          aria-expanded={listOpen}
          aria-controls={listOpen ? listId : undefined}
          onclick={() => (listOpen ? closeList(true) : void openList())}
        >
          <span aria-hidden="true">▾</span>
        </button>
        {#if listOpen}
          <ul
            id={listId}
            role="listbox"
            aria-labelledby={labelId}
            class="preset-list"
            bind:this={list}
          >
            {#each presets as preset (preset)}
              <li
                role="option"
                tabindex="-1"
                aria-selected={preset === value}
                onclick={() => pick(preset)}
                onkeydown={(event) => onOptionKeydown(event, preset)}
              >
                {preset}
              </li>
            {/each}
          </ul>
        {/if}
      {/if}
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
  .combo {
    position: relative;
    display: inline-flex;
  }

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
    min-width: max(2.25rem, calc(var(--field-chars) * 1ch + 1.2rem));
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

  /* Room for the `▾`, which sits inside the field's own border. */
  .has-presets .value,
  .has-presets .sizer::after {
    padding-right: 1.9rem;
  }

  .has-presets .value {
    min-width: calc(var(--field-chars) * 1ch + 2.5rem);
  }

  .preset-toggle {
    position: absolute;
    inset-block: 1px;
    right: 1px;
    width: 1.75rem;
    border: 0;
    border-left: 1px solid var(--color-rule);
    border-radius: 0 var(--radius) var(--radius) 0;
    background: var(--color-panel-2);
    color: var(--color-ink);
    cursor: pointer;
  }

  .preset-list {
    position: absolute;
    top: calc(100% + 0.25rem);
    left: 0;
    z-index: 20;
    min-width: 100%;
    max-height: 16rem;
    overflow-y: auto;
    margin: 0;
    padding: 0.25rem 0;
    list-style: none;
    border: 1px solid var(--color-rule-strong);
    border-radius: var(--radius);
    background: var(--color-parchment-2);
    color: var(--color-ink);
    box-shadow: var(--shadow-panel);
    font-variant-numeric: tabular-nums;
  }

  .preset-list li {
    padding: 0.3rem 0.75rem;
    cursor: pointer;
  }

  .preset-list li:hover,
  .preset-list li:focus {
    background: var(--color-parchment-3);
    outline: none;
  }

  .preset-list li[aria-selected='true'] {
    font-weight: bold;
  }
</style>
