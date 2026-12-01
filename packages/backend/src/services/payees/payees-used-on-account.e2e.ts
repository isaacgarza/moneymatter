import type { RecordId } from '@bt/shared/types';
import { describe, expect, it } from '@jest/globals';
import { ERROR_CODES } from '@js/errors';
import * as helpers from '@tests/helpers';
import { startOfDay, subDays } from 'date-fns';

const makePayee = ({ name }: { name: string }) =>
  helpers.createPayee({ payload: helpers.buildPayeePayload({ name }), raw: true });

const spend = async ({ accountId, payeeId, daysAgo }: { accountId: RecordId; payeeId: RecordId; daysAgo: number }) => {
  const [tx] = await helpers.createTransaction({
    payload: helpers.buildTransactionPayload({
      accountId,
      payeeId,
      time: startOfDay(subDays(new Date(), daysAgo)).toISOString(),
    }),
    raw: true,
  });
  return tx!;
};

describe('Payees used on an account', () => {
  it('lists only the payees seen on that account, the most recent first', async () => {
    const checking = await helpers.createAccount({ raw: true });
    const savings = await helpers.createAccount({ raw: true });
    const older = await makePayee({ name: 'Older Payee' });
    const newer = await makePayee({ name: 'Newer Payee' });
    const elsewhere = await makePayee({ name: 'Savings Only Payee' });
    await makePayee({ name: 'Never Used Payee' });
    await spend({ accountId: checking.id, payeeId: older.id, daysAgo: 30 });
    await spend({ accountId: checking.id, payeeId: newer.id, daysAgo: 2 });
    await spend({ accountId: savings.id, payeeId: elsewhere.id, daysAgo: 1 });

    const listed = await helpers.listPayees({
      accountId: checking.id,
      usedOnAccount: true,
      sortBy: 'lastSeen',
      sortDir: 'desc',
      raw: true,
    });

    expect(listed.map((payee) => payee.name)).toEqual(['Newer Payee', 'Older Payee']);
  });

  it('scopes the stats to the account, not to the payee everywhere', async () => {
    const checking = await helpers.createAccount({ raw: true });
    const savings = await helpers.createAccount({ raw: true });
    const shared = await makePayee({ name: 'Both Accounts' });
    await spend({ accountId: checking.id, payeeId: shared.id, daysAgo: 3 });
    await spend({ accountId: savings.id, payeeId: shared.id, daysAgo: 2 });
    await spend({ accountId: savings.id, payeeId: shared.id, daysAgo: 1 });

    const [listed] = await helpers.listPayees({ accountId: checking.id, usedOnAccount: true, raw: true });

    expect(listed!.stats!.transactionCount).toBe(1);
  });

  it('is empty for an account with no payees, where the plain list is not', async () => {
    const empty = await helpers.createAccount({ raw: true });
    await makePayee({ name: 'Some Payee' });

    const used = await helpers.listPayees({ accountId: empty.id, usedOnAccount: true, raw: true });
    const all = await helpers.listPayees({ accountId: empty.id, raw: true });

    expect(used).toEqual([]);
    expect(all.map((payee) => payee.name)).toEqual(['Some Payee']);
  });

  it('refuses the flag without an account', async () => {
    const response = await helpers.listPayees({ usedOnAccount: true });

    expect(response.statusCode).toBe(ERROR_CODES.ValidationError);
  });
});
