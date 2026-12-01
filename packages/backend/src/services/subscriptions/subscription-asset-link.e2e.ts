import {
  ACCOUNT_CATEGORIES,
  ACCOUNT_STATUSES,
  SUBSCRIPTION_FREQUENCIES,
  SUBSCRIPTION_TYPES,
  TRANSACTION_TYPES,
} from '@bt/shared/types';
import { generateRandomRecordId } from '@common/lib/record-id-helpers';
import { describe, expect, it } from '@jest/globals';
import * as helpers from '@tests/helpers';
import { format, startOfDay, subDays, subYears } from 'date-fns';

const createHouse = () =>
  helpers.createAsset({
    category: ACCOUNT_CATEGORIES.house,
    name: 'Maple Street',
    currencyCode: 'USD',
    purchasePrice: 300_000,
    purchaseDate: format(subYears(new Date(), 4), 'yyyy-MM-dd'),
    raw: true,
  });

type SubscriptionBody = Omit<Parameters<typeof helpers.createSubscription>[0], 'raw'>;

const propertyTaxBody = (overrides: Partial<SubscriptionBody> = {}): SubscriptionBody => ({
  name: 'Property tax',
  type: SUBSCRIPTION_TYPES.bill,
  expectedAmount: 3_600,
  expectedCurrencyCode: 'USD',
  frequency: SUBSCRIPTION_FREQUENCIES.annual,
  startDate: '2025-01-01',
  ...overrides,
});

describe('Subscriptions attached to an asset', () => {
  it('creates a cost and a rent attached to a property, and lists the link', async () => {
    const house = await createHouse();

    const tax = await helpers.createSubscription({
      ...propertyTaxBody({ assetAccountId: house.accountId }),
      raw: true,
    });
    const rent = await helpers.createSubscription({
      ...propertyTaxBody({
        name: 'Rent',
        transactionType: TRANSACTION_TYPES.income,
        type: SUBSCRIPTION_TYPES.subscription,
        expectedAmount: 2_000,
        frequency: SUBSCRIPTION_FREQUENCIES.monthly,
        assetAccountId: house.accountId,
      }),
      raw: true,
    });

    expect(tax.assetAccountId).toBe(house.accountId);
    expect(rent.assetAccountId).toBe(house.accountId);
    // Where the money moves is a separate fact from which asset the subscription belongs to.
    expect(tax.accountId).toBeNull();

    const list = await helpers.getSubscriptions({ raw: true });
    expect(list.filter((item) => item.assetAccountId === house.accountId).map((item) => item.name)).toEqual(
      expect.arrayContaining(['Property tax', 'Rent']),
    );
  });

  it('attaches and detaches an existing subscription through an update', async () => {
    const house = await createHouse();
    const sub = await helpers.createSubscription({ ...propertyTaxBody(), raw: true });
    expect(sub.assetAccountId).toBeNull();

    const attached = await helpers.updateSubscription({ id: sub.id, assetAccountId: house.accountId, raw: true });
    expect(attached.assetAccountId).toBe(house.accountId);

    const detached = await helpers.updateSubscription({ id: sub.id, assetAccountId: null, raw: true });
    expect(detached.assetAccountId).toBeNull();
  });

  it('refuses an account that is not an asset, and one that does not exist', async () => {
    const bank = await helpers.createAccount({ payload: helpers.buildAccountPayload(), raw: true });

    const notAnAsset = await helpers.createSubscription({
      ...propertyTaxBody({ assetAccountId: bank.id }),
      raw: false,
    });
    expect(notAnAsset.statusCode).toBe(422);

    const unknown = await helpers.createSubscription({
      ...propertyTaxBody({ assetAccountId: generateRandomRecordId() }),
      raw: false,
    });
    expect(unknown.statusCode).toBe(404);

    expect(await helpers.getSubscriptions({ raw: true })).toHaveLength(0);
  });

  it('detaches the subscriptions of an asset that is archived, and keeps them', async () => {
    const house = await createHouse();
    const sub = await helpers.createSubscription({
      ...propertyTaxBody({ assetAccountId: house.accountId }),
      raw: true,
    });

    await helpers.updateAccount({ id: house.accountId, payload: { status: ACCOUNT_STATUSES.archived } });

    const after = await helpers.getSubscriptionById({ id: sub.id, raw: true });
    expect(after.assetAccountId).toBeNull();
    expect(after.name).toBe('Property tax');
  });

  it('keeps the subscription when the asset is deleted', async () => {
    const house = await createHouse();
    const sub = await helpers.createSubscription({
      ...propertyTaxBody({ assetAccountId: house.accountId }),
      raw: true,
    });

    await helpers.deleteAccount({ id: house.accountId, raw: true });

    const after = await helpers.getSubscriptionById({ id: sub.id, raw: true });
    expect(after.assetAccountId).toBeNull();
  });
});

