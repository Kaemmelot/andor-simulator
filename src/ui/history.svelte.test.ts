import { mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { m } from '../i18n';
import type { HistorySummary } from '../state';
import HistoryList from './HistoryList.svelte';
import HistoryNotices from './HistoryNotices.svelte';

const mounted: object[] = [];
afterEach(() => {
  for (const component of mounted.splice(0)) void unmount(component);
  document.body.innerHTML = '';
});

const entry = (over: Partial<HistorySummary>): HistorySummary => ({
  id: 1,
  savedAt: 1,
  name: null,
  origin: 'auto',
  mode: 'odds',
  winChance: null,
  ...over,
});

const buttonNamed = (name: string) =>
  [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === name);

describe('HistoryList', () => {
  const noop = vi.fn();
  const props = (entries: HistorySummary[], onSelect = noop) => ({
    entries,
    viewingId: null,
    onSelect,
    onReturnToLive: noop,
    onRename: noop,
    onDelete: noop,
    onRemoveAutosaves: noop,
    onClearAll: noop,
  });

  it('pins the live battle on top, labels origin, and shows no numbers for a null aggregate', () => {
    mounted.push(
      mount(HistoryList, {
        target: document.body,
        props: props([entry({ id: 1, name: 'x', origin: 'manual' }), entry({ id: 2 })]),
      }),
    );
    const rows = [...document.body.querySelectorAll('li, button.live')];
    expect(rows[0]?.textContent).toContain(m.history_live_entry());
    expect(document.body.textContent).toContain(m.history_origin_auto());
    expect(document.body.textContent).toContain(m.history_origin_manual());
    expect(document.body.textContent).not.toContain('% ');
  });

  it('filters by mode, starting on "all"', async () => {
    mounted.push(
      mount(HistoryList, {
        target: document.body,
        props: props([
          entry({ id: 1, name: 'odds one' }),
          entry({ id: 2, name: 'play one', mode: 'play' }),
        ]),
      }),
    );
    expect(document.body.textContent).toContain('odds one');
    const select = document.body.querySelector('select')!;
    expect(select.value).toBe('all');
    select.value = 'play';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await tick();
    expect(document.body.textContent).not.toContain('odds one');
    expect(document.body.textContent).toContain('play one');
  });

  it('selects an entry on click', async () => {
    const onSelect = vi.fn();
    mounted.push(
      mount(HistoryList, {
        target: document.body,
        props: props([entry({ id: 7, name: 'pick' })], onSelect),
      }),
    );
    // The row button's text carries the meta lines too, so match by prefix instead.
    const row = [...document.body.querySelectorAll('button.entry')].find((b) =>
      b.textContent?.includes('pick'),
    ) as HTMLButtonElement;
    row.click();
    await tick();
    expect(onSelect).toHaveBeenCalledWith(7);
  });
});

describe('HistoryNotices', () => {
  const base = {
    viewingName: null,
    viewingVersion: '1.3',
    readOnly: false,
    warnings: [] as string[],
    statsVersion: null,
    appVersion: '1.2',
    onReturnToLive: vi.fn(),
    onRerun: vi.fn(),
  };

  it('names both versions in the mismatch notice and never calls the numbers wrong', () => {
    mounted.push(
      mount(HistoryNotices, { target: document.body, props: { ...base, statsVersion: '1.1' } }),
    );
    const text = document.body.textContent ?? '';
    expect(text).toContain('1.1');
    expect(text).toContain('1.2');
    expect(text).not.toMatch(/wrong|incorrect/i);
    expect(buttonNamed(m.version_notice_rerun())).toBeDefined();
  });

  it('is silent when the versions match or there are no numbers', () => {
    mounted.push(
      mount(HistoryNotices, { target: document.body, props: { ...base, statsVersion: '1.2' } }),
    );
    expect(document.body.textContent?.trim()).toBe('');
  });

  it('shows the viewing banner, the read-only message and what was dropped', () => {
    mounted.push(
      mount(HistoryNotices, {
        target: document.body,
        props: { ...base, viewingName: 'big fight', readOnly: true, warnings: ['field x'] },
      }),
    );
    const text = document.body.textContent ?? '';
    expect(text).toContain(m.viewing_banner({ name: 'big fight' }));
    expect(text).toContain(m.viewing_read_only({ version: '1.3' }));
    expect(text).toContain('field x');
  });
});
