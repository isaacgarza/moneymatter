import { LOAN_PAYMENT_FREQUENCY, type LoanSuggestions } from '@bt/shared/types';

export interface PaymentSample {
  time: Date;
  /** Positive decimal in the account's currency. */
  amount: number;
  payeeName: string | null;
}

const DAY_MS = 86_400_000;
// Fewer payments than this give a single gap, which says nothing about a cadence.
const MIN_PAYMENTS_FOR_FREQUENCY = 3;
// A day of the month or a weekday counts as "the" payment day when this share of payments fall on it.
const DOMINANT_SHARE = 0.6;

// ceiling: a payee that is only a transaction label ("Payment", "Transfer") names no lender, so it is
// skipped. The list is short and hand-kept; upgrade to reading the institution from the bank
// connection once providers report one (SimpleFIN connections carry only a generic name today).
const GENERIC_PAYEE_NAMES = new Set(['payment', 'payments', 'transfer', 'deposit', 'credit', 'ach', 'online payment']);

const median = ({ values }: { values: number[] }): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

const mode = <T>({ values }: { values: T[] }): { value: T; share: number } | null => {
  if (values.length === 0) return null;
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  const [value, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]!;
  return { value, share: count / values.length };
};

const detectFrequency = ({ times }: { times: Date[] }): LOAN_PAYMENT_FREQUENCY | null => {
  if (times.length < MIN_PAYMENTS_FOR_FREQUENCY) return null;

  const gaps = times.slice(1).map((time, i) => Math.round((time.getTime() - times[i]!.getTime()) / DAY_MS));
  const gap = median({ values: gaps });

  if (gap >= 5 && gap <= 9) return LOAN_PAYMENT_FREQUENCY.weekly;
  if (gap >= 26 && gap <= 35) return LOAN_PAYMENT_FREQUENCY.monthly;
  if (gap >= 12 && gap <= 17) {
    // Every other week lands on the same weekday; twice a month lands on the same
    // days of the month (say the 1st and 15th) and drifts across weekdays.
    const weekday = mode({ values: times.map((time) => time.getUTCDay()) });
    return weekday && weekday.share >= DOMINANT_SHARE
      ? LOAN_PAYMENT_FREQUENCY.biweekly
      : LOAN_PAYMENT_FREQUENCY.semi_monthly;
  }
  return null;
};

/**
 * Proposes loan payment terms from the payments already on an account. Pure: the caller
 * supplies the payments. Every field is `null` unless the history supports it, because
 * the values prefill a form the user confirms.
 */
export const deriveLoanSuggestions = ({ payments }: { payments: PaymentSample[] }): LoanSuggestions => {
  const sorted = [...payments].sort((a, b) => a.time.getTime() - b.time.getTime());
  if (sorted.length === 0) {
    return {
      paymentFrequency: null,
      plannedPayment: null,
      paymentDayOfMonth: null,
      lenderName: null,
      paymentsConsidered: 0,
    };
  }

  const paymentFrequency = detectFrequency({ times: sorted.map((payment) => payment.time) });

  // The typical payment is the median, so one extra principal payment does not lift it.
  const plannedPayment = Math.round(median({ values: sorted.map((payment) => payment.amount) }) * 100) / 100;

  const dayOfMonth =
    paymentFrequency === LOAN_PAYMENT_FREQUENCY.monthly
      ? mode({ values: sorted.map((payment) => payment.time.getUTCDate()) })
      : null;

  const payee = mode({
    values: sorted.flatMap((payment) =>
      payment.payeeName && !GENERIC_PAYEE_NAMES.has(payment.payeeName.trim().toLowerCase()) ? [payment.payeeName] : [],
    ),
  });

  return {
    paymentFrequency,
    plannedPayment,
    paymentDayOfMonth: dayOfMonth && dayOfMonth.share >= DOMINANT_SHARE ? dayOfMonth.value : null,
    lenderName: payee?.value ?? null,
    paymentsConsidered: sorted.length,
  };
};
