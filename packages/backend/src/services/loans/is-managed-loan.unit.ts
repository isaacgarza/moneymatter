import { ACCOUNT_CATEGORIES, LOAN_BALANCE_SOURCE } from '@bt/shared/types';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Op } from 'sequelize';

jest.mock('@models/loan-details.model', () => ({
  __esModule: true,
  default: { findOne: jest.fn(), findAll: jest.fn() },
}));

import LoanDetails from '@models/loan-details.model';

import { getSelfOwnedLoanIds, hasDerivedBalance, isManagedLoan } from './is-managed-loan';

const findOneMock = jest.mocked(LoanDetails.findOne);
const findAllMock = jest.mocked(LoanDetails.findAll);

const withSource = (balanceSource: LOAN_BALANCE_SOURCE | null) =>
  findOneMock.mockResolvedValue((balanceSource ? { balanceSource } : null) as never);

describe('isManagedLoan', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('is true only while the loan engine owns the balance', async () => {
    const args = { accountId: 'a', accountCategory: ACCOUNT_CATEGORIES.loan };

    withSource(LOAN_BALANCE_SOURCE.engine);
    expect(await isManagedLoan(args)).toBe(true);
    withSource(LOAN_BALANCE_SOURCE.provider);
    expect(await isManagedLoan(args)).toBe(false);
    withSource(LOAN_BALANCE_SOURCE.manual);
    expect(await isManagedLoan(args)).toBe(false);
  });

  it('treats a loan account with no details row as a legacy engine loan', async () => {
    withSource(null);

    expect(await isManagedLoan({ accountId: 'a', accountCategory: ACCOUNT_CATEGORIES.loan })).toBe(true);
  });

  it('is false for a non-loan account without reading the details', async () => {
    expect(await isManagedLoan({ accountId: 'a', accountCategory: ACCOUNT_CATEGORIES.general })).toBe(false);
    expect(findOneMock).not.toHaveBeenCalled();
  });
});

describe('hasDerivedBalance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('is true for a vehicle and for an engine loan, false for a hand-kept loan', async () => {
    expect(await hasDerivedBalance({ accountId: 'a', accountCategory: ACCOUNT_CATEGORIES.vehicle })).toBe(true);

    withSource(LOAN_BALANCE_SOURCE.engine);
    expect(await hasDerivedBalance({ accountId: 'a', accountCategory: ACCOUNT_CATEGORIES.loan })).toBe(true);
    withSource(LOAN_BALANCE_SOURCE.manual);
    expect(await hasDerivedBalance({ accountId: 'a', accountCategory: ACCOUNT_CATEGORIES.loan })).toBe(false);
  });
});

describe('getSelfOwnedLoanIds', () => {
  it('asks for every loan the engine does not own', async () => {
    findAllMock.mockResolvedValue([{ accountId: 'x' }, { accountId: 'y' }] as never);

    const ids = await getSelfOwnedLoanIds({ userId: 1 });

    expect([...ids]).toEqual(['x', 'y']);
    expect(findAllMock.mock.calls[0]![0]).toMatchObject({
      where: { userId: 1, balanceSource: { [Op.ne]: LOAN_BALANCE_SOURCE.engine } },
    });
  });
});
