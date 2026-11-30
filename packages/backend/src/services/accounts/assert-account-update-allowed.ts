import {
  ACCOUNT_CATEGORIES,
  ACCOUNT_TYPES,
  isAssetCategory,
  type RecordId,
  isPortfolioCategory,
} from '@bt/shared/types';
import { findOrThrowNotFound } from '@common/utils/find-or-throw-not-found';
import { t } from '@i18n/index';
import { ValidationError } from '@js/errors';
import Accounts from '@models/accounts.model';

/**
 * The checks a user-facing account update (the REST route and the MCP tool) makes before it
 * calls `updateAccount`. They live outside `updateAccount` itself because internal callers
 * legitimately write the balance of a bank-connected account (sync) and the category of a
 * vehicle or loan account (their own flows).
 *
 * Resolves the owner's account row, or throws not-found.
 */
export const assertAccountUpdateAllowed = async ({
  userId,
  id,
  accountCategory,
  currentBalance,
  excludeFromStats,
}: {
  userId: number;
  id: RecordId;
  accountCategory?: ACCOUNT_CATEGORIES;
  currentBalance?: number;
  excludeFromStats?: boolean;
}): Promise<Accounts> => {
  const account = await findOrThrowNotFound({
    query: Accounts.findOne({ where: { id, userId } }),
    message: `Account with id "${id}" doesn't exist.`,
  });

  if (account.type !== ACCOUNT_TYPES.system && currentBalance !== undefined) {
    throw new ValidationError({
      message: `'currentBalance' is only allowed to be changed for "${ACCOUNT_TYPES.system}" account type`,
    });
  }

  // The account of a portfolio holds the portfolio's value, which stats already sum from its holdings,
  // so counting the account too would count the portfolio twice.
  if (excludeFromStats === false && isPortfolioCategory(account.accountCategory)) {
    throw new ValidationError({
      message: t({ key: 'accounts.portfolioAccountExcludeFromStatsLocked' }),
    });
  }

  // Flipping accountCategory into or out of an asset category breaks the 1:1 AssetDetails
  // invariant — the row would either point to a missing details record or strand an existing
  // one. Asset accounts are created/destroyed via the /vehicles and /assets endpoints which
  // create/cascade the details; a generic update must not move accounts between categories
  // that own details.
  if (accountCategory !== undefined && accountCategory !== account.accountCategory) {
    if (isPortfolioCategory(accountCategory) || isPortfolioCategory(account.accountCategory)) {
      throw new ValidationError({
        message: `Changing accountCategory into or out of '${ACCOUNT_CATEGORIES.portfolio}' is not supported. Portfolio accounts follow their portfolio.`,
      });
    }
    if (isAssetCategory(accountCategory) || isAssetCategory(account.accountCategory)) {
      throw new ValidationError({
        message: `Changing accountCategory into or out of an asset category ('${account.accountCategory}' to '${accountCategory}') is not supported. Delete and recreate via /vehicles or /assets.`,
      });
    }
  }

  return account;
};
