import { describe, expect, it } from 'vitest';

import { resolveRouteTab } from './use-route-tab';

const ALLOWED = ['details', 'integrations', 'settings'] as const;

describe('resolveRouteTab', () => {
  it('returns the tab the query names', () => {
    expect(resolveRouteTab({ raw: 'settings', allowed: ALLOWED, fallback: 'details' })).toBe('settings');
  });

  it('falls back when the query has no tab', () => {
    expect(resolveRouteTab({ raw: undefined, allowed: ALLOWED, fallback: 'details' })).toBe('details');
  });

  it('falls back for a tab that is not on offer', () => {
    expect(resolveRouteTab({ raw: 'sharing', allowed: ALLOWED, fallback: 'details' })).toBe('details');
  });

  it('falls back when the query repeats the key', () => {
    expect(resolveRouteTab({ raw: ['settings', 'details'], allowed: ALLOWED, fallback: 'details' })).toBe('details');
  });

  it('falls back when the offered tabs change and the named one disappears', () => {
    expect(resolveRouteTab({ raw: 'integrations', allowed: ['details', 'settings'], fallback: 'details' })).toBe(
      'details',
    );
  });
});
