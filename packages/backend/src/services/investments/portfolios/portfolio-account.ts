import { ACCOUNT_CATEGORIES, ACCOUNT_STATUSES, ACCOUNT_TYPES, type RecordId } from '@bt/shared/types';
import { Money } from '@common/types/money';
import Accounts, { createAccount } from '@models/accounts.model';
import * as UsersCurrencies from '@models/users-currencies.model';

/** The currency of an account no portfolio currency decides: a user with no default currency has none to give. */
const FALLBACK_CURRENCY_CODE = 'USD';

/**
 * Creates the account of a new portfolio, in the currency the portfolio displays (the user's default
 * currency when it has none). The account holds nothing and stays out of stats: the portfolio's value
 * is computed from its holdings and cash, and nothing reads the account's balance.
 */
export const createPortfolioAccount = async ({
  userId,
  name,
  displayCurrencyCode,
}: {
  userId: number;
  name: string;
  displayCurrencyCode: string | null;
}): Promise<RecordId> => {
  const currencyCode =
    displayCurrencyCode ??
    (await UsersCurrencies.getCurrency({ userId, isDefaultCurrency: true }))?.currency.code ??
    FALLBACK_CURRENCY_CODE;
  const zero = Money.zero();

  const account = await createAccount({
    userId,
    name,
    currencyCode,
    accountCategory: ACCOUNT_CATEGORIES.portfolio,
    type: ACCOUNT_TYPES.system,
    excludeFromStats: true,
    initialBalance: zero,
    refInitialBalance: zero,
    creditLimit: zero,
    refCreditLimit: zero,
  });

  return account!.id;
};

export const renamePortfolioAccount = ({ accountId, name }: { accountId: RecordId | null; name: string }) =>
  accountId ? Accounts.update({ name }, { where: { id: accountId } }) : Promise.resolve();

/** A portfolio in the trash has an archived account; restoring the portfolio brings the account back. */
export const setPortfolioAccountStatus = ({
  accountId,
  status,
}: {
  accountId: RecordId | null;
  status: ACCOUNT_STATUSES;
}) => (accountId ? Accounts.update({ status }, { where: { id: accountId } }) : Promise.resolve());

export const deletePortfolioAccount = ({ accountId }: { accountId: RecordId | null }) =>
  accountId ? Accounts.destroy({ where: { id: accountId } }) : Promise.resolve();
