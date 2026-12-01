import { type RecordId, SUBSCRIPTION_FREQUENCIES, TRANSACTION_TYPES } from '@bt/shared/types';
import { describe, expect, it } from '@jest/globals';
import * as helpers from '@tests/helpers';
import { startOfDay, subDays } from 'date-fns';

const makePayee = ({ name }: { name: string }) =>
  helpers.createPayee({ payload: helpers.buildPayeePayload({ name }), raw: true });

const createIncome = async ({
  accountId,
  payeeId,
  daysAgo = 0,
}: {
  accountId: RecordId;
  payeeId?: RecordId;
  daysAgo?: number;
}) => {
  const [tx] = await helpers.createTransaction({
    payload: helpers.buildTransactionPayload({
      accountId,
      amount: 2_000,
      payeeId,
      transactionType: TRANSACTION_TYPES.income,
      time: startOfDay(subDays(new Date(), daysAgo)).toISOString(),
    }),
    raw: true,
  });
  return tx!;
};

const rentSubscription = ({ accountId, payeeId }: { accountId: RecordId; payeeId: RecordId }) =>
  helpers.createSubscription({
    name: 'Rent',
    transactionType: TRANSACTION_TYPES.income,
    frequency: SUBSCRIPTION_FREQUENCIES.monthly,
    startDate: '2026-01-01',
    accountId,
    expectedAmount: 2_000,
    expectedCurrencyCode: global.BASE_CURRENCY.code,
    matchingRules: { rules: [{ field: 'payeeId', operator: 'equals', value: payeeId }] },
    raw: true,
  });

describe('A payee matching rule', () => {
  it('links the transactions of that payee as they arrive, and no others', async () => {
    const account = await helpers.createAccount({ raw: true });
    const tenant = await makePayee({ name: 'Tenant Smith' });
    const other = await makePayee({ name: 'Someone Else' });
    const rent = await rentSubscription({ accountId: account.id, payeeId: tenant.id });

    const fromTenant = await createIncome({ accountId: account.id, payeeId: tenant.id });
    await createIncome({ accountId: account.id, payeeId: other.id });
    await createIncome({ accountId: account.id });

    const detail = await helpers.getSubscriptionById({ id: rent.id, raw: true });

    expect(detail.transactions.map((tx: { id: string }) => tx.id)).toEqual([fromTenant.id]);
  });

  it('offers the earlier transactions of that payee as suggestions', async () => {
    const account = await helpers.createAccount({ raw: true });
    const tenant = await makePayee({ name: 'Tenant Smith' });
    const other = await makePayee({ name: 'Someone Else' });
    const fromTenant = await createIncome({ accountId: account.id, payeeId: tenant.id, daysAgo: 20 });
    await createIncome({ accountId: account.id, payeeId: other.id, daysAgo: 20 });
    await createIncome({ accountId: account.id, daysAgo: 20 });

    const rent = await rentSubscription({ accountId: account.id, payeeId: tenant.id });
    // Transactions that predate the subscription are not linked on arrival; they come back as suggestions.
    const suggestions = await helpers.getSuggestedMatches({ id: rent.id, raw: true });

    expect(suggestions.map((tx: { id: string }) => tx.id)).toEqual([fromTenant.id]);
  });

  it('links a transaction once an edit gives it that payee', async () => {
    const account = await helpers.createAccount({ raw: true });
    const tenant = await makePayee({ name: 'Tenant Smith' });
    const rent = await rentSubscription({ accountId: account.id, payeeId: tenant.id });
    const unassigned = await createIncome({ accountId: account.id });

    const before = await helpers.getSubscriptionById({ id: rent.id, raw: true });
    expect(before.transactions.map((tx: { id: string }) => tx.id)).not.toContain(unassigned.id);

    await helpers.updateTransaction({ id: unassigned.id, payload: { payeeId: tenant.id }, raw: true });

    const after = await helpers.getSubscriptionById({ id: rent.id, raw: true });
    expect(after.transactions.map((tx: { id: string }) => tx.id)).toContain(unassigned.id);
  });

  it('refuses a rule that names something that is not a record id', async () => {
    const account = await helpers.createAccount({ raw: true });

    const response = await helpers.createSubscription({
      name: 'Rent',
      transactionType: TRANSACTION_TYPES.income,
      frequency: SUBSCRIPTION_FREQUENCIES.monthly,
      startDate: '2026-01-01',
      accountId: account.id,
      expectedAmount: 2_000,
      expectedCurrencyCode: global.BASE_CURRENCY.code,
      matchingRules: { rules: [{ field: 'payeeId', operator: 'equals', value: 'not-an-id' }] },
    });

    expect(response.statusCode).toBe(422);
  });
});
