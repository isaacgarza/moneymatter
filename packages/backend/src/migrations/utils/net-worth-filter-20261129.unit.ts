import { describe, expect, it } from '@jest/globals';

import { seedNetWorthFilter } from './net-worth-filter-20261129';

const withWidgets = (...widgets: Array<{ widgetId: string; config?: unknown }>) => ({
  dashboard: { widgets },
});

describe('seedNetWorthFilter', () => {
  it('copies the net-worth widget toggles', () => {
    const settings = withWidgets({
      widgetId: 'net-worth',
      config: { includeVentures: false, includeVehicles: true, includeLoans: false },
    });

    expect(seedNetWorthFilter({ settings })).toStrictEqual({
      includeVentures: false,
      includeVehicles: true,
      includeLoans: false,
    });
  });

  it('reads the balance-trend widget keys when the net-worth widget has none', () => {
    const settings = withWidgets({ widgetId: 'balance-trend', config: { includeLoansInTotal: false } });

    expect(seedNetWorthFilter({ settings })).toStrictEqual({ includeLoans: false });
  });

  it('prefers the net-worth widget per component and fills the rest from balance-trend', () => {
    const settings = withWidgets(
      { widgetId: 'balance-trend', config: { includeLoansInTotal: true, includeVehiclesInTotal: false } },
      { widgetId: 'net-worth', config: { includeLoans: false } },
    );

    expect(seedNetWorthFilter({ settings })).toStrictEqual({ includeLoans: false, includeVehicles: false });
  });

  it('ignores values that are not booleans', () => {
    const settings = withWidgets({ widgetId: 'net-worth', config: { includeLoans: 'false', includeVentures: null } });

    expect(seedNetWorthFilter({ settings })).toBeNull();
  });

  it('leaves a row alone when it has no saved toggles', () => {
    expect(seedNetWorthFilter({ settings: {} })).toBeNull();
    expect(seedNetWorthFilter({ settings: withWidgets({ widgetId: 'net-worth' }) })).toBeNull();
    expect(seedNetWorthFilter({ settings: { dashboard: { widgets: 'nope' } } })).toBeNull();
    expect(seedNetWorthFilter({ settings: null })).toBeNull();
  });

  it('leaves a row alone when it already has a netWorth key', () => {
    const settings = {
      netWorth: { includeLoans: true },
      ...withWidgets({ widgetId: 'net-worth', config: { includeLoans: false } }),
    };

    expect(seedNetWorthFilter({ settings })).toBeNull();
  });
});
