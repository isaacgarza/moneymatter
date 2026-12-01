import { ACCOUNT_STATUSES, ACCOUNT_VALUATION_SOURCES, SHARE_PERMISSIONS } from '@bt/shared/types';
import { roundToCurrency } from '@common/lib/currency-precision';
import { Money } from '@common/types/money';
import { t } from '@i18n/index';
import { ValidationError } from '@js/errors';
import AccountValuations from '@models/account-valuations.model';
import { setAccountValuation } from '@services/account-valuations/account-valuations.service';
import { latestValuationOnOrBefore } from '@services/account-valuations/latest-valuation';
import { updateAccount } from '@services/accounts.service';
import { withTransaction } from '@services/common/with-transaction';
import { format } from 'date-fns';

import { findOwnedRealEstateOrThrow, findRealEstateOrThrow } from './helpers';
import { refreshLogValuedAsset } from './refresh-asset-value.service';

interface SellAssetParams {
  userId: number;
  accountId: string;
  /** yyyy-MM-dd */
  soldDate: string;
  /** In the account's currency. */
  salePrice: number;
  /** In the account's currency; none when omitted. */
  sellingCosts?: number;
}

/**
 * Records the sale of a real estate asset, for its owner only. The log gets a zero entry from the sale
 * day (so the balance, net worth and history all drop it from then on), the sale details are kept on the
 * asset, and the account is archived. The proceeds are not booked anywhere: an asset account takes no
 * transactions, so the owner records the money in an ordinary account. A loan secured by the asset is
 * left as it is.
 */
const sellAssetImpl = async ({ userId, accountId, soldDate, salePrice, sellingCosts }: SellAssetParams) => {
  const asset = await findOwnedRealEstateOrThrow({ userId, accountId });
  if (asset.soldDate) throw new ValidationError({ message: t({ key: 'assets.alreadySold' }) });

  // The sale must come after everything the log already says, so no entry is left dated after it.
  const latest = latestValuationOnOrBefore({ valuations: asset.valuations ?? [] });
  const earliest = latest && latest.date > asset.purchaseDate ? latest.date : asset.purchaseDate;
  if (soldDate < earliest || soldDate > format(new Date(), 'yyyy-MM-dd')) {
    throw new ValidationError({ message: t({ key: 'assets.saleDateOutOfRange' }) });
  }

  const currencyCode = asset.account.currencyCode;
  const round = (amount: number) =>
    roundToCurrency({ money: Money.fromDecimal(amount), userId, currencyCode, mode: 'half-up' });

  await setAccountValuation({
    account: asset.account,
    date: soldDate,
    value: Money.zero(),
    source: ACCOUNT_VALUATION_SOURCES.sale,
  });
  await asset.update({ soldDate, salePrice: await round(salePrice), sellingCosts: await round(sellingCosts ?? 0) });
  await updateAccount({ id: accountId, userId, status: ACCOUNT_STATUSES.archived });

  return findRealEstateOrThrow({ userId, accountId, permission: SHARE_PERMISSIONS.read });
};

/**
 * Undoes a sale: the sale entry leaves the log, the sale details are cleared, the account is active
 * again and its value is the log's value for today. A valuation the sale entry replaced on the same
 * day is not restored.
 */
const unsellAssetImpl = async ({ userId, accountId }: { userId: number; accountId: string }) => {
  const asset = await findOwnedRealEstateOrThrow({ userId, accountId });
  if (!asset.soldDate) throw new ValidationError({ message: t({ key: 'assets.notSold' }) });

  await AccountValuations.destroy({ where: { accountId, source: ACCOUNT_VALUATION_SOURCES.sale } });
  await asset.update({ soldDate: null, salePrice: null, sellingCosts: null });
  await updateAccount({ id: accountId, userId, status: ACCOUNT_STATUSES.active });
  await refreshLogValuedAsset({ accountId });

  return findRealEstateOrThrow({ userId, accountId, permission: SHARE_PERMISSIONS.read });
};

export const sellAsset = withTransaction(sellAssetImpl);
export const unsellAsset = withTransaction(unsellAssetImpl);
