import { LOAN_PAYMENT_FREQUENCY, LOAN_TYPE } from '@bt/shared/types';
import { describe, expect, it } from '@jest/globals';

import { type PaymentSample, deriveLoanSuggestions, guessLoanType } from './derive-loan-suggestions';

const pay = ({ date, amount = 1_000 }: { date: string; amount?: number }): PaymentSample => ({
  time: new Date(`${date}T12:00:00Z`),
  amount,
});

describe('deriveLoanSuggestions', () => {
  it('has nothing to suggest without payments', () => {
    expect(deriveLoanSuggestions({ payments: [] })).toEqual({
      paymentFrequency: null,
      plannedPayment: null,
      paymentDayOfMonth: null,
      paymentsConsidered: 0,
    });
  });

  it('reads a monthly cadence, its usual day, the median amount', () => {
    const result = deriveLoanSuggestions({
      payments: [
        pay({ date: '2026-07-05' }),
        pay({ date: '2026-08-05' }),
        // One extra principal payment must not lift the typical amount.
        pay({ date: '2026-09-05', amount: 5_000 }),
        pay({ date: '2026-10-05' }),
      ],
    });

    expect(result).toEqual({
      paymentFrequency: LOAN_PAYMENT_FREQUENCY.monthly,
      plannedPayment: 1_000,
      paymentDayOfMonth: 5,
      paymentsConsidered: 4,
    });
  });

  it('reads weekly payments', () => {
    const result = deriveLoanSuggestions({
      payments: ['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26'].map((date) => pay({ date })),
    });

    expect(result.paymentFrequency).toBe(LOAN_PAYMENT_FREQUENCY.weekly);
    expect(result.paymentDayOfMonth).toBeNull();
  });

  it('tells every other week from twice a month by the weekday', () => {
    const biweekly = deriveLoanSuggestions({
      payments: ['2026-10-02', '2026-10-16', '2026-10-30', '2026-11-13'].map((date) => pay({ date })),
    });
    const semiMonthly = deriveLoanSuggestions({
      payments: ['2026-08-01', '2026-08-15', '2026-09-01', '2026-09-15', '2026-10-01', '2026-10-15'].map((date) =>
        pay({ date }),
      ),
    });

    expect(biweekly.paymentFrequency).toBe(LOAN_PAYMENT_FREQUENCY.biweekly);
    expect(semiMonthly.paymentFrequency).toBe(LOAN_PAYMENT_FREQUENCY.semi_monthly);
  });

  it('suggests the amount but no cadence from two payments', () => {
    const result = deriveLoanSuggestions({ payments: [pay({ date: '2026-09-05' }), pay({ date: '2026-10-05' })] });

    expect(result.paymentFrequency).toBeNull();
    expect(result.plannedPayment).toBe(1_000);
  });

  it('leaves the day empty when payments do not keep to one day of the month', () => {
    const result = deriveLoanSuggestions({
      payments: ['2026-07-03', '2026-08-01', '2026-09-02', '2026-10-04'].map((date) => pay({ date })),
    });

    expect(result.paymentFrequency).toBe(LOAN_PAYMENT_FREQUENCY.monthly);
    expect(result.paymentDayOfMonth).toBeNull();
  });
});

describe('guessLoanType', () => {
  it('reads the type from whole words in the account name', () => {
    expect(guessLoanType({ accountName: 'Toyota car loan' })).toBe(LOAN_TYPE.auto);
    expect(guessLoanType({ accountName: 'Home Mortgage' })).toBe(LOAN_TYPE.mortgage);
    expect(guessLoanType({ accountName: 'Student loans' })).toBe(LOAN_TYPE.student);
  });

  it('says nothing for a name with no hint, and does not match inside a word', () => {
    expect(guessLoanType({ accountName: 'Carbon credits' })).toBeNull();
    expect(guessLoanType({ accountName: 'Savings jar' })).toBeNull();
  });
});
