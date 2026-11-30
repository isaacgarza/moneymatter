import { findOrThrowNotFound } from '@common/utils/find-or-throw-not-found';
import { t } from '@i18n/index';
import AccountValuations from '@models/account-valuations.model';
import Accounts from '@models/accounts.model';
import AssetDetails from '@models/asset-details.model';
import VehicleDetails from '@models/vehicle-details.model';
import { type FindOptions } from 'sequelize';

/**
 * Restricts a query on `AssetDetails` to vehicles and loads their vehicle columns. It is an inner
 * join, so an asset of another subtype never reaches vehicle code.
 */
export const VEHICLE_JOIN = { model: VehicleDetails, as: 'vehicle', required: true };

/**
 * What a vehicle response needs: the vehicle columns, the account, and the valuation log whose
 * latest entry is the depreciation anchor the serializer reports.
 */
export const VEHICLE_RESPONSE_INCLUDE = [
  VEHICLE_JOIN,
  { model: Accounts },
  { model: AccountValuations, as: 'valuations' },
];

/**
 * Load a user's vehicle by id, throwing NotFoundError when it does not exist or
 * belongs to another user. The `where` clause is fixed to scope by owner; extra
 * find options (e.g. `attributes` to narrow the columns loaded) pass through.
 */
export const findVehicleOrThrow = async ({
  vehicleId,
  userId,
  ...options
}: { vehicleId: string; userId: number } & Omit<FindOptions<AssetDetails>, 'where'>) => {
  return findOrThrowNotFound({
    query: AssetDetails.findOne({ where: { id: vehicleId, userId }, include: [VEHICLE_JOIN], ...options }),
    message: t({ key: 'vehicles.notFound' }),
  });
};
