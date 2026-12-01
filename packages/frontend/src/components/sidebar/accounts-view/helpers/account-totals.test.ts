import type { AccountGroups } from '@/common/types/models';
import { computeAccountDisplayBalances } from '@/common/utils/account-balance';
import { ACCOUNT_STATUSES, AccountModel } from '@bt/shared/types';
import { describe, expect, it } from 'vitest';

import {
  accountBaseBalance,
  collectGroupAccounts,
  flattenAccounts,
  isConvertedAccount,
  isCountedAccount,
  sumAccountsBaseBalance,
} from './account-totals';

// Readable string ids keep the flatten-order assertions legible; the account's
// branded RecordId is loosened here since these fixtures never round-trip through the API.
const makeAccount = (partial: {
  id?: string;
  currentBalance?: number;
  refCurrentBalance?: number;
  creditLimit?: number;
  refCreditLimit?: number;
  currencyCode?: string;
  status?: AccountModel['status'];
  share?: AccountModel['share'];
  excludeFromStats?: boolean;
}): AccountModel =>
  ({
    status: ACCOUNT_STATUSES.active,
    currentBalance: 0,
    refCurrentBalance: 0,
    creditLimit: 0,
    refCreditLimit: 0,
    currencyCode: 'USD',
    ...partial,
  }) as AccountModel;

const makeGroup = (partial: Partial<AccountGroups>): AccountGroups =>
  ({
    accounts: [],
    childGroups: [],
    ...partial,
  }) as AccountGroups;

describe('sumAccountsBaseBalance', () => {
  it('sums refCurrentBalance across accounts', () => {
    const result = sumAccountsBaseBalance({
      accounts: [
        makeAccount({ refCurrentBalance: 100, currencyCode: 'USD' }),
        makeAccount({ refCurrentBalance: 250.5, currencyCode: 'USD' }),
      ],
      baseCurrencyCode: 'USD',
      includeCreditLimit: false,
    });

    expect(result.total).toBe(350.5);
    expect(result.isApprox).toBe(false);
  });

  it('flags the total as approximate when any account is in a non-base currency', () => {
    const result = sumAccountsBaseBalance({
      accounts: [
        makeAccount({ refCurrentBalance: 100, currencyCode: 'USD' }),
        makeAccount({ refCurrentBalance: 40, currencyCode: 'EUR' }),
      ],
      baseCurrencyCode: 'USD',
      includeCreditLimit: false,
    });

    expect(result.total).toBe(140);
    expect(result.isApprox).toBe(true);
  });

  it('keeps the total exact when every account is already in the base currency', () => {
    const result = sumAccountsBaseBalance({
      accounts: [makeAccount({ refCurrentBalance: 10, currencyCode: 'PLN' })],
      baseCurrencyCode: 'PLN',
      includeCreditLimit: false,
    });

    expect(result.isApprox).toBe(false);
  });

  it('leaves the credit limit out of the total unless the setting is enabled', () => {
    const account = makeAccount({ currentBalance: 200, refCurrentBalance: 200, creditLimit: 500 });

    expect(
      sumAccountsBaseBalance({ accounts: [account], baseCurrencyCode: 'USD', includeCreditLimit: false }).total,
    ).toBe(200);
  });

  it('threads the credit-limit setting through to the base-currency total when enabled', () => {
    const account = makeAccount({
      currentBalance: 200,
      refCurrentBalance: 400,
      creditLimit: 500,
      refCreditLimit: 1000,
      currencyCode: 'EUR',
    });

    expect(
      sumAccountsBaseBalance({ accounts: [account], baseCurrencyCode: 'USD', includeCreditLimit: true }).total,
    ).toBe(-600);
  });

  it('never flags approximate when the base currency is unknown', () => {
    const result = sumAccountsBaseBalance({
      accounts: [makeAccount({ refCurrentBalance: 5, currencyCode: 'EUR' })],
      baseCurrencyCode: undefined,
      includeCreditLimit: false,
    });

    expect(result.isApprox).toBe(false);
  });

  it('skips archived and shared-in accounts, the same ones every section total skips', () => {
    const result = sumAccountsBaseBalance({
      accounts: [
        makeAccount({ refCurrentBalance: 100 }),
        makeAccount({ refCurrentBalance: 5000, status: ACCOUNT_STATUSES.archived }),
        makeAccount({
          refCurrentBalance: 7000,
          currencyCode: 'EUR',
          share: { isOwner: false } as AccountModel['share'],
        }),
      ],
      baseCurrencyCode: 'USD',
      includeCreditLimit: false,
    });

    expect(result.total).toBe(100);
    // The skipped EUR account must not mark the total approximate either.
    expect(result.isApprox).toBe(false);
  });

  it('skips an account excluded from stats, as the server does when it values net worth', () => {
    const result = sumAccountsBaseBalance({
      accounts: [
        makeAccount({ refCurrentBalance: 100 }),
        makeAccount({ refCurrentBalance: 277_000, excludeFromStats: true }),
      ],
      baseCurrencyCode: 'USD',
      includeCreditLimit: false,
    });

    expect(result.total).toBe(100);
  });
});

