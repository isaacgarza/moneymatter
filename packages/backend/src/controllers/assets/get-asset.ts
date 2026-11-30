import { createController } from '@controllers/helpers/controller-factory';
import { serializeAsset } from '@root/serializers/assets.serializer';
import { getAsset } from '@services/assets/get-asset.service';
import { assetAccountParamsSchema } from '@services/assets/zod-schemas';
import { z } from 'zod';

const schema = z.object({
  params: assetAccountParamsSchema,
});

export default createController(schema, async ({ user, params }) => {
  const asset = await getAsset({ userId: user.id, accountId: params.accountId });
  return { data: serializeAsset(asset) };
});
