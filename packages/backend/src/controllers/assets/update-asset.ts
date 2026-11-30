import { createController } from '@controllers/helpers/controller-factory';
import { serializeAsset } from '@root/serializers/assets.serializer';
import { updateAsset } from '@services/assets/update-asset.service';
import { assetAccountParamsSchema, updateAssetBodySchema } from '@services/assets/zod-schemas';
import { z } from 'zod';

const schema = z.object({
  params: assetAccountParamsSchema,
  body: updateAssetBodySchema,
});

export default createController(schema, async ({ user, params, body }) => {
  const asset = await updateAsset({ userId: user.id, accountId: params.accountId, ...body });
  return { data: serializeAsset(asset) };
});