describe('isCountedAccount', () => {
  it('counts an active owned account, including one with no share info', () => {
    expect(isCountedAccount({ account: makeAccount({}) })).toBe(true);
    expect(isCountedAccount({ account: makeAccount({ share: { isOwner: true } as AccountModel['share'] }) })).toBe(
      true,
    );
  });

  it('does not count an archived account or one shared in from someone else', () => {
    expect(isCountedAccount({ account: makeAccount({ status: ACCOUNT_STATUSES.archived }) })).toBe(false);
    expect(isCountedAccount({ account: makeAccount({ share: { isOwner: false } as AccountModel['share'] }) })).toBe(
      false,
    );
  });

  it('does not count an account the user excluded from stats', () => {
    expect(isCountedAccount({ account: makeAccount({ excludeFromStats: true }) })).toBe(false);
    expect(isCountedAccount({ account: makeAccount({ excludeFromStats: false }) })).toBe(true);
  });
});

describe('collectGroupAccounts', () => {
  it("returns a group's own accounts", () => {
    const group = makeGroup({ accounts: [makeAccount({ id: 'a' }), makeAccount({ id: 'b' })] });

    expect(collectGroupAccounts({ group }).map((a) => a.id)).toEqual(['a', 'b']);
  });

  it('flattens accounts nested in descendant groups', () => {
    const group = makeGroup({
      accounts: [makeAccount({ id: 'root' })],
      childGroups: [
        makeGroup({
          accounts: [makeAccount({ id: 'child' })],
          childGroups: [makeGroup({ accounts: [makeAccount({ id: 'grandchild' })] })],
        }),
      ],
    });

    expect(collectGroupAccounts({ group }).map((a) => a.id)).toEqual(['root', 'child', 'grandchild']);
  });
});

describe('flattenAccounts', () => {
  it('returns an empty map for no groups', () => {
    expect(flattenAccounts({ groups: [] })).toEqual({});
  });

  it("keys a flat group's accounts by id", () => {
    const groups = [makeGroup({ accounts: [makeAccount({ id: 'a' }), makeAccount({ id: 'b' })] })];

    expect(Object.keys(flattenAccounts({ groups }))).toEqual(['a', 'b']);
  });

  it('includes accounts nested in descendant groups', () => {
    const groups = [
      makeGroup({
        accounts: [makeAccount({ id: 'root' })],
        childGroups: [
          makeGroup({
            accounts: [makeAccount({ id: 'child' })],
            childGroups: [makeGroup({ accounts: [makeAccount({ id: 'grandchild' })] })],
          }),
        ],
      }),
    ];

    expect(Object.keys(flattenAccounts({ groups })).sort()).toEqual(['child', 'grandchild', 'root']);
  });

  it('collapses an account that appears in two groups into one entry', () => {
    const groups = [
      makeGroup({ accounts: [makeAccount({ id: 'shared', refCurrentBalance: 10 })] }),
      makeGroup({ accounts: [makeAccount({ id: 'shared', refCurrentBalance: 20 })] }),
    ];

    const result = flattenAccounts({ groups });

    expect(Object.keys(result)).toEqual(['shared']);
    expect(result.shared!.refCurrentBalance).toBe(20);
  });
});

describe('accountBaseBalance', () => {
  it('returns the base-currency balance unchanged for a plain account', () => {
    const account = makeAccount({ currentBalance: 1200, refCurrentBalance: 1200 });
    expect(accountBaseBalance({ account, includeCreditLimit: false })).toBe(1200);
  });

  it('nets the credit limit off the base balance when includeCreditLimit is on', () => {
    const account = makeAccount({
      currentBalance: 1000,
      refCurrentBalance: 1000,
      creditLimit: 400,
      refCreditLimit: 400,
    });

    expect(accountBaseBalance({ account, includeCreditLimit: false })).toBe(1000);

    const expected = computeAccountDisplayBalances({
      currentBalance: 1000,
      refCurrentBalance: 1000,
      creditLimit: 400,
      refCreditLimit: 400,
      includeCreditLimit: true,
    }).displayRefBalance;
    expect(expected).toBe(600);
    expect(accountBaseBalance({ account, includeCreditLimit: true })).toBe(expected);
  });
});

describe('isConvertedAccount', () => {
  it('is true only for an account outside the base currency', () => {
    expect(isConvertedAccount({ account: { currencyCode: 'EUR' }, baseCurrencyCode: 'USD' })).toBe(true);
    expect(isConvertedAccount({ account: { currencyCode: 'USD' }, baseCurrencyCode: 'USD' })).toBe(false);
  });

  it('is false while the base currency is unknown', () => {
    expect(isConvertedAccount({ account: { currencyCode: 'EUR' }, baseCurrencyCode: undefined })).toBe(false);
  });
});
