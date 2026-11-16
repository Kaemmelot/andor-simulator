// spec §14.6: at most one write in flight, writes arriving during it collapse into one trailing
// write, no debounce timer — exercised here against a controllable fake `write`, no IndexedDB
// involved.

import { describe, expect, it, vi } from 'vitest';
import { createWriteQueue } from './queue';

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('createWriteQueue', () => {
  it('writes a single pushed value immediately', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const queue = createWriteQueue(write);

    queue.push('a');
    await queue.flush();

    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith('a');
  });

  it('collapses writes that arrive while one is in flight into a single trailing write', async () => {
    const first = deferred<void>();
    const write = vi
      .fn()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValue(undefined);
    const queue = createWriteQueue(write);

    queue.push('a'); // starts writing immediately
    queue.push('b'); // arrives mid-flight
    queue.push('c'); // replaces 'b' as the trailing value — never written itself

    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith('a');

    first.resolve();
    await queue.flush();

    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenNthCalledWith(2, 'c');
  });

  it('flush resolves only once the trailing write it triggered has also settled', async () => {
    const first = deferred<void>();
    const second = deferred<void>();
    const write = vi
      .fn()
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);
    const queue = createWriteQueue(write);

    queue.push('a');
    queue.push('b');

    let flushed = false;
    const flushPromise = queue.flush().then(() => {
      flushed = true;
    });

    first.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(flushed).toBe(false); // 'b' is now in flight; flush must still be waiting

    second.resolve();
    await flushPromise;
    expect(flushed).toBe(true);
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('a rejected write never wedges the queue for what follows it', async () => {
    const write = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined);
    const queue = createWriteQueue(write);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    queue.push('a');
    await queue.flush();
    queue.push('b');
    await queue.flush();

    expect(write).toHaveBeenNthCalledWith(1, 'a');
    expect(write).toHaveBeenNthCalledWith(2, 'b');
    expect(logged).toHaveBeenCalledTimes(1); // swallowed, but never silently
    logged.mockRestore();
  });
});
