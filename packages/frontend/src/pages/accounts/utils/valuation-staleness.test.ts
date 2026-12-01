import { describe, expect, it } from 'vitest';

import { isValuationStale, VALUATION_STALE_AFTER_DAYS } from './valuation-staleness';

const today = new Date(2026, 11, 1);

describe('isValuationStale', () => {
  it('is fresh on the day it was stated and just inside the window', () => {
    expect(isValuationStale({ lastValuedOn: '2026-12-01', today })).toBe(false);
    expect(isValuationStale({ lastValuedOn: '2025-12-01', today })).toBe(false);
  });

  it('turns stale the day after the window ends', () => {
    expect(VALUATION_STALE_AFTER_DAYS).toBe(365);
    expect(isValuationStale({ lastValuedOn: '2025-11-30', today })).toBe(true);
    expect(isValuationStale({ lastValuedOn: '2020-01-01', today })).toBe(true);
  });
});
