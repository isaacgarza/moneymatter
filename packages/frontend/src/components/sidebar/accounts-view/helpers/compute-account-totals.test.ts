import { ACCOUNT_CATEGORIES, ACCOUNT_STATUSES, type AccountModel, NET_WORTH_FILTER_DEFAULTS } from '@bt/shared/types';
import { describe, expect, it } from 'vitest';

import { computeAccountTotals } from './compute-account-totals';

const makeAccount = (partial: Partial<AccountModel> & { refCurrentBalance?: number }) =>
  ({
    accountCategory: ACCOUNT_CATEGORIES.checking,
    status: ACCOUNT_STATUSES.active,
    currentBalance: 0,
    refCurrentBalance: 0,
    creditLimit: 0,
    refCreditLimit: 0,
    currencyCode: 'USD',
    ...partial,
  }) as AccountModel;

const compute = ({
  accounts,
  filter = {},
  baseCurrencyCode = 'USD',
  includeCreditLimit = false,
}: {
  accounts: AccountModel[];
  filter?: Partial<typeof NET_WORTH_FILTER_DEFAULTS>;
  baseCurrencyCode?: string;
  includeCreditLimit?: boolean;
}) =>
  computeAccountTotals({
    accounts,
    filter: { ...NET_WORTH_FILTER_DEFAULTS, ...filter },
    baseCurrencyCode,
    includeCreditLimit,
  });

const vehicle = (refCurrentBalance: number) =>
  makeAccount({ accountCategory: ACCOUNT_CATEGORIES.vehicle, refCurrentBalance });
const house = (refCurrentBalance: number) =>
  makeAccount({ accountCategory: ACCOUNT_CATEGORIES.house, refCurrentBalance });
const loan = (refCurrentBalance: number) =>
  makeAccount({ accountCategory: ACCOUNT_CATEGORIES.loan, refCurrentBalance });
const bank = (refCurrentBalance: number, partial: Partial<AccountModel> = {}) =>
  makeAccount({ refCurrentBalance, ...partial });

describe('computeAccountTotals', () => {
  it('returns zeros and non-approximate for no accounts', () => {
    const result = compute({ accounts: [] });

    expect(result.netWorth).toEqual({ total: 0, isApprox: false, assets: 0, liabilities: 0 });
    expect(result.sections.banking).toEqual({ total: 0, isApprox: false });
  });

  it('splits banking into assets and liabilities and nets them', () => {
    const result = compute({ accounts: [bank(300), bank(-120)] });

    expect(result.netWorth).toMatchObject({ assets: 300, liabilities: -120, total: 180 });
  });

  it('counts vehicles and loans in net worth, so total is assets minus debt', () => {
    const result = compute({ accounts: [bank(200), vehicle(15000), loan(-9000)] });

    expect(result.sections.assets.total).toBe(15000);
    expect(result.sections.loans.total).toBe(-9000);
    expect(result.netWorth.total).toBe(6200);
    // Loans are debt; vehicles are reported by their own section.
    expect(result.netWorth.liabilities).toBe(-9000);
    expect(result.netWorth.assets).toBe(200);
  });

  it('counts real estate with vehicles in the assets section, and leaves it out with them', () => {
    const accounts = [bank(200), vehicle(15000), house(250000)];

    const included = compute({ accounts });
    expect(included.sections.assets.total).toBe(265000);
    expect(included.netWorth.total).toBe(265200);

    const excluded = compute({ accounts, filter: { includeVehicles: false } });
    expect(excluded.sections.assets.total).toBe(265000);
    expect(excluded.netWorth.total).toBe(200);
  });

  it('leaves vehicles out of net worth, not out of their section, when the filter excludes them', () => {
    const result = compute({ accounts: [bank(200), vehicle(15000)], filter: { includeVehicles: false } });

    expect(result.netWorth.total).toBe(200);
    expect(result.sections.assets.total).toBe(15000);
  });

  it('leaves loans out of net worth and liabilities when the filter excludes them', () => {
    const result = compute({ accounts: [bank(200), loan(-9000)], filter: { includeLoans: false } });

    expect(result.netWorth).toMatchObject({ total: 200, liabilities: 0 });
    expect(result.sections.loans.total).toBe(-9000);
  });

  it('skips archived and shared-in accounts everywhere', () => {
    const result = compute({
      accounts: [
        bank(100),
        bank(5000, { status: ACCOUNT_STATUSES.archived }),
        bank(7000, { share: { isOwner: false } as AccountModel['share'] }),
      ],
    });

    expect(result.sections.banking.total).toBe(100);
    expect(result.netWorth.total).toBe(100);
  });

  it('flags approximate for a counted account in another currency, per section and for net worth', () => {
    const result = compute({
      accounts: [bank(100), vehicle(5000)].map((a, i) => (i ? { ...a, currencyCode: 'EUR' } : a)),
    });

    expect(result.sections.banking.isApprox).toBe(false);
    expect(result.sections.assets.isApprox).toBe(true);
    expect(result.netWorth.isApprox).toBe(true);
  });

  it('does not flag net worth approximate for a foreign vehicle the filter excludes', () => {
    const foreignVehicle = { ...vehicle(5000), currencyCode: 'EUR' };
    const result = compute({ accounts: [bank(100), foreignVehicle], filter: { includeVehicles: false } });

    expect(result.netWorth.isApprox).toBe(false);
  });

  it('never flags approximate when the base currency is unknown', () => {
    const result = computeAccountTotals({
      accounts: [{ ...bank(5), currencyCode: 'EUR' }],
      filter: NET_WORTH_FILTER_DEFAULTS,
      baseCurrencyCode: undefined,
      includeCreditLimit: false,
    });

    expect(result.netWorth.isApprox).toBe(false);
  });

  it('threads the credit-limit setting so a limited account can flip into a liability', () => {
    const account = bank(400, { currentBalance: 200, creditLimit: 500, refCreditLimit: 1000, currencyCode: 'EUR' });

    expect(compute({ accounts: [account], includeCreditLimit: false }).netWorth.total).toBe(400);
    expect(compute({ accounts: [account], includeCreditLimit: true }).netWorth).toMatchObject({
      assets: 0,
      liabilities: -600,
      total: -600,
    });
  });
});
