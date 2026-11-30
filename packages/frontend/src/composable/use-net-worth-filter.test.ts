import { describe, expect, it } from 'vitest';

import { resolveNetWorthFilter } from './use-net-worth-filter';

const ALL_INCLUDED = { includeVentures: true, includeVehicles: true, includeLoans: true };

describe('resolveNetWorthFilter', () => {
  it('includes every component when nothing is saved', () => {
    expect(resolveNetWorthFilter({ stored: undefined })).toEqual(ALL_INCLUDED);
    expect(resolveNetWorthFilter({ stored: null })).toEqual(ALL_INCLUDED);
    expect(resolveNetWorthFilter({ stored: {} })).toEqual(ALL_INCLUDED);
  });

  it('applies only the components that are saved', () => {
    expect(resolveNetWorthFilter({ stored: { includeLoans: false } })).toEqual({
      ...ALL_INCLUDED,
      includeLoans: false,
    });
  });

  it('keeps an explicit true as included', () => {
    expect(resolveNetWorthFilter({ stored: { includeVehicles: true, includeVentures: false } })).toEqual({
      ...ALL_INCLUDED,
      includeVentures: false,
    });
  });

  it('falls back to included for a saved value that is not a boolean', () => {
    const stored = { includeLoans: 'false', includeVentures: null } as unknown as Parameters<
      typeof resolveNetWorthFilter
    >[0]['stored'];

    expect(resolveNetWorthFilter({ stored })).toEqual(ALL_INCLUDED);
  });
});
