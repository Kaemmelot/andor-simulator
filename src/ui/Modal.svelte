<script lang="ts">
  import type { Snippet } from 'svelte';
  import { m } from '../i18n';

  /**
   * The one modal chrome: the help topics and the update prompt both sit in it. Tapping the
   * backdrop and pressing Escape both call `onclose`, so for the update prompt they are exactly
   * *Later* (spec §15.3). Focus moves in on open and back to whatever had it on close.
   */
  let { label, onclose, children }: { label: string; onclose: () => void; children: Snippet } =
    $props();

  let dialog: HTMLDivElement;

  // Lifted to `<body>`: rendered in place, any ancestor's `opacity`, `filter` or `transform` (a
  // dimmed item chip) would fade or trap the dialog with it.
  function toBody(node: HTMLElement): { destroy(): void } {
    document.body.append(node);
    return { destroy: () => node.remove() };
  }

  // Escape anywhere, and Tab wrapped inside the sheet: `aria-modal` alone does not stop focus
  // walking out into the page behind the backdrop.
  function onKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') return onclose();
    if (e.key !== 'Tab') return;
    const focusable = [...dialog.querySelectorAll<HTMLElement>('button, [href], input, select')];
    const first = focusable[0];
    const last = focusable.at(-1);
    if (!first || !last) return;
    const outside = !dialog.contains(document.activeElement) || document.activeElement === dialog;
    if (e.shiftKey && (outside || document.activeElement === first)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (outside || document.activeElement === last)) {
      e.preventDefault();
      first.focus();
    }
  }

  $effect(() => {
    const opener = document.activeElement;
    dialog.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  });
</script>

<svelte:window onkeydown={onKeydown} />

<div class="modal" use:toBody>
  <!-- A real button, so the backdrop is reachable and announced like any other control. -->
  <button type="button" class="backdrop" aria-label={m.help_close()} tabindex="-1" onclick={onclose}
  ></button>
  <div
    bind:this={dialog}
    class="sheet"
    role="dialog"
    aria-modal="true"
    aria-label={label}
    tabindex="-1"
  >
    {@render children()}
  </div>
</div>

<style>
  .modal {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 1rem;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    border: 0;
    background: rgb(0 0 0 / 0.45);
    cursor: default;
  }

  .sheet {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    width: 100%;
    max-width: 36rem;
    max-height: 85dvh;
    overflow-y: auto;
    padding: 1.25rem;
    border: 1px solid var(--color-rule);
    border-radius: var(--radius);
    background: var(--color-parchment);
    color: var(--color-ink);
    box-shadow: var(--shadow-panel);
  }
</style>
