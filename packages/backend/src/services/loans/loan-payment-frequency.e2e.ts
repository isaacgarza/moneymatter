import { LOAN_PAYMENT_FREQUENCY, LOAN_TYPE, TRANSACTION_TYPES } from '@bt/shared/types';
import { generateRandomRecordId } from '@common/lib/record-id-helpers';
import { describe, expect, it } from '@jest/globals';
import * as helpers from '@tests/helpers';

describe('loan payment frequency', () => {
  it('defaults to monthly', async () => {
    const loan = await helpers.createLoan({ payload: helpers.buildCreateLoanPayload(), raw: true });

    expect(loan.loanDetails.paymentFrequency).toBe(LOAN_PAYMENT_FREQUENCY.monthly);
  });

  it('projects a weekly payment as its monthly equivalent', async () => {
    // 52 weekly payments of 300 a year equal 12 monthly payments of 1300.
    const weekly = await helpers.createLoan({
      payload: helpers.buildCreateLoanPayload({
        name: 'Weekly',
        paymentFrequency: LOAN_PAYMENT_FREQUENCY.weekly,
        plannedPayment: 300,
        paymentDayOfMonth: null,
      }),
      raw: true,
    });
    const monthly = await helpers.createLoan({
      payload: helpers.buildCreateLoanPayload({ name: 'Monthly', plannedPayment: 1_300 }),
      raw: true,
    });

    expect(weekly.loanDetails.paymentFrequency).toBe(LOAN_PAYMENT_FREQUENCY.weekly);
    expect(weekly.loanDetails.paymentDayOfMonth).toBeNull();
    expect(weekly.projection.payoffDate).not.toBeNull();
    expect(weekly.projection.payoffDate).toBe(monthly.projection.payoffDate);
  });

  it('changes the frequency on update and rejects an unknown one', async () => {
    const loan = await helpers.createLoan({ payload: helpers.buildCreateLoanPayload(), raw: true });

    const updated = await helpers.updateLoan({
      id: loan.id,
      payload: { paymentFrequency: LOAN_PAYMENT_FREQUENCY.biweekly },
      raw: true,
    });
    expect(updated.loanDetails.paymentFrequency).toBe(LOAN_PAYMENT_FREQUENCY.biweekly);

    const rejected = await helpers.updateLoan({ id: loan.id, payload: { paymentFrequency: 'yearly' }, raw: false });
    expect(rejected.statusCode).toBe(422);
  });
});

describe('GET /loans/suggestions/:accountId', () => {
  const paymentTime = ({ monthsAgo }: { monthsAgo: number }) => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 5, 12)).toISOString();
  };

  it('proposes the cadence, amount and day from the payments on the account', async () => {
    const account = await helpers.createAccount({
      payload: helpers.buildAccountPayload({ name: 'Car payment', initialBalance: -5_000 }),
      raw: true,
    });
    for (const monthsAgo of [4, 3, 2, 1]) {
      await helpers.createTransaction({
        payload: helpers.buildTransactionPayload({
          accountId: account.id,
          amount: 250,
          transactionType: TRANSACTION_TYPES.income,
          time: paymentTime({ monthsAgo }),
        }),
        raw: true,
      });
    }

    const suggestions = await helpers.getLoanSuggestions({ accountId: account.id, raw: true });

    expect(suggestions).toEqual({
      loanType: LOAN_TYPE.auto,
      paymentFrequency: LOAN_PAYMENT_FREQUENCY.monthly,
      plannedPayment: 250,
      paymentDayOfMonth: 5,
      lenderName: null,
      paymentsConsidered: 4,
    });
  });

  it('has nothing to propose for an account with no payments', async () => {
    const account = await helpers.createAccount({
      payload: helpers.buildAccountPayload({ name: 'Savings jar' }),
      raw: true,
    });

    const suggestions = await helpers.getLoanSuggestions({ accountId: account.id, raw: true });

    expect(suggestions).toEqual({
      loanType: null,
      paymentFrequency: null,
      plannedPayment: null,
      paymentDayOfMonth: null,
      lenderName: null,
      paymentsConsidered: 0,
    });
  });

  it('returns 404 for an account that is not the caller’s', async () => {
    const result = await helpers.getLoanSuggestions({ accountId: generateRandomRecordId(), raw: false });

    expect(result.statusCode).toBe(404);
  });
});
