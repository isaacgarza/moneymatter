import { roundToCurrency } from '@common/lib/currency-precision';
import { Money } from '@common/types/money';
import { logger } from '@js/utils';
import Accounts from '@models/accounts.model';
import Balances from '@models/balances.model';
import Holdings from '@models/investments/holdings.model';
import Portfolios from '@models/investments/portfolios.model';
import { INVESTMENT_CONVERSION_DECIMALS, calculateRefAmountFromParams } from '@services/calculate-ref-amount.utils';
import { withTransaction } from '@services/common/with-transaction';
import { isBaseCurrencyChangeLocked } from '@services/currencies/base-currency-lock';
import * as userExchangeRateService from '@services/user-exchange-rate';
import { Op } from 'sequelize';

import { getPortfolioSummary } from './get-portfolio-summary.service';

/**
 * Sets the balance of a portfolio's account to what the portfolio is worth now: holdings at the latest
 * price plus cash, in the account's currency, with the base-currency value as the reference amount. A
 * portfolio in the trash is worth nothing to its account. Returns the balance, or null when the portfolio
 * has no account.
 *
 * While a base-currency recalculation holds the user's lock every ref* amount is being rewritten, so the
 * stored balance is returned untouched; the next sync after the lock clears applies the value.
 */
const syncPortfolioAccountBalanceImpl = async ({ portfolioId }: { portfolioId: string }): Promise<Money | null> => {
  const portfolio = await Portfolios.findOne({ where: { id: portfolioId }, paranoid: false });
  if (!portfolio?.accountId) return null;

  const account = await Accounts.findByPk(portfolio.accountId);
  if (!account) return null;

  const { userId } = portfolio;
  if (await isBaseCurrencyChangeLocked({ userId })) return account.currentBalance;

  let refValue = Money.zero();
  let baseCurrencyCode = account.currencyCode;
  if (!portfolio.deletedAt) {
    const summary = await getPortfolioSummary({ userId, portfolioId });
    refValue = Money.fromDecimal(summary.totalPortfolioValueInBaseCurrency);
    baseCurrencyCode = summary.baseCurrencyCode;
  }

  const now = new Date();
  let value = refValue;
  if (account.currencyCode !== baseCurrencyCode && !refValue.isZero()) {
    const { rate } = await userExchangeRateService.getExchangeRate({
      userId,
      date: now,
      baseCode: baseCurrencyCode,
      quoteCode: account.currencyCode,
    });
    value = calculateRefAmountFromParams({ amount: refValue, rate, ...INVESTMENT_CONVERSION_DECIMALS });
  }
  value = await roundToCurrency({ money: value, userId, currencyCode: account.currencyCode, mode: 'half-up' });

  await account.update({ currentBalance: value, refCurrentBalance: refValue });
  await Balances.updateAccountBalance({ accountId: account.id, date: now, refBalance: refValue });

  return value;
};

export const syncPortfolioAccountBalance = withTransaction(syncPortfolioAccountBalanceImpl);

/** For a sweep over accounts: the account of a portfolio is re-valued from the portfolio, not re-converted. */
export const syncPortfolioAccountBalanceByAccountId = async ({ accountId }: { accountId: string }) => {
  const portfolio = await Portfolios.findOne({ where: { accountId }, attributes: ['id'], paranoid: false });
  if (portfolio) await syncPortfolioAccountBalance({ portfolioId: portfolio.id });
};

/**
 * After a price update: syncs every portfolio that holds one of the securities. A portfolio in the trash
 * is left out (the holdings query only sees live portfolios), and its account stays at zero.
 */
export const syncPortfolioAccountsHoldingSecurities = async ({ securityIds }: { securityIds: string[] }) => {
  if (securityIds.length === 0) return;

  const holdings = await Holdings.findAll({
    where: { securityId: { [Op.in]: securityIds }, excluded: false },
    attributes: ['portfolioId'],
    include: [{ model: Portfolios, required: true, attributes: [] }],
    group: ['Holdings.portfolioId'],
    raw: true,
  });

  // ceiling: one portfolio at a time, each with its own summary. Upgrade trigger: when a price sync takes
  // noticeably longer for it, batch the holdings values across portfolios.
  for (const { portfolioId } of holdings) {
    await syncPortfolioAccountBalanceAfterWrite({ portfolioId });
  }
};

/**
 * The sync as a side effect of another write (a trade, a deposit, a price update): the write that
 * triggered it is what the user asked for, so a failed sync is logged and does not undo it. The next
 * change to the portfolio syncs again.
 */
export const syncPortfolioAccountBalanceAfterWrite = async ({ portfolioId }: { portfolioId: string }) => {
  try {
    await syncPortfolioAccountBalance({ portfolioId });
  } catch (error) {
    logger.error('Failed to sync the account balance of a portfolio', { portfolioId, error });
  }
};
