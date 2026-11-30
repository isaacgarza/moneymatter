import { createController } from '@controllers/helpers/controller-factory';
import { serializeAsset } from '@root/serializers/assets.serializer';
import { createAsset } from '@services/assets/create-asset.service';
import { createAssetBodySchema } from '@services/assets/zod-schemas';
import { z } from 'zod';

const schema = z.object({
  body: createAssetBodySchema,
});

export default createController(schema, async ({ user, body }) => {
  const asset = await createAsset({ userId: user.id, ...body });

  return {
    data: asset ? serializeAsset(asset) : null,
    statusCode: 201,
  };
});
