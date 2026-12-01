import {
  ACCOUNT_LINK_RELATIONS,
  type AccountLinkApiResponse,
  type AccountModel,
  computeEquity,
} from '@bt/shared/types';
import { describe, expect, it } from 'vitest';

import { getAssetEquity, getSecuredLoans } from './account-equity';

describe('computeEquity', () => {
  it('is the asset value when nothing secures a loan', () => {
    expect(computeEquity({ assetValue: 20000, loanBalances: [] })).toBe(20000);
  });

  it('subtracts every secured loan, whose balances are negative', () => {
    expect(computeEquity({ assetValue: 300000, loanBalances: [-200000, -25000] })).toBe(75000);
  });

  it('goes negative when the debt exceeds the asset', () => {
    expect(computeEquity({ assetValue: 10000, loanBalances: [-14000] })).toBe(-4000);
  });

  it('counts a settled or overpaid loan as zero debt, never as extra equity', () => {
    expect(computeEquity({ assetValue: 10000, loanBalances: [0, 500, -2000] })).toBe(8000);
  });

  it('scales the asset by the share and leaves the loans whole', () => {
    expect(computeEquity({ assetValue: 300000, loanBalances: [-100000], share: 0.5 })).toBe(50000);
  });
});

const account = (id: string, refCurrentBalance: number) => ({ id, refCurrentBalance }) as unknown as AccountModel;

const link = (fromAccountId: string, toAccountId: string) =>
  ({
    id: `${fromAccountId}-${toAccountId}`,
    fromAccountId,
    toAccountId,
    relation: ACCOUNT_LINK_RELATIONS.securedBy,
  }) as unknown as AccountLinkApiResponse;

describe('getAssetEquity', () => {
  const accountsRecord = {
    house: account('house', 300000),
    car: account('car', 20000),
    mortgage: account('mortgage', -200000),
    carLoan: account('carLoan', -5000),
  };

  it('reads only the loans linked to the asset', () => {
    const links = [link('mortgage', 'house'), link('carLoan', 'car')];

    expect(getAssetEquity({ assetAccountId: 'house', links, accountsRecord })).toBe(100000);
    expect(getAssetEquity({ assetAccountId: 'car', links, accountsRecord })).toBe(15000);
  });

  it('is null when no loan secures the asset', () => {
    expect(getAssetEquity({ assetAccountId: 'house', links: [link('carLoan', 'car')], accountsRecord })).toBeNull();
  });

  it('skips a link to a loan the user cannot see', () => {
    const links = [link('hidden', 'house')];

    expect(getSecuredLoans({ assetAccountId: 'house', links, accountsRecord })).toEqual([]);
    expect(getAssetEquity({ assetAccountId: 'house', links, accountsRecord })).toBeNull();
  });
});
