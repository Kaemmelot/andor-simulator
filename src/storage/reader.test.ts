// §5.9's lenient reader applied to storage (spec §14.8) — never fails to load, drops what a
// higher/lower major schemaVersion doesn't recognise (naming it), and marks a record read-only the
// moment any state inside it — the current one or a snapshot — was saved by a higher major.

import { describe, expect, it } from 'vitest';
import { makeHistoryEntry, makeLiveRecord, makeState } from './__fixtures__/state';
import { loadHistoryEntry, loadLiveRecord } from './reader';

describe('loadHistoryEntry', () => {
  it('round-trips a well-formed entry with no warnings', () => {
    const entry = { id: 7, ...makeHistoryEntry() };
    const { record, warnings, readOnly } = loadHistoryEntry(entry);
    expect(record).toEqual(entry);
    expect(warnings).toEqual([]);
    expect(readOnly).toBe(false);
  });

  it('never fails to load, even from garbage input', () => {
    expect(() => loadHistoryEntry(null)).not.toThrow();
    expect(() => loadHistoryEntry(undefined)).not.toThrow();
    expect(() => loadHistoryEntry('not an object')).not.toThrow();
    expect(() => loadHistoryEntry({})).not.toThrow();
  });

  it('drops an unrecognised field on the current state and names it, on a major mismatch', () => {
    const legacyState = {
      ...makeState(),
      schemaVersion: '0.5.0',
      legacyField: 'from an old build',
    } as unknown as ReturnType<typeof makeState>;
    const raw = {
      id: 1,
      ...makeHistoryEntry({ state: legacyState }),
    };
    const { record, warnings } = loadHistoryEntry(raw);
    expect(record.state).not.toHaveProperty('legacyField');
    expect(warnings.some((w) => w.includes('legacyField'))).toBe(true);
  });

  it('loads read-only the moment the current state carries a higher major schemaVersion', () => {
    const raw = {
      id: 1,
      ...makeHistoryEntry({ state: { ...makeState(), schemaVersion: '99.0.0' } }),
    };
    expect(loadHistoryEntry(raw).readOnly).toBe(true);
  });

  it('loads read-only when a snapshot — not the current state — carries a higher major', () => {
    const raw = {
      id: 1,
      ...makeHistoryEntry({
        state: makeState({ round: 2 }),
        snapshots: [
          makeState({ round: 0 }),
          { ...makeState({ round: 1 }), schemaVersion: '99.0.0' },
        ],
      }),
    };
    const { readOnly, record } = loadHistoryEntry(raw);
    expect(readOnly).toBe(true);
    // the current state itself is still the current major and stays resumable-shaped
    expect(record.state.schemaVersion).toBe(makeState().schemaVersion);
  });

  it('defaults missing entry-level fields added by a later ticket rather than failing to load', () => {
    const raw = {
      id: 3,
      savedAt: 1000,
      name: null,
      origin: 'manual',
      appVersion: '1.0.0',
      mode: 'odds',
      state: makeState(),
      snapshots: [],
    };
    const { record } = loadHistoryEntry(raw);
    expect(record.pendingAnswers).toEqual([]);
    expect(record.decisionLog).toEqual([]);
    expect(record.winChanceTrace).toEqual([]);
    expect(record.aggregate).toBeNull();
    expect(record.run).toBeNull();
    // `marginalNotes` (ticket 17) is exactly this kind of later-ticket field.
    expect(record.marginalNotes).toEqual([]);
  });
});

describe('loadLiveRecord', () => {
  it('returns undefined for a never-written live record', () => {
    expect(loadLiveRecord(undefined)).toBeUndefined();
  });

  it('round-trips a well-formed live record with no warnings', () => {
    const live = makeLiveRecord();
    const { record, warnings, readOnly } = loadLiveRecord(live)!;
    expect(record).toEqual(live);
    expect(warnings).toEqual([]);
    expect(readOnly).toBe(false);
  });

  it('coerces a missing dragonCards on the current state to [] with a warning', () => {
    const state = makeState();
    const creature = { ...state.creature } as Record<string, unknown>;
    delete creature.dragonCards;
    const live = makeLiveRecord({ state: { ...state, creature: creature as never } });

    const { record, warnings } = loadLiveRecord(live)!;
    expect(record.state.creature.dragonCards).toEqual([]);
    expect(warnings.some((w) => w.includes('dragon-card'))).toBe(true);
  });
});
