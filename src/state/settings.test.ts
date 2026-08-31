import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, hydrateSettings } from './settings';

describe('hydrateSettings', () => {
  it('falls back to every default when storage returned nothing', () => {
    expect(hydrateSettings({})).toEqual(DEFAULT_SETTINGS);
  });

  it('overlays whatever storage returned onto the defaults', () => {
    const settings = hydrateSettings({
      locale: 'en',
      manualFightCount: 50_000,
      autoRunPrecision: 0.01,
      timeBudgetMs: 5_000,
      advancedDisclosureOpen: true,
    });
    expect(settings).toEqual({
      ...DEFAULT_SETTINGS,
      locale: 'en',
      manualFightCount: 50_000,
      autoRunPrecision: 0.01,
      timeBudgetMs: 5_000,
      advancedDisclosureOpen: true,
    });
  });

  it('treats a stored null autoRunDelayMs as off, not a bad value to fall back from', () => {
    expect(hydrateSettings({ autoRunDelayMs: null }).autoRunDelayMs).toBeNull();
  });

  it('falls back a wrong-typed value instead of propagating it', () => {
    const settings = hydrateSettings({
      manualFightCount: 'lots' as unknown as number,
      theme: 'ultraviolet' as unknown as 'light',
      autoRunDelayMs: 'off' as unknown as number,
    });
    expect(settings.manualFightCount).toBe(DEFAULT_SETTINGS.manualFightCount);
    expect(settings.theme).toBe(DEFAULT_SETTINGS.theme);
    expect(settings.autoRunDelayMs).toBe(DEFAULT_SETTINGS.autoRunDelayMs);
  });

  it('accepts every known theme', () => {
    expect(hydrateSettings({ theme: 'light' }).theme).toBe('light');
    expect(hydrateSettings({ theme: 'dark' }).theme).toBe('dark');
    expect(hydrateSettings({ theme: 'system' }).theme).toBe('system');
  });
});
