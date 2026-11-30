import { ACCOUNT_CATEGORIES, ASSET_CATEGORY_RULES, ASSET_FIELDS } from '@bt/shared/types';
import { describe, expect, it } from '@jest/globals';

import { createVehicleBodyFields } from '../vehicles/zod-schemas';
import { createAssetBodySchema, findAssetFieldIssues, updateAssetBodySchema } from './zod-schemas';

const VALID_CREATE = {
  category: ACCOUNT_CATEGORIES.house,
  name: ' Maple Street ',
  currencyCode: 'usd',
  purchasePrice: 300_000.5,
  purchaseDate: '2021-05-01',
  address: ' 12 Maple Street ',
};

describe('createAssetBodySchema', () => {
  it('trims text, normalises the currency and turns the price into Money', () => {
    const parsed = createAssetBodySchema.parse(VALID_CREATE);

    expect(parsed.name).toBe('Maple Street');
    expect(parsed.address).toBe('12 Maple Street');
    expect(parsed.currencyCode).toBe('USD');
    expect(parsed.purchasePrice.toNumber()).toBe(300_000.5);
  });

  it('accepts a body without an address, and a null address', () => {
    expect(createAssetBodySchema.safeParse({ ...VALID_CREATE, address: undefined }).success).toBe(true);
    expect(createAssetBodySchema.safeParse({ ...VALID_CREATE, address: null }).success).toBe(true);
  });

  it.each([
    ['a vehicle category', { category: ACCOUNT_CATEGORIES.vehicle }],
    ['a loan category', { category: ACCOUNT_CATEGORIES.loan }],
    ['a vehicle field', { make: 'Toyota' }],
    ['a zero price', { purchasePrice: 0 }],
    ['a negative price', { purchasePrice: -1 }],
    ['a date that is not yyyy-MM-dd', { purchaseDate: '01/05/2021' }],
    ['an empty name', { name: '' }],
    ['an empty address', { address: '  ' }],
    ['a 256 character address', { address: 'a'.repeat(256) }],
  ])('rejects %s', (_label, patch) => {
    expect(createAssetBodySchema.safeParse({ ...VALID_CREATE, ...patch }).success).toBe(false);
  });
});

describe('updateAssetBodySchema', () => {
  it('accepts a name, an address, or a null address, and nothing else', () => {
    expect(updateAssetBodySchema.safeParse({ name: 'Home' }).success).toBe(true);
    expect(updateAssetBodySchema.safeParse({ address: null }).success).toBe(true);
    expect(updateAssetBodySchema.safeParse({}).success).toBe(true);
    expect(updateAssetBodySchema.safeParse({ purchasePrice: 1 }).success).toBe(false);
    expect(updateAssetBodySchema.safeParse({ make: 'Toyota' }).success).toBe(false);
  });
});

describe('findAssetFieldIssues', () => {
  it('flags a field the rules do not list and a required field that is missing', () => {
    const issues = findAssetFieldIssues({
      rules: { address: 'required', year: 'optional' },
      values: { make: 'Toyota', year: 2020 },
    });

    expect(issues.map((issue) => issue.field).toSorted()).toEqual(['address', 'make']);
  });

  it('treats null and undefined as missing, and accepts optional fields in any state', () => {
    expect(findAssetFieldIssues({ rules: { address: 'optional' }, values: { address: null } })).toEqual([]);
    expect(findAssetFieldIssues({ rules: { address: 'optional' }, values: {} })).toEqual([]);
    expect(findAssetFieldIssues({ rules: { address: 'required' }, values: { address: null } })).toHaveLength(1);
  });
});

describe('vehicle rules against POST /vehicles', () => {
  const rules = ASSET_CATEGORY_RULES[ACCOUNT_CATEGORIES.vehicle].fields as Record<string, 'required' | 'optional'>;
  const vehicleFields = createVehicleBodyFields as Record<
    string,
    { safeParse: (value: unknown) => { success: boolean } }
  >;

  it('names exactly the asset fields the vehicle body carries', () => {
    const common = new Set(['name', 'currencyCode', 'purchasePrice', 'purchaseDate']);
    const bodyAssetFields = Object.keys(vehicleFields).filter((field) => !common.has(field));

    expect(bodyAssetFields.toSorted()).toEqual(Object.keys(rules).toSorted());
    for (const field of Object.keys(rules)) expect(ASSET_FIELDS).toContain(field);
  });

  it('marks a field required exactly when the vehicle body requires it', () => {
    for (const [field, rule] of Object.entries(rules)) {
      const acceptsMissing = vehicleFields[field]!.safeParse(undefined).success;
      expect({ field, rule }).toEqual({ field, rule: acceptsMissing ? 'optional' : 'required' });
    }
  });
});
