import {
  ACCOUNT_CATEGORIES,
  type NetWorthHistoryPoint,
  pickNetWorthSeriesGranularity,
  toBalanceTrendPoint,
} from '@bt/shared/types';
import { describe, expect, it } from '@jest/globals';

const point = (overrides: Partial<NetWorthHistoryPoint> = {}): NetWorthHistoryPoint => ({
  date: '2026-03-01',
  assets: { cash: 1_000, investments: 4_000, vehicles: 2_500, ventures: 300 },
  assetsTotal: 7_800,
  liabilities: { [ACCOUNT_CATEGORIES.creditCard]: -200, [ACCOUNT_CATEGORIES.loan]: -1_500 },
  liabilitiesTotal: -1_700,
  netWorth: 6_100,
  ...overrides,
});

describe('toBalanceTrendPoint', () => {
  it('regroups a net-worth point into the five trend lines and the total', () => {
    expect(toBalanceTrendPoint({ point: point() })).toEqual({
      date: '2026-03-01',
      accountsBalance: 800,
      portfoliosBalance: 4_000,
      venturesBalance: 300,
      vehiclesBalance: 2_500,
      loansBalance: -1_500,
      totalBalance: 6_100,
    });
  });

  it('keeps the five lines summing to the total, so no surface re-adds them differently', () => {
    const trend = toBalanceTrendPoint({ point: point() });

    expect(
      trend.accountsBalance +
        trend.portfoliosBalance +
        trend.venturesBalance +
        trend.vehiclesBalance +
        trend.loansBalance,
    ).toBe(trend.totalBalance);
  });

  it('adds cash and card decimals without float noise', () => {
    const trend = toBalanceTrendPoint({
      point: point({
        assets: { cash: 0.1, investments: 0, vehicles: 0, ventures: 0 },
        liabilities: { [ACCOUNT_CATEGORIES.creditCard]: -0.556, [ACCOUNT_CATEGORIES.loan]: 0 },
      }),
    });

    expect(trend.accountsBalance).toBe(-0.456);
  });

  it('subtracts an owing credit card and counts a card in credit through cash, never twice', () => {
    const owing = toBalanceTrendPoint({
      point: point({ assets: { cash: 500, investments: 0, vehicles: 0, ventures: 0 } }),
    });
    expect(owing.accountsBalance).toBe(300);

    const inCredit = toBalanceTrendPoint({
      point: point({
        assets: { cash: 700, investments: 0, vehicles: 0, ventures: 0 },
        liabilities: { [ACCOUNT_CATEGORIES.creditCard]: 0, [ACCOUNT_CATEGORIES.loan]: 0 },
      }),
    });
    expect(inCredit.accountsBalance).toBe(700);
  });
});

/** An inclusive range of `days` calendar days from 2020-01-01, computed in UTC so the local zone cannot shift it. */
const rangeOf = ({ days }: { days: number }) => {
  const from = '2020-01-01';
  const to = new Date(Date.parse(`${from}T00:00:00Z`) + (days - 1) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return { from, to };
};

describe('pickNetWorthSeriesGranularity', () => {
  it('is daily for a single day and up to the 500-bucket cap', () => {
    expect(pickNetWorthSeriesGranularity(rangeOf({ days: 1 }))).toBe('daily');
    expect(pickNetWorthSeriesGranularity(rangeOf({ days: 500 }))).toBe('daily');
  });

  it('is weekly once a daily range would exceed the cap', () => {
    expect(pickNetWorthSeriesGranularity(rangeOf({ days: 501 }))).toBe('weekly');
    expect(pickNetWorthSeriesGranularity(rangeOf({ days: 3_000 }))).toBe('weekly');
  });

  it('is monthly once even the weekly buckets would exceed the cap', () => {
    expect(pickNetWorthSeriesGranularity(rangeOf({ days: 3_600 }))).toBe('monthly');
  });
});
