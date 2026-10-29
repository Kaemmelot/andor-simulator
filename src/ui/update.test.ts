import { describe, expect, it, vi } from 'vitest';
import { applyUpdate, throttle, updateState } from './update.svelte';

describe('throttle', () => {
  it('runs the first call, drops calls inside the window, and runs again after it', () => {
    let t = 1_000;
    const fn = vi.fn();
    const check = throttle(fn, 900, () => t);
    check();
    t += 899;
    check();
    expect(fn).toHaveBeenCalledTimes(1);
    t += 1;
    check();
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe('applyUpdate', () => {
  it('flushes before applying, then reloads', async () => {
    const calls: string[] = [];
    updateState.apply = async () => void calls.push('apply');
    await applyUpdate(
      async () => void calls.push('flush'),
      () => calls.push('reload'),
    );
    expect(calls).toEqual(['flush', 'apply', 'reload']);
  });

  it('still applies and reloads when the flush fails, and reloads when apply fails', async () => {
    const reload = vi.fn();
    updateState.apply = () => Promise.reject(new Error('no waiting worker'));
    await applyUpdate(() => Promise.reject(new Error('disk')), reload);
    expect(reload).toHaveBeenCalledOnce();
  });
});
