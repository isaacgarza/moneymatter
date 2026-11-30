import { roundToCurrency } from '@common/lib/currency-precision';
import { Money } from '@common/types/money';
import { NotFoundError } from '@js/errors';
import { logger } from '@js/utils';
import AccountValuations from '@models/account-valuations.model';
import Accounts from '@models/accounts.model';
import AssetDetails from '@models/asset-details.model';
import Balances from '@models/balances.model';
import VehicleDetails from '@models/vehicle-details.model';
import { latestValuationOnOrBefore } from '@services/account-valuations/latest-valuation';
import { calculateRefAmount } from '@services/calculate-ref-amount.service';
import { withTransaction } from '@services/common/with-transaction';
import { isBaseCurrencyChangeLocked } from '@services/currencies/base-currency-lock';
import { getAccessibleAccountIdsForUser } from '@services/sharing/auth/get-accessible-account-ids.service';
import { format, parseISO } from 'date-fns';

import { computeVehicleValue } from './compute-vehicle-value';
import { VEHICLE_JOIN } from './helpers';
import { vehicleOf } from './vehicle-of';

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface RefreshSingleParams {
  vehicleId: string;
  force?: boolean;
  asOf?: Date;
}

interface RefreshSingleResult {
  value: Money;
  refValue: Money;
  refreshed: boolean;
}

/**
 * Recompute the depreciated value of a vehicle if its cache is stale, and persist
 * the result on the underlying Account row + today's Balances row.
 *
 * Lazy by design — no background cron. Callers (account list, vehicle detail,
 * stats) invoke this; if `valueLastComputedAt` is within 7 days, this returns
 * the cached value cheaply. When `force = true` (e.g. after changing the curve
 * preset), bypasses the cache.
 */
const refreshVehicleValueIfStaleImpl = async ({
  vehicleId,
  force = false,
  asOf,
}: RefreshSingleParams): Promise<RefreshSingleResult> => {
  const asset = await AssetDetails.findByPk(vehicleId, { include: [VEHICLE_JOIN, { model: Accounts }] });

  if (!asset) {
    throw new NotFoundError({ message: 'Vehicle not found' });
  }

  const vehicle = vehicleOf(asset);
  const account = asset.account;
  const now = asOf ?? new Date();

  // While a base-currency recalculation holds the user's lock it is rewriting
  // every ref* amount; recomputing and persisting a fresh refValue here (this
  // fires from GET /vehicles/:id and GET /accounts, including the force-refresh
  // detail read) would race that migration. Serve the stored value untouched,
  // exactly like a cache hit — the next lazy read after the lock clears refreshes.
  if (await isBaseCurrencyChangeLocked({ userId: asset.userId })) {
    return {
      value: account.currentBalance,
      refValue: account.refCurrentBalance,
      refreshed: false,
    };
  }

  const cacheValid =
    !force &&
    vehicle.valueLastComputedAt !== null &&
    now.getTime() - new Date(vehicle.valueLastComputedAt).getTime() < CACHE_TTL_MS;

  if (cacheValid) {
    return {
      value: account.currentBalance,
      refValue: account.refCurrentBalance,
      refreshed: false,
    };
  }

  // Depreciation starts from the latest valuation that already holds today; with none, the purchase.
  const valuation = latestValuationOnOrBefore({
    valuations: await AccountValuations.findAll({ where: { accountId: asset.accountId } }),
    asOf: format(now, 'yyyy-MM-dd'),
  });
  const anchorValue = valuation ? valuation.value : asset.purchasePrice;
  const anchorDate = parseISO(valuation ? valuation.date : asset.purchaseDate);

  const newValue = await roundToCurrency({
    money: computeVehicleValue({
      anchorValue,
      anchorDate,
      asOf: now,
      vehicleClass: vehicle.vehicleClass,
      preset: vehicle.depreciationPreset,
      customAnnualRatePct: vehicle.customAnnualRatePct ? Number(vehicle.customAnnualRatePct) : null,
      salvageFloorPct: Number(vehicle.salvageFloorPct),
    }),
    userId: asset.userId,
    currencyCode: account.currencyCode,
    mode: 'half-up',
  });

  const newRefValue = await calculateRefAmount({
    userId: asset.userId,
    definitionOwnerUserId: asset.userId,
    amount: newValue,
    baseCode: account.currencyCode,
    date: now,
  });

  await account.update({
    currentBalance: newValue,
    refCurrentBalance: newRefValue,
  });

  await Balances.updateAccountBalance({
    accountId: account.id,
    date: now,
    refBalance: newRefValue,
  });

  await vehicle.update({ valueLastComputedAt: now });

  return { value: newValue, refValue: newRefValue, refreshed: true };
};

export const refreshVehicleValueIfStale = withTransaction(refreshVehicleValueIfStaleImpl);

interface RefreshBulkParams {
  userId: number;
  force?: boolean;
  asOf?: Date;
}

/**
 * Bulk variant — refresh every vehicle for a user that is over the 7-day TTL.
 * Called from the accounts list endpoint so values are fresh in the response.
 *
 * Each per-vehicle refresh runs in its own transaction (via the wrapped
 * `refreshVehicleValueIfStale`) so a failure on one doesn't roll back the
 * successful refreshes that came before it. Errors are logged but not thrown —
 * the caller's response succeeds with whatever values were freshable.
 */
export const refreshStaleVehicleValuesForUser = async ({
  userId,
  force = false,
  asOf,
}: RefreshBulkParams): Promise<{ refreshedCount: number }> => {
  // Skip the whole bulk refresh while a base-currency recalculation holds the
  // user's lock; the accounts list serves the stored values and the next read
  // after the lock clears refreshes them.
  if (await isBaseCurrencyChangeLocked({ userId })) {
    return { refreshedCount: 0 };
  }

  const vehicles = await VehicleDetails.findAll({
    include: [
      {
        model: AssetDetails,
        attributes: ['id'],
        required: true,
        where: { accountId: await getAccessibleAccountIdsForUser({ userId }) },
      },
    ],
    attributes: ['assetDetailsId', 'valueLastComputedAt'],
  });

  if (!vehicles.length) {
    return { refreshedCount: 0 };
  }

  const now = asOf ?? new Date();
  let refreshedCount = 0;

  for (const vehicle of vehicles) {
    const cacheValid =
      !force &&
      vehicle.valueLastComputedAt !== null &&
      now.getTime() - new Date(vehicle.valueLastComputedAt).getTime() < CACHE_TTL_MS;

    if (cacheValid) continue;

    try {
      await refreshVehicleValueIfStale({ vehicleId: vehicle.assetDetailsId, force, asOf });
      refreshedCount += 1;
    } catch (err) {
      logger.warn(`Failed to refresh vehicle value during bulk refresh`, {
        userId,
        vehicleId: vehicle.assetDetailsId,
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { refreshedCount };
};
