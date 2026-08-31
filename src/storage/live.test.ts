// The `live` store: single-writer queue through to IndexedDB, and the versioned/ignorable
// BroadcastChannel announcement (spec §14.1, §14.6, §14.8).

import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeLiveRecord } from './__fixtures__/state';
import { openDatabase } from './db';
import { LIVE_BROADCAST_KIND, createLiveBroadcast, createLiveStore } from './live';

class MockBroadcastChannel {
  static instancesByName = new Map<string, Set<MockBroadcastChannel>>();
  onmessage: ((event: { data: unknown }) => void) | null = null;

  constructor(public name: string) {
    const set = MockBroadcastChannel.instancesByName.get(name) ?? new Set();
    set.add(this);
    MockBroadcastChannel.instancesByName.set(name, set);
  }

  postMessage(data: unknown): void {
    for (const other of MockBroadcastChannel.instancesByName.get(this.name) ?? []) {
      if (other !== this) other.onmessage?.({ data });
    }
  }

  close(): void {
    MockBroadcastChannel.instancesByName.get(this.name)?.delete(this);
  }
}

describe('createLiveBroadcast', () => {
  let originalBroadcastChannel: typeof BroadcastChannel | undefined;

  beforeEach(() => {
    originalBroadcastChannel = globalThis.BroadcastChannel;
    MockBroadcastChannel.instancesByName.clear();
    // @ts-expect-error -- installing the test double for the duration of one test
    globalThis.BroadcastChannel = MockBroadcastChannel;
  });

  afterEach(() => {
    globalThis.BroadcastChannel = originalBroadcastChannel as typeof BroadcastChannel;
  });

  it('an announcement reaches another tab on the same channel, not the announcing tab itself', () => {
    const here = createLiveBroadcast('andor-live', 1);
    const there = createLiveBroadcast('andor-live', 1);
    const receivedHere = vi.fn();
    const receivedThere = vi.fn();
    here.subscribe(receivedHere);
    there.subscribe(receivedThere);

    here.announce();

    expect(receivedHere).not.toHaveBeenCalled();
    expect(receivedThere).toHaveBeenCalledOnce();
  });

  it('ignores, never throws on, an unrecognised broadcast version', () => {
    const here = createLiveBroadcast('andor-live', 1);
    const there = createLiveBroadcast('andor-live', 2); // a different BROADCAST_VERSION
    const received = vi.fn();
    here.subscribe(received);

    expect(() => there.announce()).not.toThrow();
    expect(received).not.toHaveBeenCalled();
  });

  it('ignores, never throws on, an unrecognised message kind', () => {
    const here = createLiveBroadcast('andor-live', 1);
    const received = vi.fn();
    here.subscribe(received);

    const raw = [...MockBroadcastChannel.instancesByName.get('andor-live')!][0]!;
    expect(() => raw.postMessage({ v: 1, kind: 'something-unrecognised' })).not.toThrow();
    expect(received).not.toHaveBeenCalled();
    expect(() => raw.postMessage('not even an object')).not.toThrow();
    expect(received).not.toHaveBeenCalled();
  });

  it('is a harmless no-op when BroadcastChannel does not exist', () => {
    // @ts-expect-error -- simulating an environment without BroadcastChannel
    globalThis.BroadcastChannel = undefined;
    const broadcast = createLiveBroadcast('andor-live', 1);
    expect(() => broadcast.announce()).not.toThrow();
    expect(broadcast.subscribe(() => {})).toBeTypeOf('function');
  });
});

describe('createLiveStore', () => {
  let db: IDBDatabase;
  const noopBroadcast = { announce: vi.fn(), subscribe: () => () => {}, close: vi.fn() };

  beforeEach(async () => {
    db = await openDatabase(new IDBFactory());
  });

  afterEach(() => {
    db.close();
  });

  it('read() returns undefined before anything has ever been written', async () => {
    const store = createLiveStore(db, noopBroadcast);
    expect(await store.read()).toBeUndefined();
    store.destroy();
  });

  it('write() enqueues, and the value is durable once flush() resolves', async () => {
    const store = createLiveStore(db, noopBroadcast);
    const record = makeLiveRecord({ mode: 'autopilot' });

    store.write(record);
    await store.flush();

    const loaded = await store.read();
    expect(loaded?.record.mode).toBe('autopilot');
    store.destroy();
  });

  it('announces on the broadcast channel after each successful write', async () => {
    const announce = vi.fn();
    const store = createLiveStore(db, { announce, subscribe: () => () => {}, close: vi.fn() });

    store.write(makeLiveRecord());
    await store.flush();

    expect(announce).toHaveBeenCalledOnce();
    store.destroy();
  });

  it('a write against a closed connection reports onSaveFailed rather than throwing', async () => {
    const store = createLiveStore(db, noopBroadcast);
    const failed = vi.fn();
    store.onSaveFailed(failed);

    db.close();
    store.write(makeLiveRecord());
    await store.flush();

    expect(failed).toHaveBeenCalledOnce();
    store.destroy();
  });
});

describe('LIVE_BROADCAST_KIND', () => {
  it('is a stable string', () => {
    expect(LIVE_BROADCAST_KIND).toBe('live-updated');
  });
});
