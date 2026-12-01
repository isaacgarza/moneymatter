import type { DEPRECIATION_PRESET, VEHICLE_CLASS } from '@bt/shared/types';
import type { Money } from '@common/types/money';
import type VehicleDetails from '@models/vehicle-details.model';
import { latestValuationOnOrBefore } from '@services/account-valuations/latest-valuation';
import { computeVehicleValue } from '@services/vehicles/compute-vehicle-value';
import { format, parseISO } from 'date-fns';

/** How a vehicle loses value between valuations; an asset valued by its log alone has none. */
export interface AssetValueCurve {
  vehicleClass: VEHICLE_CLASS;
  preset: DEPRECIATION_PRESET;
  customAnnualRatePct: number | null;
  salvageFloorPct: number;
}

export const toAssetValueCurve = (vehicle: VehicleDetails): AssetValueCurve => ({
  vehicleClass: vehicle.vehicleClass,
  preset: vehicle.depreciationPreset,
  customAnnualRatePct: vehicle.customAnnualRatePct ? Number(vehicle.customAnnualRatePct) : null,
  salvageFloorPct: Number(vehicle.salvageFloorPct),
});

interface ComputeAssetValueParams {
  purchasePrice: Money;
  /** yyyy-MM-dd */
  purchaseDate: string;
  /** Absolute values the user stated, in any order; each is dated yyyy-MM-dd. */
  valuations: readonly { date: string; value: Money }[];
  /** Null for an asset worth what its log says between entries. */
  curve: AssetValueCurve | null;
  asOf: Date;
}

/**
 * What an asset is worth on a day, in its own currency and unrounded. The one owner of the rule every
 * value path shares: the purchase is the first point of the log, the latest point dated on or before the
 * day is the anchor (a valuation on the purchase day replaces the purchase), and a vehicle depreciates
 * from that anchor along its curve while anything else stays at it. A day before the purchase falls back
 * to the purchase price. Callers round to the currency and decide what a day before the purchase means
 * for them; this does not.
 */
export const computeAssetValue = ({
  purchasePrice,
  purchaseDate,
  valuations,
  curve,
  asOf,
}: ComputeAssetValueParams): Money => {
  const purchase = { date: purchaseDate, value: purchasePrice };
  const anchor =
    latestValuationOnOrBefore({ valuations: [purchase, ...valuations], asOf: format(asOf, 'yyyy-MM-dd') }) ?? purchase;

  if (!curve) return anchor.value;

  return computeVehicleValue({
    anchorValue: anchor.value,
    anchorDate: parseISO(anchor.date),
    asOf,
    vehicleClass: curve.vehicleClass,
    preset: curve.preset,
    customAnnualRatePct: curve.customAnnualRatePct,
    salvageFloorPct: curve.salvageFloorPct,
  });
};
