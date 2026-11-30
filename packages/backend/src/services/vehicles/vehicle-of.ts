import type AssetDetails from '@models/asset-details.model';
import type VehicleDetails from '@models/vehicle-details.model';

/** The vehicle columns of an asset loaded through the vehicle join; throws for one loaded without. */
export const vehicleOf = (asset: AssetDetails): VehicleDetails => {
  if (!asset.vehicle) throw new Error(`Asset ${asset.id} was loaded without its vehicle columns`);
  return asset.vehicle;
};
