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
