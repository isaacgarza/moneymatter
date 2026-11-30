/**
 * Vehicle Serializers
 *
 * Vehicle responses include the underlying Account inline so the frontend has
 * one round-trip to render a vehicle card / detail (name, currency, current
 * value all come from Accounts; metadata + depreciation params come from
 * Vehicles).
 */
import { DEPRECIATION_PRESET, type RecordId, VEHICLE_CLASS } from '@bt/shared/types';
import { moneyToApiDecimal } from '@common/types/money';
import type AssetDetails from '@models/asset-details.model';
import { serializeAccount, type AccountApiResponse } from '@root/serializers/accounts.serializer';
import { latestValuationOnOrBefore } from '@services/account-valuations/latest-valuation';
import { vehicleOf } from '@services/vehicles/vehicle-of';

export interface VehicleApiResponse {
  id: string;
  accountId: RecordId;
  userId: number;
  make: string;
  model: string;
  trim: string | null;
  year: number;
  vehicleClass: VEHICLE_CLASS;
  purchasePrice: number;
  purchaseDate: string;
  valueAnchor: number | null;
  valueAnchorDate: string | null;
  depreciationPreset: DEPRECIATION_PRESET;
  customAnnualRatePct: number | null;
  salvageFloorPct: number;
  currentMileage: number | null;
  valueLastComputedAt: string | null;
  createdAt: string;
  updatedAt: string;
  account: AccountApiResponse | null;
}

/**
 * `valueAnchor` and `valueAnchorDate` are the vehicle's latest valuation (null: the curve starts
 * from the purchase). They are read from the log the vehicle was loaded with, never stored.
 */
export function serializeVehicle(asset: AssetDetails): VehicleApiResponse {
  const vehicle = vehicleOf(asset);
  const anchor = latestValuationOnOrBefore({ valuations: asset.valuations ?? [] });

  return {
    id: asset.id,
    accountId: asset.accountId,
    userId: asset.userId,
    make: vehicle.make,
    model: vehicle.model,
    trim: vehicle.trim,
    year: vehicle.year,
    vehicleClass: vehicle.vehicleClass,
    purchasePrice: moneyToApiDecimal(asset.purchasePrice),
    purchaseDate: asset.purchaseDate,
    valueAnchor: anchor ? moneyToApiDecimal(anchor.value) : null,
    valueAnchorDate: anchor ? anchor.date : null,
    depreciationPreset: vehicle.depreciationPreset,
    customAnnualRatePct: vehicle.customAnnualRatePct ? Number(vehicle.customAnnualRatePct) : null,
    salvageFloorPct: Number(vehicle.salvageFloorPct),
    currentMileage: vehicle.currentMileage,
    valueLastComputedAt: vehicle.valueLastComputedAt ? vehicle.valueLastComputedAt.toISOString() : null,
    createdAt: asset.createdAt.toISOString(),
    updatedAt: asset.updatedAt.toISOString(),
    account: asset.account ? serializeAccount(asset.account) : null,
  };
}

export function serializeVehicles(vehicles: AssetDetails[]): VehicleApiResponse[] {
  return vehicles.map(serializeVehicle);
}
