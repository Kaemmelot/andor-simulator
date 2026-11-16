import { mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import NumberField from './NumberField.svelte';

const mounted: object[] = [];
afterEach(() => {
  for (const component of mounted.splice(0)) void unmount(component);
  document.body.innerHTML = '';
});

function setup() {
  const onchange = vi.fn();
  mounted.push(
    mount(NumberField, {
      target: document.body,
      props: {
        value: 1000,
        min: 1,
        max: 1_000_000,
        label: 'Fights',
        presets: [1000, 10000],
        onchange,
      },
    }),
  );
  const toggle = document.body.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')!;
  const listbox = () => document.body.querySelector('[role="listbox"]');
  const options = () => [...document.body.querySelectorAll<HTMLElement>('[role="option"]')];
  return { onchange, toggle, listbox, options };
}

describe('NumberField presets', () => {
  it('opens the preset list from the toggle and picking one commits it and closes the list', async () => {
    const { onchange, toggle, listbox, options } = setup();
    expect(document.body.querySelector('[role="spinbutton"]')).not.toBeNull();
    expect(listbox()).toBeNull();

    toggle.click();
    await tick();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(options().map((o) => o.textContent?.trim())).toEqual(['1000', '10000']);
    expect(options()[0]!.getAttribute('aria-selected')).toBe('true');

    options()[1]!.click();
    await tick();
    expect(onchange).toHaveBeenCalledWith(10000);
    expect(listbox()).toBeNull();
  });

  it('opens on Alt+ArrowDown from the input and Escape closes it without a change', async () => {
    const { onchange, listbox } = setup();
    const input = document.body.querySelector('input')!;
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }),
    );
    await tick();
    expect(listbox()).not.toBeNull();

    (document.activeElement ?? input).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await tick();
    expect(listbox()).toBeNull();
    expect(onchange).not.toHaveBeenCalled();
  });

  it('has no toggle without presets', () => {
    mounted.push(
      mount(NumberField, {
        target: document.body,
        props: { value: 1, min: 0, max: 7, label: 'Hours', onchange: () => {} },
      }),
    );
    expect(document.body.querySelector('button[aria-haspopup]')).toBeNull();
  });
});
