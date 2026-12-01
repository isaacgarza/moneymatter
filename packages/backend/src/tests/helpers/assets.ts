import { type ACCOUNT_VALUATION_SOURCES, asDecimal, type RealEstateCategory } from '@bt/shared/types';
import type { AssetApiResponse } from '@root/serializers/assets.serializer';

import { balanceAdjustment } from './account';
import { makeRequest } from './common';

interface CreateAssetPayload {
  category: RealEstateCategory;
  name: string;
  currencyCode: string;
  purchasePrice: number;
  purchaseDate: string;
  address?: string | null;
  /** Fields a category does not accept, to test that they are refused. */
  [extra: string]: unknown;
}

interface UpdateAssetPayload {
  name?: string;
  address?: string | null;
  [extra: string]: unknown;
}

export async function createAsset<R extends boolean | undefined = undefined>({
  raw,
  ...payload
}: CreateAssetPayload & { raw?: R }) {
  return makeRequest<AssetApiResponse, R>({ method: 'post', url: '/assets', payload, raw });
}

export async function getAsset<R extends boolean | undefined = undefined>({
  accountId,
  raw,
}: {
  accountId: string;
  raw?: R;
}) {
  return makeRequest<AssetApiResponse, R>({ method: 'get', url: `/assets/${accountId}`, raw });
}

export interface AssetOwnershipSummary {
  currencyCode: string;
  yearlyCost: number;
  yearlyRent: number;
  receivedThisYear: number;
  netPerYear: number;
  grossYieldPct: number | null;
  costPct: number | null;
  netYieldPct: number | null;
}

export async function getAssetOwnershipSummary<R extends boolean | undefined = undefined>({
  accountId,
  raw,
}: {
  accountId: string;
  raw?: R;
}) {
  return makeRequest<AssetOwnershipSummary, R>({
    method: 'get',
    url: `/assets/${accountId}/ownership-summary`,
    raw,
  });
}

export async function updateAsset<R extends boolean | undefined = undefined>({
  accountId,
  raw,
  ...payload
}: UpdateAssetPayload & { accountId: string; raw?: R }) {
  return makeRequest<AssetApiResponse, R>({ method: 'patch', url: `/assets/${accountId}`, payload, raw });
}

export async function sellAsset<R extends boolean | undefined = undefined>({
  accountId,
  raw,
  ...payload
}: {
  accountId: string;
  soldDate: string;
  salePrice: number;
  sellingCosts?: number;
  raw?: R;
}) {
  return makeRequest<AssetApiResponse, R>({ method: 'post', url: `/assets/${accountId}/sell`, payload, raw });
}

export async function unsellAsset<R extends boolean | undefined = undefined>({
  accountId,
  raw,
}: {
  accountId: string;
  raw?: R;
}) {
  return makeRequest<AssetApiResponse, R>({ method: 'delete', url: `/assets/${accountId}/sale`, raw });
}

/** An asset's value on a date is a valuation: a balance adjustment on its account writes one. */
export async function setAssetValue({
  accountId,
  value,
  time,
  note,
  source,
}: {
  accountId: string;
  value: number;
  time?: Date;
  note?: string;
  source?: ACCOUNT_VALUATION_SOURCES;
}) {
  return balanceAdjustment({
    id: accountId,
    payload: { targetBalance: asDecimal(value), note, time: time?.toISOString(), source },
    raw: true,
  });
}
