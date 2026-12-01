import { createController } from '@controllers/helpers/controller-factory';
import { getAssetOwnershipSummary } from '@services/assets/get-asset-ownership-summary.service';
import { assetAccountParamsSchema } from '@services/assets/zod-schemas';
import { z } from 'zod';

const schema = z.object({
  params: assetAccountParamsSchema,
});

export default createController(schema, async ({ user, params }) => {
  return { data: await getAssetOwnershipSummary({ userId: user.id, accountId: params.accountId }) };
});
