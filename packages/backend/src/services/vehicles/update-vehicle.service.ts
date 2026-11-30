import { DEPRECIATION_PRESET, VEHICLE_CLASS } from '@bt/shared/types';
import { ValidationError } from '@js/errors';
import Accounts from '@models/accounts.model';
import AssetDetails from '@models/asset-details.model';
import { withTransaction } from '@services/common/with-transaction';

import { findVehicleOrThrow, VEHICLE_RESPONSE_INCLUDE } from './helpers';
import { refreshVehicleValueIfStale } from './refresh-vehicle-value.service';
import { vehicleOf } from './vehicle-of';

interface UpdateVehicleParams {
  userId: number;
  vehicleId: string;
  name?: string;
  make?: string;
  model?: string;
  trim?: string | null;
  year?: number;
  vehicleClass?: VEHICLE_CLASS;
  depreciationPreset?: DEPRECIATION_PRESET;
  customAnnualRatePct?: number | null;
  salvageFloorPct?: number;
  currentMileage?: number | null;
}

const updateVehicleImpl = async (params: UpdateVehicleParams) => {
  const { userId, vehicleId, name, ...rest } = params;

  const asset = await findVehicleOrThrow({ vehicleId, userId });
  const vehicle = vehicleOf(asset);

  const currentCustomRate = vehicle.customAnnualRatePct ? Number(vehicle.customAnnualRatePct) : null;
  const currentSalvageFloor = Number(vehicle.salvageFloorPct);
  const curveAffectingChange =
    (rest.vehicleClass !== undefined && rest.vehicleClass !== vehicle.vehicleClass) ||
    (rest.depreciationPreset !== undefined && rest.depreciationPreset !== vehicle.depreciationPreset) ||
    (rest.customAnnualRatePct !== undefined && rest.customAnnualRatePct !== currentCustomRate) ||
    (rest.salvageFloorPct !== undefined && rest.salvageFloorPct !== currentSalvageFloor);

  // If the user switched to custom preset, an annual rate must be present
  // (either supplied in this update or already stored).
  const resolvedPreset = rest.depreciationPreset ?? vehicle.depreciationPreset;
  const resolvedCustomRate =
    rest.customAnnualRatePct !== undefined
      ? rest.customAnnualRatePct
      : vehicle.customAnnualRatePct
        ? Number(vehicle.customAnnualRatePct)
        : null;

  if (resolvedPreset === DEPRECIATION_PRESET.custom && resolvedCustomRate == null) {
    throw new ValidationError({
      message: 'customAnnualRatePct is required when depreciationPreset = custom',
    });
  }

  await vehicle.update(rest);

  if (name !== undefined) {
    await Accounts.update({ name }, { where: { id: asset.accountId, userId } });
  }

  if (curveAffectingChange) {
    await refreshVehicleValueIfStale({ vehicleId, force: true });
  }

  return AssetDetails.findByPk(vehicleId, {
    include: VEHICLE_RESPONSE_INCLUDE,
  });
};

export const updateVehicle = withTransaction(updateVehicleImpl);
