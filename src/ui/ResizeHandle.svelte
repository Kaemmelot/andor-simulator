<script lang="ts">
  /**
   * The drag strip between a desktop sidebar and the middle column. It is a grid column of its
   * own, never a child of the sidebar, because the sidebars are `position: sticky` and a wrapper
   * would stop them sticking. `side` says which way is wider: the rail grows to the right and
   * the history to the left. `oninput` fires while dragging and `onchange` once, on release, so a
   * drag writes the setting once and not on every pointer move.
   */
  let {
    side,
    value,
    min,
    max,
    label,
    oninput,
    onchange,
  }: {
    side: 'rail' | 'history';
    value: number;
    min: number;
    max: number;
    label: string;
    oninput: (rem: number) => void;
    onchange: (rem: number) => void;
  } = $props();

  /** The middle column must keep this much when a sidebar is dragged wider (`rem`).
   *  shortcut: checked only while resizing, so a width saved on a wide window can squeeze the middle
   *  on a narrower one; re-cap on window resize if that turns out to bite. */
  const MIDDLE_MIN_REM = 24;

  let drag: { startX: number; startRem: number; limit: number; rem: number } | null = null;

  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
  const clamp = (rem: number, limit = max) =>
    Math.round(Math.min(Math.max(min, limit), Math.max(min, rem)) * 4) / 4;

  /** The widest this sidebar may get now: `max`, or less if the middle column would drop below
   *  its minimum. The middle is the handle's neighbour on the side away from its sidebar. */
  function limitFor(handle: HTMLElement): number {
    const middle = side === 'rail' ? handle.nextElementSibling : handle.previousElementSibling;
    if (!(middle instanceof HTMLElement)) return max;
    const spare = middle.clientWidth / remPx() - MIDDLE_MIN_REM;
    return Math.min(max, value + Math.max(0, spare));
  }

  function onpointerdown(e: PointerEvent): void {
    const handle = e.currentTarget as HTMLElement;
    drag = { startX: e.clientX, startRem: value, limit: limitFor(handle), rem: value };
    handle.setPointerCapture(e.pointerId);
  }

  function onpointermove(e: PointerEvent): void {
    if (drag === null) return;
    const delta = ((e.clientX - drag.startX) / remPx()) * (side === 'rail' ? 1 : -1);
    drag.rem = clamp(drag.startRem + delta, drag.limit);
    oninput(drag.rem);
  }

  function onpointerup(): void {
    if (drag === null) return;
    onchange(drag.rem);
    drag = null;
  }

  function onkeydown(e: KeyboardEvent): void {
    const grow = side === 'rail' ? 'ArrowRight' : 'ArrowLeft';
    const shrink = side === 'rail' ? 'ArrowLeft' : 'ArrowRight';
    const next =
      e.key === grow
        ? value + 1
        : e.key === shrink
          ? value - 1
          : e.key === 'Home'
            ? min
            : e.key === 'End'
              ? max
              : null;
    if (next === null) return;
    e.preventDefault();
    onchange(clamp(next, limitFor(e.currentTarget as HTMLElement)));
  }
</script>

<!-- A focusable separator is the ARIA pattern for a resizer; arrows, Home and End resize it. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="handle"
  role="separator"
  aria-orientation="vertical"
  aria-label={label}
  aria-valuenow={value}
  aria-valuemin={min}
  aria-valuemax={max}
  tabindex="0"
  {onpointerdown}
  {onpointermove}
  {onpointerup}
  onpointercancel={onpointerup}
  ondblclick={() => onchange(min)}
  {onkeydown}
></div>

<style>
  .handle {
    align-self: stretch;
    display: none;
    cursor: col-resize;
    touch-action: none;
  }

  @media (min-width: 62.5rem) {
    .handle {
      display: flex;
      justify-content: center;
    }
  }

  .handle::after {
    content: '';
    width: 2px;
    border-radius: 1px;
    background: transparent;
    transition: background 0.15s;
  }

  .handle:hover::after,
  .handle:focus-visible::after {
    background: var(--color-rule-strong);
  }

  .handle:focus-visible {
    outline: none;
  }
</style>
