import { BANK_PROVIDER_TYPE, type LoanSuggestions, TRANSACTION_TYPES } from '@bt/shared/types';
import { findOrThrowNotFound } from '@common/utils/find-or-throw-not-found';
import { t } from '@i18n/index';
import { logger } from '@js/utils';
import Accounts from '@models/accounts.model';
import BankDataProviderConnections from '@models/bank-data-provider-connections.model';
import { findTransactions } from '@models/transactions-query';
import { bankProviderRegistry } from '@services/bank-data-providers';
import { subMonths } from 'date-fns';
import { Op } from 'sequelize';

import { deriveLoanSuggestions, guessLoanType } from './derive-loan-suggestions';

// A year of payments covers every cadence a loan is paid at and rides over a skipped month.
const HISTORY_MONTHS = 12;

/**
 * The bank behind a synced account, as its provider names it; null for a manual account.
 * Providers report the institution per account when listing accounts, and it is not stored.
 * The lender is a convenience prefilled into a form, so a provider that is down or has no
 * name yields null instead of failing the whole request.
 */
const getInstitutionName = async ({
  userId,
  account,
}: {
  userId: number;
  account: Pick<Accounts, 'bankDataProviderConnectionId' | 'externalId'>;
}): Promise<string | null> => {
  if (!account.bankDataProviderConnectionId) return null;

  const connection = await BankDataProviderConnections.findOne({
    where: { id: account.bankDataProviderConnectionId, userId },
    attributes: ['id', 'providerType'],
  });
  if (!connection) return null;

  try {
    const provider = bankProviderRegistry.get(connection.providerType as BANK_PROVIDER_TYPE);
    const providerAccounts = await provider.fetchAccounts(connection.id);
    const name = providerAccounts.find((item) => item.externalId === account.externalId)?.metadata?.institutionName;
    return typeof name === 'string' && name.trim() ? name.trim() : null;
  } catch (error) {
    logger.warn('[loan suggestions] could not read the institution name from the provider', {
      connectionId: connection.id,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
};

/**
 * Loan terms proposed from the account: the payments already on it (money coming in on a
 * liability account is what pays it down), its name, and the bank behind it. Works for a loan
 * being attached to an existing account, which is the only case with anything to read.
 */
export const getLoanSuggestions = async ({
  userId,
  accountId,
}: {
  userId: number;
  accountId: string;
}): Promise<LoanSuggestions> => {
  const account = await findOrThrowNotFound({
    query: Accounts.findOne({
      where: { id: accountId, userId },
      attributes: ['id', 'name', 'bankDataProviderConnectionId', 'externalId'],
    }),
    message: t({ key: 'accounts.accountNotFound' }),
  });

  const [rows, lenderName] = await Promise.all([
    findTransactions({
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
      attributes: ['time', 'amount'],
    }),
    getInstitutionName({ userId, account }),
  ]);

  const derived = deriveLoanSuggestions({
    payments: rows.map((row) => ({ time: row.time, amount: row.amount.toNumber() })),
  });

  return { ...derived, lenderName, loanType: guessLoanType({ accountName: account.name }) };
};
