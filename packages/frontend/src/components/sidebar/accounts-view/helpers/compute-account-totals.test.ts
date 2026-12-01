import { ACCOUNT_CATEGORIES, ACCOUNT_STATUSES, type AccountModel, NET_WORTH_FILTER_DEFAULTS } from '@bt/shared/types';
import { describe, expect, it } from 'vitest';

import { computeAccountTotals, isNetWorthApprox } from './compute-account-totals';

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
  baseCurrencyCode = 'USD',
  includeCreditLimit = false,
}: {
  accounts: AccountModel[];
  baseCurrencyCode?: string;
  includeCreditLimit?: boolean;
}) => computeAccountTotals({ accounts, baseCurrencyCode, includeCreditLimit });

const approx = ({
  accounts,
  filter = {},
}: {
  accounts: AccountModel[];
  filter?: Partial<typeof NET_WORTH_FILTER_DEFAULTS>;
}) => isNetWorthApprox({ totals: compute({ accounts }), filter: { ...NET_WORTH_FILTER_DEFAULTS, ...filter } });

const vehicle = (refCurrentBalance: number) =>
  makeAccount({ accountCategory: ACCOUNT_CATEGORIES.vehicle, refCurrentBalance });
const house = (refCurrentBalance: number) =>
  makeAccount({ accountCategory: ACCOUNT_CATEGORIES.house, refCurrentBalance });
const loan = (refCurrentBalance: number, partial: Partial<AccountModel> = {}) =>
  makeAccount({ accountCategory: ACCOUNT_CATEGORIES.loan, refCurrentBalance, ...partial });
const bank = (refCurrentBalance: number, partial: Partial<AccountModel> = {}) =>
  makeAccount({ refCurrentBalance, ...partial });
const inEur = (account: AccountModel): AccountModel => ({ ...account, currencyCode: 'EUR' });

describe('computeAccountTotals', () => {
  it('returns zero, non-approximate sections for no accounts', () => {
    const result = compute({ accounts: [] });

    expect(result.sections.banking).toEqual({ total: 0, isApprox: false });
    expect(result.sections.assets).toEqual({ total: 0, isApprox: false });
    expect(result.sections.loans).toEqual({ total: 0, isApprox: false });
  });

  it('sums each section from the account category registry', () => {
    const result = compute({ accounts: [bank(200), bank(-50), vehicle(15_000), house(250_000), loan(-9000)] });

    expect(result.sections.banking.total).toBe(150);
    expect(result.sections.assets.total).toBe(265_000);
    expect(result.sections.loans.total).toBe(-9000);
  });

  it('skips archived, shared-in and excluded-from-stats accounts in every section', () => {
    const result = compute({
      accounts: [
        bank(100),
        bank(5000, { status: ACCOUNT_STATUSES.archived }),
        bank(7000, { share: { isOwner: false } as AccountModel['share'] }),
        bank(277_000, { excludeFromStats: true }),
        loan(-9000),
        loan(-1000, { excludeFromStats: true }),
      ],
    });

    expect(result.sections.banking.total).toBe(100);
    expect(result.sections.loans.total).toBe(-9000);
  });

  it('flags a section approximate for a counted account in another currency', () => {
    const result = compute({ accounts: [bank(100), inEur(vehicle(5000))] });

    expect(result.sections.banking.isApprox).toBe(false);
    expect(result.sections.assets.isApprox).toBe(true);
  });

  it('never flags approximate when the base currency is unknown', () => {
    const result = computeAccountTotals({
      accounts: [inEur(bank(5))],
      baseCurrencyCode: undefined,
      includeCreditLimit: false,
    });

    expect(result.sections.banking.isApprox).toBe(false);
  });

  it('threads the credit-limit setting so a limited account can flip into a liability', () => {
    const account = inEur(bank(400, { currentBalance: 200, creditLimit: 500, refCreditLimit: 1000 }));

    expect(compute({ accounts: [account], includeCreditLimit: false }).sections.banking.total).toBe(400);
    expect(compute({ accounts: [account], includeCreditLimit: true }).sections.banking.total).toBe(-600);
  });
});

describe('isNetWorthApprox', () => {
  it('is false when every counted account is in the base currency', () => {
    expect(approx({ accounts: [bank(100), vehicle(5000), loan(-900)] })).toBe(false);
  });

  it('is true for a converted banking account, whatever the filter keeps', () => {
    const accounts = [inEur(bank(100))];

    expect(approx({ accounts })).toBe(true);
    expect(approx({ accounts, filter: { includeVehicles: false, includeLoans: false } })).toBe(true);
  });

  it('counts a converted vehicle or loan only while the filter keeps that section', () => {
    expect(approx({ accounts: [bank(100), inEur(vehicle(5000))] })).toBe(true);
    expect(approx({ accounts: [bank(100), inEur(vehicle(5000))], filter: { includeVehicles: false } })).toBe(false);
    expect(approx({ accounts: [bank(100), inEur(loan(-900))] })).toBe(true);
    expect(approx({ accounts: [bank(100), inEur(loan(-900))], filter: { includeLoans: false } })).toBe(false);
  });
});
