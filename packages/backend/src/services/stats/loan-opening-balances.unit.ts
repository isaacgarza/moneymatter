import { ACCOUNT_CATEGORIES } from '@bt/shared/types';
import { Money } from '@common/types/money';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('@services/loans/is-managed-loan', () => ({
  __esModule: true,
  getSelfOwnedLoanIds: jest.fn(),
}));

import { getSelfOwnedLoanIds } from '@services/loans/is-managed-loan';

import { getLoanOpeningMinorByAccount } from './loan-opening-balances';

const selfOwnedMock = jest.mocked(getSelfOwnedLoanIds);

const account = ({
  id,
  accountCategory,
  balance,
}: {
  id: string;
  accountCategory: ACCOUNT_CATEGORIES;
  balance: number;
}) => ({ id, accountCategory, refInitialBalance: Money.fromDecimal(balance) }) as never;

describe('getLoanOpeningMinorByAccount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opens each loan the bank does not report at its opening balance, in minor units', async () => {
    selfOwnedMock.mockResolvedValue(new Set<string>());

    const opening = await getLoanOpeningMinorByAccount({
      userId: 1,
      accounts: [account({ id: 'loan-a', accountCategory: ACCOUNT_CATEGORIES.loan, balance: -20000.5 })],
      decimals: 2,
    });

    expect([...opening]).toEqual([['loan-a', -2000050]]);
  });

  it('skips loans the lookup reports as having no anchor, and every non-loan account', async () => {
    selfOwnedMock.mockResolvedValue(new Set(['loan-bank']));

    const opening = await getLoanOpeningMinorByAccount({
      userId: 1,
      accounts: [
        account({ id: 'loan-bank', accountCategory: ACCOUNT_CATEGORIES.loan, balance: -500 }),
        account({ id: 'loan-own', accountCategory: ACCOUNT_CATEGORIES.loan, balance: -700 }),
        account({ id: 'card', accountCategory: ACCOUNT_CATEGORIES.creditCard, balance: -300 }),
        account({ id: 'cash', accountCategory: ACCOUNT_CATEGORIES.general, balance: 900 }),
      ],
      decimals: 2,
    });

    expect([...opening.keys()]).toEqual(['loan-own']);
  });

  it('scales to the base currency decimals', async () => {
    selfOwnedMock.mockResolvedValue(new Set<string>());

    const opening = await getLoanOpeningMinorByAccount({
      userId: 1,
      accounts: [account({ id: 'loan-a', accountCategory: ACCOUNT_CATEGORIES.loan, balance: -1.5 })],
      decimals: 0,
    });

    expect(opening.get('loan-a')).toBe(-2);
  });
});
