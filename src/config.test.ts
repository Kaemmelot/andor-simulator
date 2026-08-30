import { describe, expect, it } from 'vitest';
import {
  BROADCAST_VERSION,
  DB_VERSION,
  DEFAULT_ITEMS_POLICY,
  FIGHT_COUNT_LADDER,
  SCHEMA_VERSION,
} from './config';

describe('config', () => {
  it('declares the three version axes independently', () => {
    expect(SCHEMA_VERSION).toBe('1.0.0');
    expect(DB_VERSION).toBe(1);
    expect(BROADCAST_VERSION).toBe(1);
  });

  it('exposes the default items policy and fight-count ladder', () => {
    expect(DEFAULT_ITEMS_POLICY).toBe('auto');
    expect(FIGHT_COUNT_LADDER).toEqual([1_000, 10_000, 100_000]);
  });
});