describe('Ownership summary of a property', () => {
  const attach = (overrides: Partial<SubscriptionBody>) =>
    helpers.createSubscription({ ...propertyTaxBody(overrides), raw: true });

  it('adds up the yearly cost and rent of what is attached, and the yields against the value', async () => {
    const house = await createHouse();
    await helpers.setAssetValue({ accountId: house.accountId, value: 400_000, time: subDays(new Date(), 10) });

    await attach({ assetAccountId: house.accountId });
    await attach({
      name: 'Insurance',
      expectedAmount: 300,
      frequency: SUBSCRIPTION_FREQUENCIES.quarterly,
      assetAccountId: house.accountId,
    });
    await attach({
      name: 'Rent',
      type: SUBSCRIPTION_TYPES.subscription,
      transactionType: TRANSACTION_TYPES.income,
      expectedAmount: 2_000,
      frequency: SUBSCRIPTION_FREQUENCIES.monthly,
      assetAccountId: house.accountId,
    });

    const summary = await helpers.getAssetOwnershipSummary({ accountId: house.accountId, raw: true });

    // Tax 3,600 a year plus insurance 300 a quarter; rent 2,000 a month.
    expect(summary).toEqual({
      currencyCode: 'USD',
      yearlyCost: 4_800,
      yearlyRent: 24_000,
      receivedThisYear: 0,
      netPerYear: 19_200,
      grossYieldPct: 6,
      costPct: 1.2,
      netYieldPct: 4.8,
    });
  });

  it('counts the rent linked this year, not last year and not what an expense subscription has linked', async () => {
    const house = await createHouse();
    // The property is in USD: a payment in the same currency is counted as it is.
    const bank = await helpers.createAccountIn({ currencyCode: 'USD' });
    const rent = await attach({
      name: 'Rent',
      type: SUBSCRIPTION_TYPES.subscription,
      transactionType: TRANSACTION_TYPES.income,
      expectedAmount: 2_000,
      frequency: SUBSCRIPTION_FREQUENCIES.monthly,
      assetAccountId: house.accountId,
    });
    const tax = await attach({ assetAccountId: house.accountId });

    const pay = async ({
      amount,
      time,
      transactionType,
    }: {
      amount: number;
      time: Date;
      transactionType: TRANSACTION_TYPES;
    }) => {
      const [payment] = await helpers.createTransaction({
        payload: helpers.buildTransactionPayload({
          accountId: bank.id,
          amount,
          transactionType,
          time: time.toISOString(),
        }),
        raw: true,
      });
      return payment;
    };
    const thisMonth = await pay({
      amount: 2_000,
      time: startOfDay(new Date()),
      transactionType: TRANSACTION_TYPES.income,
    });
    const earlier = await pay({
      amount: 1_500,
      time: startOfDay(new Date()),
      transactionType: TRANSACTION_TYPES.income,
    });
    const lastYear = await pay({
      amount: 900,
      time: subYears(new Date(), 1),
      transactionType: TRANSACTION_TYPES.income,
    });
    const taxPaid = await pay({
      amount: 400,
      time: startOfDay(new Date()),
      transactionType: TRANSACTION_TYPES.expense,
    });

    await helpers.linkTransactionsToSubscription({
      id: rent.id,
      transactionIds: [thisMonth.id, earlier.id, lastYear.id],
      raw: true,
    });
    await helpers.linkTransactionsToSubscription({ id: tax.id, transactionIds: [taxPaid.id], raw: true });

    const summary = await helpers.getAssetOwnershipSummary({ accountId: house.accountId, raw: true });

    expect(summary.receivedThisYear).toBe(3_500);
  });

  it('stops counting a payment once it is unlinked from the rent', async () => {
    const house = await createHouse();
    // The property is in USD: a payment in the same currency is counted as it is.
    const bank = await helpers.createAccountIn({ currencyCode: 'USD' });
    const rent = await attach({
      name: 'Rent',
      type: SUBSCRIPTION_TYPES.subscription,
      transactionType: TRANSACTION_TYPES.income,
      expectedAmount: 2_000,
      frequency: SUBSCRIPTION_FREQUENCIES.monthly,
      assetAccountId: house.accountId,
    });
    const [payment] = await helpers.createTransaction({
      payload: helpers.buildTransactionPayload({
        accountId: bank.id,
        amount: 2_000,
        transactionType: TRANSACTION_TYPES.income,
        time: startOfDay(new Date()).toISOString(),
      }),
      raw: true,
    });
    await helpers.linkTransactionsToSubscription({ id: rent.id, transactionIds: [payment.id], raw: true });
    expect((await helpers.getAssetOwnershipSummary({ accountId: house.accountId, raw: true })).receivedThisYear).toBe(
      2_000,
    );

    await helpers.unlinkTransactionsFromSubscription({ id: rent.id, transactionIds: [payment.id], raw: true });

    expect((await helpers.getAssetOwnershipSummary({ accountId: house.accountId, raw: true })).receivedThisYear).toBe(
      0,
    );
  });

  it('leaves out an inactive subscription and one attached to another property', async () => {
    const house = await createHouse();
    const other = await createHouse();
    const paused = await attach({ assetAccountId: house.accountId });
    await helpers.updateSubscription({ id: paused.id, isActive: false, raw: true });
    await attach({ name: 'Other tax', assetAccountId: other.accountId });

    const summary = await helpers.getAssetOwnershipSummary({ accountId: house.accountId, raw: true });

    expect(summary).toMatchObject({ yearlyCost: 0, yearlyRent: 0, netPerYear: 0, grossYieldPct: 0 });
  });

  it('has no yield once the property is sold and refuses an account that is not a property', async () => {
    const house = await createHouse();
    await attach({ assetAccountId: house.accountId });
    await helpers.sellAsset({
      accountId: house.accountId,
      soldDate: format(new Date(), 'yyyy-MM-dd'),
      salePrice: 350_000,
      raw: true,
    });

    const sold = await helpers.getAssetOwnershipSummary({ accountId: house.accountId, raw: true });
    expect(sold).toMatchObject({ grossYieldPct: null, costPct: null, netYieldPct: null });

    const bank = await helpers.createAccount({ payload: helpers.buildAccountPayload(), raw: true });
    const response = await helpers.getAssetOwnershipSummary({ accountId: bank.id, raw: false });
    expect(response.statusCode).toBe(404);
  });
});
