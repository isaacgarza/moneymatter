import {
  ASSET_CATEGORY_RULES,
  ASSET_FIELDS,
  type AssetField,
  type AssetFieldRule,
  REAL_ESTATE_CATEGORIES,
} from '@bt/shared/types';
import { isoCurrencyCode, recordId } from '@common/lib/zod/custom-types';
import { Money } from '@common/types/money';
import { z } from 'zod';

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

/** The asset fields real estate can carry, as they are written in a request. */
const ASSET_FIELD_SCHEMAS = {
  address: z.string().trim().min(1).max(255).nullable().optional(),
} as const satisfies Partial<Record<AssetField, z.ZodType>>;

/**
 * What a category's rules say is wrong with a set of asset field values: a field the category does
 * not list but the request carries, and a `required` field the request lacks.
 */
export const findAssetFieldIssues = ({
  rules,
  values,
}: {
  rules: Partial<Record<AssetField, AssetFieldRule>>;
  values: Partial<Record<AssetField, unknown>>;
}): { field: AssetField; message: string }[] => {
  const issues: { field: AssetField; message: string }[] = [];
  for (const field of ASSET_FIELDS) {
    const rule = rules[field];
    const present = values[field] !== undefined && values[field] !== null;
    if (present && !rule) issues.push({ field, message: `${field} is not accepted for this category` });
    if (!present && rule === 'required') issues.push({ field, message: `${field} is required for this category` });
  }
  return issues;
};

/**
 * Create body of `POST /assets`. The fields beyond the common ones are validated against the rules
 * of the category in the request, which the account category registry owns.
 */
export const createAssetBodySchema = z
  .object({
    category: z.enum(REAL_ESTATE_CATEGORIES),
    name: z.string().min(1).max(200).trim(),
    currencyCode: isoCurrencyCode(),
    purchasePrice: z.number().positive({ message: 'purchasePrice must be > 0' }),
    purchaseDate: z.string().regex(datePattern, 'purchaseDate must be YYYY-MM-DD'),
    ...ASSET_FIELD_SCHEMAS,
  })
  .strict()
  .superRefine((body, ctx) => {
    for (const { field, message } of findAssetFieldIssues({
      rules: ASSET_CATEGORY_RULES[body.category].fields,
      values: body,
    })) {
      ctx.addIssue({ code: 'custom', path: [field], message });
    }
  })
  .transform((body) => ({ ...body, purchasePrice: Money.fromDecimal(body.purchasePrice) }));

/**
 * Patch body of `PATCH /assets/:accountId`: the name, the descriptive fields and the cost basis (null
 * puts it back to the purchase price); the price and date anchor the log, so they are not editable.
 */
export const updateAssetBodySchema = z
  .object({
    name: z.string().min(1).max(200).trim().optional(),
    costBasis: z.number().min(0).nullable().optional(),
    ...ASSET_FIELD_SCHEMAS,
  })
  .strict();

/** Body of `POST /assets/:accountId/sell`: the day and price the property sold for, and what selling cost. */
export const sellAssetBodySchema = z
  .object({
    soldDate: z.string().regex(datePattern, 'soldDate must be YYYY-MM-DD'),
    salePrice: z.number().min(0),
    sellingCosts: z.number().min(0).optional(),
  })
  .strict();

export const assetAccountParamsSchema = z.object({ accountId: recordId() });
