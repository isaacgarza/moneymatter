import { SHARE_PERMISSIONS } from '@bt/shared/types';
import { withTransaction } from '@services/common/with-transaction';

import { findRealEstateOrThrow } from './helpers';

const getAssetImpl = ({ userId, accountId }: { userId: number; accountId: string }) =>
  findRealEstateOrThrow({ userId, accountId, permission: SHARE_PERMISSIONS.read });

export const getAsset = withTransaction(getAssetImpl);
