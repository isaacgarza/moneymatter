import { type LoanSuggestions, TRANSACTION_TYPES } from '@bt/shared/types';
import { findOrThrowNotFound } from '@common/utils/find-or-throw-not-found';
import { t } from '@i18n/index';
import Accounts from '@models/accounts.model';
import Payees from '@models/payees.model';
import { findTransactions } from '@models/transactions-query';
import { subMonths } from 'date-fns';
import { Op } from 'sequelize';

import { deriveLoanSuggestions } from './derive-loan-suggestions';

// A year of payments covers every cadence a loan is paid at and rides over a skipped month.
const HISTORY_MONTHS = 12;

/**
 * Loan terms proposed from the payments already on an account: money coming in on a
 * liability account is what pays it down. Works for a loan being attached to an existing
 * account, which is the only case with history to read.
 */
export const getLoanSuggestions = async ({
  userId,
  accountId,
}: {
  userId: number;
  accountId: string;
}): Promise<LoanSuggestions> => {
  await findOrThrowNotFound({
    query: Accounts.findOne({ where: { id: accountId, userId }, attributes: ['id'] }),
    message: t({ key: 'accounts.accountNotFound' }),
  });

  const rows = await findTransactions({
    planned: 'exclude',
    access: { creator: userId },
    // A balance correction moves the balance without being a payment.
    balanceAdjustments: 'exclude',
    completeness: 'all',
    where: {
      accountId,
      transactionType: TRANSACTION_TYPES.income,
      time: { [Op.gte]: subMonths(new Date(), HISTORY_MONTHS) },
    },
    attributes: ['time', 'amount', 'payeeId'],
  });

  const payeeIds = [...new Set(rows.flatMap((row) => (row.payeeId ? [row.payeeId] : [])))];
  const payees = payeeIds.length
    ? await Payees.findAll({ where: { id: { [Op.in]: payeeIds }, userId }, attributes: ['id', 'name'] })
    : [];
  const payeeNames = new Map(payees.map((payee) => [payee.id, payee.name]));

  return deriveLoanSuggestions({
    payments: rows.map((row) => ({
      time: row.time,
      amount: row.amount.toNumber(),
      payeeName: row.payeeId ? (payeeNames.get(row.payeeId) ?? null) : null,
    })),
  });
};
