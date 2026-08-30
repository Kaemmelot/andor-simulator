import { describe, expect, it } from 'vitest';

describe('engine', () => {
  it('runs under the node environment, with no DOM globals', () => {
    expect(typeof window).toBe('undefined');
  });
});
