import { RESOURCE_TYPES, SHARE_PERMISSIONS, type SharePermission, isRealEstateCategory } from '@bt/shared/types';
import { t } from '@i18n/index';
import { NotFoundError } from '@js/errors';
import AccountValuations from '@models/account-valuations.model';
import Accounts from '@models/accounts.model';
import AssetDetails from '@models/asset-details.model';
import { canUserAccessResource } from '@services/sharing/auth/can-user-access-resource.service';

/** What an asset response needs: the account and the valuation log whose latest entry is the current value. */
export const ASSET_RESPONSE_INCLUDE = [{ model: Accounts }, { model: AccountValuations, as: 'valuations' }];

/**
 * The real estate details of an account the user can reach with `permission`, with the account and its
 * valuation log. Throws not-found for a missing account, one the user cannot reach, and one that is
 * not real estate (a vehicle has its own endpoints).
 */
export const findRealEstateOrThrow = async ({
  userId,
  accountId,
  permission,
}: {
  userId: number;
  accountId: string;
  permission: SharePermission;
}): Promise<AssetDetails> => {
  const notFound = new NotFoundError({ message: t({ key: 'assets.notFound' }) });

  const access = await canUserAccessResource({
    userId,
    resourceType: RESOURCE_TYPES.account,
    resourceId: accountId,
    requiredPermission: permission,
  });
  if (!access.granted) throw notFound;

  const asset = await AssetDetails.findOne({ where: { accountId }, include: ASSET_RESPONSE_INCLUDE });
  if (!asset || !isRealEstateCategory(asset.account?.accountCategory)) throw notFound;

  return asset;
};

/** `findRealEstateOrThrow` for a change only the owner may make: a shared-in account is not found. */
export const findOwnedRealEstateOrThrow = async ({
  userId,
  accountId,
}: {
  userId: number;
  accountId: string;
}): Promise<AssetDetails> => {
  const asset = await findRealEstateOrThrow({ userId, accountId, permission: SHARE_PERMISSIONS.read });
  if (asset.userId !== userId) throw new NotFoundError({ message: t({ key: 'assets.notFound' }) });
  return asset;
};
