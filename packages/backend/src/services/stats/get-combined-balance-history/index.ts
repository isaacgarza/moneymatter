import { getAccountCategoriesOfKind } from '@bt/shared/types';
import Accounts from '@models/accounts.model';
import UsersCurrencies from '@models/users-currencies.model';
import { withTransaction } from '@services/common/with-transaction';
import { calculateVehiclesBalanceHistory } from '@services/stats/calculate-vehicles-balance-history';
import { calculateVentureBalanceHistory } from '@services/stats/calculate-venture-balance-history';
import { getAggregatedBalanceHistory } from '@services/stats/get-balance-history';
import { getCreditLimitAdjustment } from '@services/stats/get-credit-limit-adjustment';
import { getLoanOpeningMinorByAccount } from '@services/stats/loan-opening-balances';
import { eachDayOfInterval, format, parseISO } from 'date-fns';
import { Op } from 'sequelize';

import { calculatePortfolioValueByDate } from '../get-net-worth-history/portfolio-value';
import { resolveOldestEventDate } from './date-range';
import type { CombinedBalanceHistoryItem } from './types';

export type { CombinedBalanceHistoryItem } from './types';

/**
 * Daily balance snapshots (accounts, portfolios, ventures, vehicles, total)
 * for a user within an inclusive `yyyy-MM-dd` date range. Portfolio values
 * are replayed from transaction history against daily prices. When `from` is
 * omitted the window extends back to the oldest recorded event
 * (`resolveOldestEventDate`).
 */
export const getCombinedBalanceHistory = async ({
  userId,
  from,
  to,
  includeCreditLimit = false,
  decimals,
}: {
  userId: number;
  from?: string;
  to?: string;
  includeCreditLimit?: boolean;
  /** Decimals of the base currency: the minor-unit scale every series is summed at. */
  decimals: number;
}): Promise<CombinedBalanceHistoryItem[]> => {
  try {
    const maxDate = to || format(new Date(), 'yyyy-MM-dd');
    const minDate = from ?? (await resolveOldestEventDate({ userId, fallback: maxDate }));

    const uniqueDates = eachDayOfInterval({
      start: parseISO(minDate),
      end: parseISO(maxDate),
    }).map((date) => format(date, 'yyyy-MM-dd'));

    // One read transaction pins a single Postgres connection for the whole
    // parallel fan-out below (cls-hooked propagates it into every branch, so
    // the sub-calculators' queries queue on that one connection). The branches
    // are all cheap index scans, so serializing them costs little — while one
    // connection per branch would let a burst of dashboard loads exhaust the
    // pool's warm connections and pay slow physical `pg.connect` + session
    // setup in the middle of the request.
    const [
      accountsBalanceHistory,
      loansBalanceHistory,
      vehicleValuesByDate,
      portfolioValuesByDate,
      ventureValuesByDate,
      creditLimitSum,
    ] = await withTransaction(async () => {
      // Shared by every sub-calculator that converts to base currency — fetch once.
      const userBaseCurrencyPromise = UsersCurrencies.findOne({
        where: { userId, isDefaultCurrency: true },
        raw: true,
        attributes: ['currencyCode'],
      }) as Promise<Pick<UsersCurrencies, 'currencyCode'> | null>;

      // Split accounts/vehicles/loans into separate filtered aggregations so each
      // keeps its own forward-fill partition (otherwise vehicle/loan anchor dates
      // would forward-fill into the cash-accounts series).
      return Promise.all([
        getAggregatedBalanceHistory({
          userId,
          accountScope: 'owned',
          from: minDate,
          to: maxDate,
          categoryFilter: { exclude: [...getAccountCategoriesOfKind('asset'), ...getAccountCategoriesOfKind('loan')] },
          decimals,
        }),
        (async () => {
          // Back-fill each loan's pre-anchor days from its opening balance
          // (`refInitialBalance` — the outstanding as-of the anchor date) rather than
          // from the anchor-day Balances row. A payment only ever writes
          // `currentBalance`, so the opening is immutable; this stops a payoff dated
          // on the anchor day (which folds the anchor row toward zero) from
          // retroactively rewriting the loan balance shown on earlier days.
          const loanAccounts = await Accounts.findAll({
            where: {
              userId,
              accountCategory: { [Op.in]: getAccountCategoriesOfKind('loan') },
              excludeFromStats: false,
            },
            attributes: ['id', 'accountCategory', 'refInitialBalance'],
          });
          const openingMinorByAccount = await getLoanOpeningMinorByAccount({
            userId,
            accounts: loanAccounts,
            decimals,
          });

          return getAggregatedBalanceHistory({
            userId,
            accountScope: 'owned',
            from: minDate,
            to: maxDate,
            categoryFilter: { only: getAccountCategoriesOfKind('loan') },
            openingMinorByAccount,
            decimals,
          });
        })(),
        calculateVehiclesBalanceHistory({ userId, maxDate, uniqueDates, userBaseCurrencyPromise, decimals }),
        // Every day is a snapshot day, so the sparse and dense date sets coincide.
        calculatePortfolioValueByDate({
          userId,
          snapshotDates: uniqueDates,
          denseDates: uniqueDates,
          userBaseCurrencyPromise,
          decimals,
        }).then((valuation) => valuation.valuesByDate),
        calculateVentureBalanceHistory({ userId, minDate, maxDate, uniqueDates, userBaseCurrencyPromise, decimals }),
        includeCreditLimit ? getCreditLimitAdjustment({ userId, accountScope: 'owned', decimals }) : Promise.resolve(0),
      ]);
    })();

    if (
      (!accountsBalanceHistory || accountsBalanceHistory.length === 0) &&
      (!loansBalanceHistory || loansBalanceHistory.length === 0) &&
      (!vehicleValuesByDate || vehicleValuesByDate.size === 0) &&
      (!portfolioValuesByDate || portfolioValuesByDate.size === 0) &&
      (!ventureValuesByDate || ventureValuesByDate.size === 0)
    ) {
      return [];
    }

    // Build Maps for O(1) lookup instead of O(n) find on each merge cell.
    const accountsBalanceByDate = new Map<string, number>();
    for (const item of accountsBalanceHistory) {
      accountsBalanceByDate.set(item.date, item.amount);
    }

    const loansBalanceByDate = new Map<string, number>();
    for (const item of loansBalanceHistory) {
      loansBalanceByDate.set(item.date, item.amount);
    }

    const combinedHistory: CombinedBalanceHistoryItem[] = uniqueDates.map((dateStr) => {
      const accountsBalance = (accountsBalanceByDate.get(dateStr) ?? 0) - creditLimitSum;
      const vehiclesBalance = vehicleValuesByDate?.get(dateStr) ?? 0;
      const portfoliosBalance = portfolioValuesByDate?.get(dateStr) ?? 0;
      const venturesBalance = ventureValuesByDate?.get(dateStr) ?? 0;
      const loansBalance = loansBalanceByDate.get(dateStr) ?? 0;

      return {
        date: dateStr,
        accountsBalance,
        portfoliosBalance,
        venturesBalance,
        vehiclesBalance,
        loansBalance,
        totalBalance: accountsBalance + portfoliosBalance + venturesBalance + vehiclesBalance + loansBalance,
      };
    });

    return combinedHistory;
  } catch (err) {
    console.error('Error getting optimized combined balance history:', err);
    throw err;
  }
};
