import { roundToCurrency } from '@common/lib/currency-precision';
import { Money } from '@common/types/money';
import AccountValuations from '@models/account-valuations.model';
import Accounts from '@models/accounts.model';
import AssetDetails from '@models/asset-details.model';
import Balances from '@models/balances.model';
import { latestValuationOnOrBefore } from '@services/account-valuations/latest-valuation';
import { calculateRefAmount } from '@services/calculate-ref-amount.service';
import { withTransaction } from '@services/common/with-transaction';
import { isBaseCurrencyChangeLocked } from '@services/currencies/base-currency-lock';
import { format } from 'date-fns';

/**
 * Sets the account balance of an asset valued by its log alone to what the log says today: the
 * latest valuation dated on or before today, or the purchase price while there is none. Nothing is
 * assumed between entries, so the value changes only when an entry does. Returns the balance.
 *
 * While a base-currency recalculation holds the user's lock it is rewriting every ref* amount, so
 * the stored balance is returned untouched; the next refresh after the lock clears applies the log.
 */
const refreshLogValuedAssetImpl = async ({
  accountId,
  asOf,
}: {
  accountId: string;
  asOf?: Date;
}): Promise<Money | null> => {
  const asset = await AssetDetails.findOne({ where: { accountId }, include: [{ model: Accounts }] });
  if (!asset) return null;

  const account = asset.account;
  if (await isBaseCurrencyChangeLocked({ userId: asset.userId })) return account.currentBalance;

  const now = asOf ?? new Date();
  const valuation = latestValuationOnOrBefore({
    valuations: await AccountValuations.findAll({ where: { accountId } }),
    asOf: format(now, 'yyyy-MM-dd'),
  });

  const value = await roundToCurrency({
    money: valuation ? valuation.value : asset.purchasePrice,
    userId: asset.userId,
    currencyCode: account.currencyCode,
    mode: 'half-up',
  });
  const refValue = await calculateRefAmount({
    userId: asset.userId,
    definitionOwnerUserId: asset.userId,
    amount: value,
    baseCode: account.currencyCode,
    date: now,
  });

  await account.update({ currentBalance: value, refCurrentBalance: refValue });
  await Balances.updateAccountBalance({ accountId: account.id, date: now, refBalance: refValue });

  return value;
};

export const refreshLogValuedAsset = withTransaction(refreshLogValuedAssetImpl);
