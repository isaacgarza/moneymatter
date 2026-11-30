import { SHARE_PERMISSIONS } from '@bt/shared/types';
import { t } from '@i18n/index';
import { NotFoundError } from '@js/errors';
import Accounts from '@models/accounts.model';
import { withTransaction } from '@services/common/with-transaction';

import { findRealEstateOrThrow } from './helpers';

interface UpdateAssetParams {
  userId: number;
  accountId: string;
  name?: string;
  address?: string | null;
}

/**
 * Changes the name and the descriptive fields of a real estate account, for its owner only (as a
 * vehicle's update is). The price and date are not editable here because the valuation log is
 * anchored to them.
 */
const updateAssetImpl = async ({ userId, accountId, name, address }: UpdateAssetParams) => {
  const asset = await findRealEstateOrThrow({ userId, accountId, permission: SHARE_PERMISSIONS.read });
  if (asset.userId !== userId) throw new NotFoundError({ message: t({ key: 'assets.notFound' }) });

  if (address !== undefined) await asset.update({ address });
  if (name !== undefined) await Accounts.update({ name }, { where: { id: accountId, userId } });

  return findRealEstateOrThrow({ userId, accountId, permission: SHARE_PERMISSIONS.read });
};

export const updateAsset = withTransaction(updateAssetImpl);
