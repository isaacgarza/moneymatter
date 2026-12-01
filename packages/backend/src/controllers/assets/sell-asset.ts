import { createController } from '@controllers/helpers/controller-factory';
import { serializeAsset } from '@root/serializers/assets.serializer';
import { sellAsset } from '@services/assets/sell-asset.service';
import { assetAccountParamsSchema, sellAssetBodySchema } from '@services/assets/zod-schemas';
import { z } from 'zod';

const schema = z.object({
  params: assetAccountParamsSchema,
  body: sellAssetBodySchema,
});

export default createController(schema, async ({ user, params, body }) => {
  const asset = await sellAsset({ userId: user.id, accountId: params.accountId, ...body });
  return { data: serializeAsset(asset) };
});
