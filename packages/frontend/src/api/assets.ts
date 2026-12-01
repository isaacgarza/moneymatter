import { api } from '@/api/_api';
import type { AccountModel, RealEstateCategory, RecordId } from '@bt/shared/types';

export interface AssetModel {
  id: RecordId;
  accountId: RecordId;
  userId: number;
  category: RealEstateCategory;
  address: string | null;
  /** Decimal amount in the asset's currency. */
  purchasePrice: number;
  purchaseDate: string;
  /** Decimal amount in the asset's currency; null while the cost basis is the purchase price. */
  costBasis: number | null;
  /** yyyy-MM-dd; set once the property is sold, with the three amounts below. */
  soldDate: string | null;
  salePrice: number | null;
  sellingCosts: number | null;
  /** Sale price less selling costs less the cost basis. */
  realizedGain: number | null;
  /** Decimal amount of the latest valuation; null while the value is still the purchase price. */
  valueAnchor: number | null;
  valueAnchorDate: string | null;
  createdAt: string;
  updatedAt: string;
  account: AccountModel | null;
}

interface CreateAssetPayload {
  category: RealEstateCategory;
  name: string;
  currencyCode: string;
  purchasePrice: number;
  purchaseDate: string;
  address?: string | null;
}

interface UpdateAssetPayload {
  name?: string;
  address?: string | null;
  /** Null puts the cost basis back to the purchase price. */
  costBasis?: number | null;
}

interface SellAssetPayload {
  /** yyyy-MM-dd */
  soldDate: string;
  salePrice: number;
  sellingCosts?: number;
}

export const sellAsset = async ({
  accountId,
  payload,
}: {
  accountId: string;
  payload: SellAssetPayload;
}): Promise<AssetModel> => {
  return api.post(`/assets/${accountId}/sell`, payload);
};

export const unsellAsset = async ({ accountId }: { accountId: string }): Promise<AssetModel> => {
  return api.delete(`/assets/${accountId}/sale`);
};

export interface AssetOwnershipSummary {
  /** The property's currency; every amount below is in it. */
  currencyCode: string;
  yearlyCost: number;
  yearlyRent: number;
  /** Rent actually linked to the property's income subscriptions so far this calendar year. */
  receivedThisYear: number;
  netPerYear: number;
  /** Percent of the current value; null while the property has none (sold). */
  grossYieldPct: number | null;
  costPct: number | null;
  netYieldPct: number | null;
}

export const getAssetOwnershipSummary = async ({
  accountId,
}: {
  accountId: string;
}): Promise<AssetOwnershipSummary> => {
  return api.get(`/assets/${accountId}/ownership-summary`);
};

export const getAssetByAccountId = async ({ accountId }: { accountId: string }): Promise<AssetModel> => {
  return api.get(`/assets/${accountId}`);
};

export const createAsset = async (payload: CreateAssetPayload): Promise<AssetModel> => {
  return api.post('/assets', payload);
};

export const updateAsset = async ({
  accountId,
  payload,
}: {
  accountId: string;
  payload: UpdateAssetPayload;
}): Promise<AssetModel> => {
  return api.patch(`/assets/${accountId}`, payload);
};
