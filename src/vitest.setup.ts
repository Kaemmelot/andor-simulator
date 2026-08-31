import { IDBKeyRange } from 'fake-indexeddb';

// Node 22+ shadows jsdom's own `window.localStorage` with its own experimental, file-backed
// implementation, which throws unless run with `--localstorage-file` — breaking any code (like
// Paraglide's runtime) that reads the bare `localStorage` global under Vitest. Install a minimal
// in-memory Storage in its place rather than trying to unshadow jsdom's.
class MemoryStorage implements Storage {
  private readonly store = new Map<string, string>();

  get length(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) ?? null) : null;
  }

  key(index: number): string | null {
    return [...this.store.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

Object.defineProperty(globalThis, 'localStorage', {
  value: new MemoryStorage(),
  configurable: true,
  writable: true,
});

// jsdom implements no IndexedDB API at all — not even `IDBKeyRange`, which is otherwise a plain
// global alongside `indexedDB` in every real browser (spec §14, ticket 09). `storage`'s tests each
// open their own isolated `fake-indexeddb` `IDBFactory`, but `IDBKeyRange` isn't tied to a
// particular factory instance, so installing `fake-indexeddb`'s once here is enough for all of
// them — production code still reads the real browser global, untouched.
Object.defineProperty(globalThis, 'IDBKeyRange', {
  value: IDBKeyRange,
  configurable: true,
  writable: true,
});
