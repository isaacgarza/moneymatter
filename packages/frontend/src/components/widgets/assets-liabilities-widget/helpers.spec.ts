import { ACCOUNT_CATEGORIES, NET_WORTH_FILTER_DEFAULTS, type NetWorthHistoryPoint } from '@bt/shared/types';
import { describe, expect, it } from 'vitest';

import { filterNetWorthPoint } from '../net-worth-composition';
import { computeAssetsLiabilities, formatShareLabel } from './helpers';

const makePoint = ({
  assets = {},
  liabilities = {},
}: {
  assets?: Partial<NetWorthHistoryPoint['assets']>;
  liabilities?: Partial<NetWorthHistoryPoint['liabilities']>;
}): NetWorthHistoryPoint => {
  const fullAssets = { cash: 0, investments: 0, vehicles: 0, ventures: 0, ...assets };
  const fullLiabilities = { [ACCOUNT_CATEGORIES.creditCard]: 0, [ACCOUNT_CATEGORIES.loan]: 0, ...liabilities };
  const assetsTotal = Object.values(fullAssets).reduce((sum, value) => sum + value, 0);
  const liabilitiesTotal = Object.values(fullLiabilities).reduce((sum, value) => sum + value, 0);

  return {
    date: '2026-12-01',
    assets: fullAssets,
    assetsTotal,
    liabilities: fullLiabilities,
    liabilitiesTotal,
    netWorth: assetsTotal + liabilitiesTotal,
  };
};

const compute = ({
  point,
  filter = {},
}: {
  point: NetWorthHistoryPoint;
  filter?: Partial<typeof NET_WORTH_FILTER_DEFAULTS>;
}) =>
  computeAssetsLiabilities({
    netWorth: filterNetWorthPoint({ point, settings: { ...NET_WORTH_FILTER_DEFAULTS, ...filter } }),
  });

describe('computeAssetsLiabilities', () => {
  it('lists each non-zero kind largest first and flips liability signs to amounts owed', () => {
    const result = compute({
      point: makePoint({
        assets: { cash: 2_000, investments: 3_000, vehicles: 500, ventures: 100 },
        liabilities: { [ACCOUNT_CATEGORIES.creditCard]: -500, [ACCOUNT_CATEGORIES.loan]: -2_000 },
      }),
    });

    expect(result.assets).toEqual([
      { key: 'investments', amount: 3_000 },
      { key: 'cash', amount: 2_000 },
      { key: 'vehicles', amount: 500 },
      { key: 'ventures', amount: 100 },
    ]);
    expect(result.liabilities).toEqual([
      { key: 'loans', amount: 2_000 },
      { key: 'creditAndOverdrafts', amount: 500 },
    ]);
    expect(result).toMatchObject({ assetsTotal: 5_600, liabilitiesTotal: 2_500, netWorth: 3_100 });
  });

  it('drops zero buckets', () => {
    const result = compute({
      point: makePoint({ assets: { cash: 1_500 }, liabilities: { [ACCOUNT_CATEGORIES.loan]: -2_000 } }),
    });

    expect(result.assets).toEqual([{ key: 'cash', amount: 1_500 }]);
    expect(result.liabilities).toEqual([{ key: 'loans', amount: 2_000 }]);
    expect(result).toMatchObject({ assetsTotal: 1_500, liabilitiesTotal: 2_000, netWorth: -500 });
  });

  it('leaves out what the net worth filter excludes, so it agrees with every other net worth', () => {
    const point = makePoint({
      assets: { cash: 1_000, vehicles: 25_000, ventures: 10_000 },
      liabilities: { [ACCOUNT_CATEGORIES.loan]: -20_000 },
    });

    const result = compute({
      point,
      filter: { includeVehicles: false, includeVentures: false, includeLoans: false },
    });

    expect(result.assets).toEqual([{ key: 'cash', amount: 1_000 }]);
    expect(result.liabilities).toEqual([]);
    expect(result.netWorth).toBe(1_000);
  });
});

describe('formatShareLabel', () => {
  it('rounds and shows <1% for tiny non-zero shares', () => {
    expect(formatShareLabel({ part: 1, total: 3 })).toBe('33%');
    expect(formatShareLabel({ part: 1, total: 1_000 })).toBe('<1%');
    expect(formatShareLabel({ part: 0, total: 100 })).toBe('0%');
  });
});
