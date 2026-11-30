import { recordId } from '@common/lib/zod/custom-types';
import { createController } from '@controllers/helpers/controller-factory';
import { getLoanSuggestions } from '@services/loans/get-loan-suggestions.service';
import { z } from 'zod';

const schema = z.object({
  params: z.object({ accountId: recordId() }),
});

export default createController(schema, async ({ user, params }) => {
  return { data: await getLoanSuggestions({ userId: user.id, accountId: params.accountId }) };
});
