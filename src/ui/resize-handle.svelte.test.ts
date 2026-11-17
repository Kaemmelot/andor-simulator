import { mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ResizeHandle from './ResizeHandle.svelte';

const mounted: object[] = [];
afterEach(() => {
  for (const component of mounted.splice(0)) void unmount(component);
  document.body.innerHTML = '';
});

function handle(side: 'rail' | 'history', value: number) {
  const onchange = vi.fn();
  mounted.push(
    mount(ResizeHandle, {
      target: document.body,
      props: { side, value, min: 18, max: 36, label: 'x', oninput: vi.fn(), onchange },
    }),
  );
  const el = document.body.querySelector<HTMLElement>('[role="separator"]')!;
  const press = (key: string) =>
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  return { el, onchange, press };
}

describe('ResizeHandle', () => {
  it('grows the rail to the right and the history to the left', () => {
    const rail = handle('rail', 20);
    rail.press('ArrowRight');
    expect(rail.onchange).toHaveBeenLastCalledWith(21);
    document.body.innerHTML = '';
    const history = handle('history', 20);
    history.press('ArrowLeft');
    expect(history.onchange).toHaveBeenLastCalledWith(21);
  });

  it('never goes below the minimum or above the maximum', () => {
    const { el, onchange, press } = handle('rail', 18);
    press('ArrowLeft');
    expect(onchange).toHaveBeenLastCalledWith(18);
    press('End');
    expect(onchange).toHaveBeenLastCalledWith(36);
    el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(onchange).toHaveBeenLastCalledWith(18);
  });
});
