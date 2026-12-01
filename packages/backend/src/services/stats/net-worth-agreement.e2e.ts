import { ACCOUNT_CATEGORIES, DEPRECIATION_PRESET, TRANSACTION_TYPES, VEHICLE_CLASS } from '@bt/shared/types';
import { describe, expect, it } from '@jest/globals';
import * as helpers from '@tests/helpers';
import { format, startOfMonth } from 'date-fns';

const formatDay = (date: Date) => format(date, 'yyyy-MM-dd');

/**
 * The combined balance history (dashboard widgets) and the net worth history (analytics) are two
 * views of one net worth. Whatever the fixture holds, their totals and shared components must agree
 * for the same day, so a surface reading either can never show a different number from the other.
 */
describe('[Stats] Net worth agreement between the combined and net worth histories', () => {
  it('reports one net worth, and the same components, for a fixture spanning every account class', async () => {
    const from = formatDay(startOfMonth(new Date()));
    const to = formatDay(new Date());

    // Cash, an overdrawn deposit account, an owing card and a card in credit: the classes the two
    // reports fold differently (one sums signed balances, the other splits each account by sign).
    await helpers.createAccount({ payload: helpers.buildAccountPayload({ initialBalance: 1000 }), raw: true });

    const overdrawn = await helpers.createAccount({
      payload: helpers.buildAccountPayload({ initialBalance: 0 }),
      raw: true,
    });
    await helpers.createTransaction({
      payload: helpers.buildTransactionPayload({
        accountId: overdrawn.id,
        amount: 150,
        transactionType: TRANSACTION_TYPES.expense,
      }),
      raw: true,
    });

    const owingCard = await helpers.createAccount({
      payload: helpers.buildAccountPayload({ accountCategory: ACCOUNT_CATEGORIES.creditCard, initialBalance: 0 }),
      raw: true,
    });
    await helpers.createTransaction({
      payload: helpers.buildTransactionPayload({
        accountId: owingCard.id,
        amount: 250,
        transactionType: TRANSACTION_TYPES.expense,
      }),
      raw: true,
    });

    await helpers.createAccount({
      payload: helpers.buildAccountPayload({ accountCategory: ACCOUNT_CATEGORIES.creditCard, initialBalance: 75 }),
      raw: true,
    });

    await helpers.createLoan({
      payload: helpers.buildCreateLoanPayload({ currencyCode: global.BASE_CURRENCY.code, initialBalance: 20_000 }),
      raw: true,
    });

    await helpers.createVehicle({
      name: 'Test car',
      currencyCode: global.BASE_CURRENCY.code,
      make: 'Toyota',
      model: 'Corolla',
      year: 2020,
      vehicleClass: VEHICLE_CLASS.sedan,
      purchasePrice: 25_000,
      purchaseDate: '2020-01-01',
      depreciationPreset: DEPRECIATION_PRESET.custom,
      customAnnualRatePct: 0,
      raw: true,
    });

    await helpers.createVentureDeal({
      payload: {
        currencyCode: global.BASE_CURRENCY.code,
        principal: '10000',
        entryFeePct: '0',
        investmentDate: from,
      },
      raw: true,
    });

    const [combined, netWorth] = await Promise.all([
      helpers.getCombinedBalanceHistory({ from, to, raw: true }),
      helpers.getNetWorthHistory({ from, to, granularity: 'monthly', raw: true }),
    ]);

    const combinedToday = combined.at(-1)!;
    const netWorthToday = netWorth.points.at(-1)!;

    expect(combinedToday.date).toBe(netWorthToday.date);
    expect(combinedToday.totalBalance).toBe(netWorthToday.netWorth);

    // Signed account balances equal the cash surplus plus everything owing on cards and deposits.
    expect(combinedToday.accountsBalance).toBe(
      netWorthToday.assets.cash + netWorthToday.liabilities[ACCOUNT_CATEGORIES.creditCard],
    );
    expect(combinedToday.loansBalance).toBe(netWorthToday.liabilities[ACCOUNT_CATEGORIES.loan]);
    expect(combinedToday.vehiclesBalance).toBe(netWorthToday.assets.vehicles);
    expect(combinedToday.venturesBalance).toBe(netWorthToday.assets.ventures);
    expect(combinedToday.portfoliosBalance).toBe(netWorthToday.assets.investments);

    // Guard against a vacuous pass: every class above actually contributed.
    expect(netWorthToday.assets.cash).toBeGreaterThan(0);
    expect(netWorthToday.liabilities[ACCOUNT_CATEGORIES.creditCard]).toBeLessThan(0);
    expect(netWorthToday.liabilities[ACCOUNT_CATEGORIES.loan]).toBeLessThan(0);
    expect(netWorthToday.assets.vehicles).toBe(25_000);
    expect(netWorthToday.assets.ventures).toBe(10_000);

    // The current-net-worth read the clients make: a one-day range is one bucket ending today, and
    // its snapshot is the same figure the multi-day range ends on.
    const oneDay = await helpers.getNetWorthHistory({ from: to, to, granularity: 'weekly', raw: true });

    expect(oneDay.points).toHaveLength(1);
    expect(oneDay.points[0]).toEqual(netWorthToday);
  }, 60_000);
});
