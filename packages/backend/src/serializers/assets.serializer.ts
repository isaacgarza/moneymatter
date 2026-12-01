/**
 * Asset Serializers
 *
 * A real estate response carries its account inline, so the account page renders from one request.
 * `valueAnchor` and `valueAnchorDate` are the latest valuation (null: the value is still the purchase
 * price); they are read from the log the asset was loaded with, never stored.
 */
import { type RealEstateCategory, type RecordId } from '@bt/shared/types';
import { Money, moneyToApiDecimal, moneyToApiDecimalOrNull } from '@common/types/money';
import type AssetDetails from '@models/asset-details.model';
import { serializeAccount, type AccountApiResponse } from '@root/serializers/accounts.serializer';
import { latestValuationOnOrBefore } from '@services/account-valuations/latest-valuation';

export interface AssetApiResponse {
  id: string;
  accountId: RecordId;
  userId: number;
  category: RealEstateCategory;
  address: string | null;
  purchasePrice: number;
  purchaseDate: string;
  /** Null: the cost basis is the purchase price. */
  costBasis: number | null;
  /** Set once the property is sold; the rest of the sale is null while it is owned. */
  soldDate: string | null;
  salePrice: number | null;
  sellingCosts: number | null;
  /** Sale price less selling costs less the cost basis; null while owned. */
  realizedGain: number | null;
  valueAnchor: number | null;
  valueAnchorDate: string | null;
  createdAt: string;
  updatedAt: string;
  account: AccountApiResponse | null;
}

export function serializeAsset(asset: AssetDetails): AssetApiResponse {
  const anchor = latestValuationOnOrBefore({ valuations: asset.valuations ?? [] });

  return {
    id: asset.id,
    accountId: asset.accountId,
    userId: asset.userId,
    category: asset.account.accountCategory as RealEstateCategory,
    address: asset.address,
    purchasePrice: moneyToApiDecimal(asset.purchasePrice),
    purchaseDate: asset.purchaseDate,
    costBasis: moneyToApiDecimalOrNull(asset.costBasis),
    soldDate: asset.soldDate,
    salePrice: moneyToApiDecimalOrNull(asset.salePrice),
    sellingCosts: moneyToApiDecimalOrNull(asset.sellingCosts),
    realizedGain: asset.salePrice
      ? moneyToApiDecimal(
          asset.salePrice.subtract(asset.sellingCosts ?? Money.zero()).subtract(asset.costBasis ?? asset.purchasePrice),
        )
      : null,
    valueAnchor: anchor ? moneyToApiDecimal(anchor.value) : null,
    valueAnchorDate: anchor ? anchor.date : null,
    createdAt: asset.createdAt.toISOString(),
    updatedAt: asset.updatedAt.toISOString(),
    account: asset.account ? serializeAccount(asset.account) : null,
  };
}
