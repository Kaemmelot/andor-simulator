// protocol.ts is types plus two re-exported constants and carries no logic (spec §11.2) — this
// just guards the re-export against drifting from config.ts, the single source of truth.

import { describe, expect, it } from 'vitest';
import * as config from './config';
import { CANCEL_CHECK_FIGHTS, STREAM_INTERVAL_MS } from './protocol';

describe('protocol constants', () => {
  it('re-exports config.ts verbatim, not a copy', () => {
    expect(STREAM_INTERVAL_MS).toBe(config.STREAM_INTERVAL_MS);
    expect(CANCEL_CHECK_FIGHTS).toBe(config.CANCEL_CHECK_FIGHTS);
  });
});
