import { LOAN_BALANCE_SOURCE, type LoanBalanceHistoryPoint } from '@bt/shared/types';
import { getCurrencyDecimals } from '@common/lib/currency-precision';
import Balances from '@models/balances.model';
import { getBaseCurrency } from '@models/users-currencies.model';
import { getLoanById } from '@services/loans/get-loan-by-id.service';
import { getPostAnchorPaymentLegs } from '@services/loans/get-post-anchor-payment-legs';
import { replayLoanOutstanding } from '@services/loans/replay-loan-outstanding';
import { format } from 'date-fns';

/**
 * A bank-reported loan's series: its own Balances rows, which the sync writes at
 * the bank's reported balance. Those rows are stored in the owner's base currency,
 * so they equal the loan-currency figures only when the loan is in that currency.
 * ceiling: a loan in another currency gets no series. Upgrade trigger: once a synced
 * loan in a non-base currency needs a chart, store native balances alongside the
 * base-currency rows.
 */
const getProviderLoanBalanceHistory = async ({
  userId,
  accountId,
  currencyCode,
}: {
  userId: number;
  accountId: string;
  currencyCode: string;
}): Promise<LoanBalanceHistoryPoint[]> => {
  const baseCurrency = await getBaseCurrency({ userId });
  if (baseCurrency?.currencyCode !== currencyCode) return [];

  const rows = await Balances.findAll({ where: { accountId }, order: [['date', 'ASC']] });
  return rows.map((row) => ({ date: format(row.date, 'yyyy-MM-dd'), amount: row.amount.toNumber() }));
};

/**
 * Outstanding-balance series of a loan in its native currency: the anchor
 * snapshot (`Accounts.initialBalance`, stored negative per the liability
 * convention) followed by one cumulative end-of-day point per day that has
 * payment legs. Mirrors the Balances-history rebuild in
 * `recompute-loan-balance.service` — same anchor-day grouping, same
 * floor-at-zero — but sums nominal `amount` instead of `refAmount`: the
 * Balances table stores base-currency figures, which cannot be plotted on a
 * loan-currency axis for foreign-currency loans.
 *
 * Throws NotFoundError when the loan doesn't exist, belongs to another user,
 * or the account isn't a loan (non-loan accounts have no LoanDetails sidecar).
 */
export const getLoanBalanceHistory = async ({
  userId,
  accountId,
}: {
  userId: number;
  accountId: string;
}): Promise<LoanBalanceHistoryPoint[]> => {
  const loanDetails = await getLoanById({ userId, accountId });
  const account = loanDetails.account;
  if (!account) {
    throw new Error('getLoanBalanceHistory: loanDetails.account is missing — include Accounts in the query');
  }

  // The replay below needs an anchor snapshot and payment legs, which only a loan
  // the engine owns has: a bank-reported loan's opening balance predates its synced
  // rows, so replaying it would plot a wrong series. Its history is the rows the
  // sync wrote to Balances instead.
  if (loanDetails.balanceSource === LOAN_BALANCE_SOURCE.provider) {
    return getProviderLoanBalanceHistory({ userId, accountId, currencyCode: account.currencyCode });
  }

  const anchorDate = loanDetails.balanceAnchorDate;

  // Only DATE(time) >= anchor adjusts the outstanding; the anchor snapshot
  // already accounts for earlier payments.
  const legs = await getPostAnchorPaymentLegs({ loanAccountId: accountId, userId, anchorDate });

  // Native-currency figures: the Balances table stores base-currency amounts,
  // which cannot be plotted on a loan-currency axis for foreign-currency loans,
  // so this series sums each leg's nominal `amount` off the nominal anchor
  // snapshot (`Accounts.initialBalance`, stored negative per the liability
  // convention).
  const decimals = await getCurrencyDecimals({ userId, code: account.currencyCode });
  const series = replayLoanOutstanding({
    legs,
    anchorDate,
    openingBalance: account.initialBalance,
    decimals,
    pickAmount: ({ leg }) => leg.amount,
  });

  return series.map((point) => ({ date: point.date, amount: point.balance.toNumber() }));
};
