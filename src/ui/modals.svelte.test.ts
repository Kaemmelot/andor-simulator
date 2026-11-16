import { mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { m } from '../i18n';
import HelpButton from './HelpButton.svelte';
import UpdateLamp from './UpdateLamp.svelte';
import { updateState } from './update.svelte';

const mounted: object[] = [];
afterEach(() => {
  for (const component of mounted.splice(0)) void unmount(component);
  document.body.innerHTML = '';
  updateState.ready = false;
});

const dialog = () => document.body.querySelector('[role="dialog"]');
const backdrop = () => document.body.querySelector<HTMLButtonElement>('button.backdrop');
const buttonNamed = (name: string) =>
  [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === name);

describe('HelpButton', () => {
  it('opens the topic as a modal titled by its heading, and the backdrop closes it', async () => {
    mounted.push(
      mount(HelpButton, { target: document.body, props: { topic: 'seed', label: 'x' } }),
    );
    expect(dialog()).toBeNull();
    document.body.querySelector('button')!.click();
    await tick();
    expect(dialog()?.getAttribute('aria-label')).toMatch(/\S/);
    expect(dialog()?.querySelector('h2')).not.toBeNull();
    backdrop()!.click();
    await tick();
    expect(dialog()).toBeNull();
  });
});

describe('Modal', () => {
  it('closes on Escape from anywhere and keeps Tab inside the sheet', async () => {
    mounted.push(
      mount(HelpButton, { target: document.body, props: { topic: 'seed', label: 'x' } }),
    );
    document.body.querySelector('button')!.click();
    await tick();
    const close = [...dialog()!.querySelectorAll('button')].at(-1)!;
    close.focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    window.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true); // last control: wraps to the first, not out of the sheet
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await tick();
    expect(dialog()).toBeNull();
  });
});

describe('Modal outside its opener', () => {
  it('renders at the body, out of a dimmed ancestor, and its controls still respond', async () => {
    const dimmed = document.createElement('div');
    dimmed.style.opacity = '0.5';
    document.body.append(dimmed);
    mounted.push(mount(HelpButton, { target: dimmed, props: { topic: 'helm', label: 'x' } }));
    dimmed.querySelector('button')!.click();
    await tick();
    expect(dialog()).not.toBeNull();
    expect(dimmed.contains(dialog())).toBe(false);
    backdrop()!.click();
    await tick();
    expect(dialog()).toBeNull();
  });
});

describe('UpdateLamp', () => {
  it('shows only when an update waits; Later and the backdrop both close it and the lamp stays', async () => {
    const onApply = vi.fn().mockResolvedValue(undefined);
    mounted.push(mount(UpdateLamp, { target: document.body, props: { onApply } }));
    expect(document.body.querySelector('.lamp')).toBeNull();
    updateState.ready = true;
    await tick();
    const lamp = () => document.body.querySelector<HTMLButtonElement>('.lamp');
    lamp()!.click();
    await tick();
    buttonNamed(m.update_later())!.click();
    await tick();
    expect(dialog()).toBeNull();
    expect(lamp()).not.toBeNull();
    lamp()!.click();
    await tick();
    backdrop()!.click();
    await tick();
    expect(dialog()).toBeNull();
    expect(lamp()).not.toBeNull();
    expect(onApply).not.toHaveBeenCalled();
    lamp()!.click();
    await tick();
    buttonNamed(m.update_yes())!.click();
    expect(onApply).toHaveBeenCalledOnce();
  });
});
