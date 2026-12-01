import { ACCOUNT_CATEGORIES, NET_WORTH_FILTER_DEFAULTS, type NetWorthHistoryPoint } from '@bt/shared/types';
import { describe, expect, it } from 'vitest';

import { filterNetWorthPoint } from './net-worth-composition';

const point: NetWorthHistoryPoint = {
  date: '2026-12-01',
  assets: { cash: 1000, investments: 5000, vehicles: 25_000, ventures: 10_000 },
  assetsTotal: 41_000,
  liabilities: { [ACCOUNT_CATEGORIES.creditCard]: -400, [ACCOUNT_CATEGORIES.loan]: -20_000 },
  liabilitiesTotal: -20_400,
  netWorth: 20_600,
};

const filterOf = (partial: Partial<typeof NET_WORTH_FILTER_DEFAULTS>) => ({ ...NET_WORTH_FILTER_DEFAULTS, ...partial });

describe('filterNetWorthPoint', () => {
  it('returns the point unchanged when the filter leaves nothing out', () => {
    const result = filterNetWorthPoint({
      point,
      settings: filterOf({ includeVehicles: true, includeVentures: true, includeLoans: true }),
    });

    expect(result).toEqual({
      assets: point.assets,
      assetsTotal: 41_000,
      liabilities: point.liabilities,
      liabilitiesTotal: -20_400,
      netWorth: 20_600,
    });
  });

  it('leaves vehicles and ventures out of assets and net worth when the filter excludes them', () => {
    const result = filterNetWorthPoint({
      point,
      settings: filterOf({ includeVehicles: false, includeVentures: false, includeLoans: true }),
    });

    expect(result.assets).toEqual({ cash: 1000, investments: 5000, vehicles: 0, ventures: 0 });
    expect(result.assetsTotal).toBe(6000);
    expect(result.netWorth).toBe(6000 - 20_400);
  });

  it('leaves the loan out of liabilities when the filter excludes it, keeping credit card debt', () => {
    const result = filterNetWorthPoint({
      point,
      settings: filterOf({ includeVehicles: true, includeVentures: true, includeLoans: false }),
    });

    expect(result.liabilities).toEqual({ [ACCOUNT_CATEGORIES.creditCard]: -400, [ACCOUNT_CATEGORIES.loan]: 0 });
    expect(result.liabilitiesTotal).toBe(-400);
    expect(result.netWorth).toBe(41_000 - 400);
  });

  it('does not mutate the point it was given', () => {
    const snapshot = structuredClone(point);

    filterNetWorthPoint({
      point,
      settings: filterOf({ includeVehicles: false, includeVentures: false, includeLoans: false }),
    });

    expect(point).toEqual(snapshot);
  });
});
