import type { AccountApiResponse } from './accounts';
import type { RecordId } from './record-id';

/**
 * Loan sub-type on `LoanDetails.loanType` — UI grouping/badges only, no impact
 * on amortization or balance handling. VARCHAR in the DB (no-DB-enums rule).
 */
export enum LOAN_TYPE {
  mortgage = 'mortgage',
  auto = 'auto',
  student = 'student',
  personal = 'personal',
  heloc = 'heloc',
  business = 'business',
  medical = 'medical',
  other = 'other',
}

/**
 * Who owns a loan's balance, recorded on `LoanDetails.balanceSource`. `engine`: the
 * loan engine derives it from the anchor snapshot and payment legs. `provider`: a
 * bank connection reports it and the engine leaves it alone. `manual`: the user keeps it
 * by hand on an account that was manual before it took loan details; the engine leaves
 * it alone and it behaves as an ordinary manual account. Stored on the loan, not read
 * from the account type, because unlinking or archiving a synced account changes its
 * type while the balance it holds stays the provider's last report.
 */
export enum LOAN_BALANCE_SOURCE {
  engine = 'engine',
  provider = 'provider',
  manual = 'manual',
}

/**
 * How often the loan is paid, on `LoanDetails.paymentFrequency`. `plannedPayment` and
 * `minPayment` are the amount of one payment at this frequency. The payoff projection
 * runs in months, so it uses the monthly equivalent (`LOAN_PAYMENTS_PER_YEAR / 12`).
 */
export enum LOAN_PAYMENT_FREQUENCY {
  weekly = 'weekly',
  biweekly = 'biweekly',
  semi_monthly = 'semi_monthly',
  monthly = 'monthly',
}

export const LOAN_PAYMENTS_PER_YEAR: Record<LOAN_PAYMENT_FREQUENCY, number> = {
  [LOAN_PAYMENT_FREQUENCY.weekly]: 52,
  [LOAN_PAYMENT_FREQUENCY.biweekly]: 26,
  [LOAN_PAYMENT_FREQUENCY.semi_monthly]: 24,
  [LOAN_PAYMENT_FREQUENCY.monthly]: 12,
};

/** Payments per month for a frequency, as a ratio of two integers so callers can scale without drift. */
export const getMonthlyPaymentRatio = ({ frequency }: { frequency: LOAN_PAYMENT_FREQUENCY }) => ({
  numerator: LOAN_PAYMENTS_PER_YEAR[frequency],
  denominator: 12,
});

/** One payment at `frequency` expressed per month (decimal, unrounded), for screens and charts that work in months. */
export const paymentToMonthly = ({
  amount,
  frequency,
}: {
  amount: number;
  frequency: LOAN_PAYMENT_FREQUENCY;
}): number => (amount * LOAN_PAYMENTS_PER_YEAR[frequency]) / 12;

/** Inverse of `paymentToMonthly`: the amount of one payment that adds up to `monthlyAmount` a month. */
export const monthlyToPayment = ({
  monthlyAmount,
  frequency,
}: {
  monthlyAmount: number;
  frequency: LOAN_PAYMENT_FREQUENCY;
}): number => (monthlyAmount * 12) / LOAN_PAYMENTS_PER_YEAR[frequency];

/**
 * Values proposed for a new loan from the account's payment history. Any field is `null`
 * when the history does not support a confident answer; the user confirms or overrides.
 */
export interface LoanSuggestions {
  /** Guessed from the account's name; null when the name gives no hint. */
  loanType: LOAN_TYPE | null;
  paymentFrequency: LOAN_PAYMENT_FREQUENCY | null;
  /** Typical amount of one payment, positive decimal in the account's currency. */
  plannedPayment: number | null;
  /** Most common day of month, for monthly and semi-monthly payments. */
  paymentDayOfMonth: number | null;
  lenderName: string | null;
  /** Payments the suggestion is based on. */
  paymentsConsidered: number;
}

/** Subset of `LOAN_TYPE` the form picker exposes; HELOC-style types need multi-disbursement support first. */
export const SUPPORTED_LOAN_TYPES = [
  LOAN_TYPE.mortgage,
  LOAN_TYPE.auto,
  LOAN_TYPE.student,
  LOAN_TYPE.personal,
] as const;

/**
 * Append-only audit/timeline entries on `LoanDetails.events` (JSONB). `at` is
 * ISO 8601; rate values are APR percent; `null` from/to means "not set". Money
 * fields are decimals at rest, in the loan account's currency; the keys keep the
 * `fromCents`/`toCents` names they had when the amounts were cents, and the API
 * serializer renames them (see `LoanEventApi`). `balance_correction` records a
 * manual outstanding edit (positive amounts) that bypasses the payment flow.
 *
 * Adding an event type: extend this union and the Zod schema. `LoanEventApi` is
 * derived from this union, so the wire shape updates automatically. Only a
 * branch that carries money (`fromCents`/`toCents`) needs a matching case in
 * `serializeLoanEvent` — its exhaustiveness check turns a forgotten rename
 * into a compile error; money-free branches pass through untouched.
 */
export type LoanEvent =
  | { type: 'rate_change'; at: string; from: number; to: number }
  | { type: 'term_change'; at: string; from: number | null; to: number | null; reason?: string }
  | { type: 'planned_payment_change'; at: string; fromCents: number | null; toCents: number | null }
  | { type: 'balance_correction'; at: string; fromCents: number; toCents: number }
  | { type: 'note'; at: string; text: string }
  | { type: 'paid_off'; at: string };

export type LoanEventType = LoanEvent['type'];

/**
 * Renames the `fromCents`/`toCents` money fields of a single event
 * branch to the `from`/`to` the API emits; every other field passes
 * through unchanged. Distributes over a union of branches.
 */
type LoanEventBranchToApi<T> = T extends unknown
  ? { [K in keyof T as K extends 'fromCents' ? 'from' : K extends 'toCents' ? 'to' : K]: T[K] }
  : never;

/**
 * Wire shape of `LoanEvent`, derived mechanically: the `fromCents`/`toCents`
 * fields become `from`/`to`. Never hand-edit — it tracks `LoanEvent`.
 */
export type LoanEventApi = LoanEventBranchToApi<LoanEvent>;

/**
 * Why forward-looking projection metrics are unavailable: no planned payment
 * set vs. a payment mathematically too small to amortize.
 */
export type LoanProjectionWarning = 'no_planned_payment' | 'payment_below_interest';

/** Progress metrics available in every projection state. Decimals per the decimals-in-API convention. */
interface LoanProjectionProgress {
  /** Cumulative principal paid down to date (originalPrincipal − currentBalance). */
  paidToDate: number;
  /** 0..100 — paidToDate / originalPrincipal × 100. */
  paidToDatePercent: number;
  /** Interest accruing on the current balance over the next month at the current APR. */
  monthlyInterest: number;
}

/**
 * A settled loan (balance at or below zero). Forward-looking figures collapse:
 * no payoff date, zero months and interest remaining, no monthly principal.
 */
interface PaidOffLoanProjection extends LoanProjectionProgress {
  isPaidOff: true;
  warning: null;
  payoffDate: null;
  monthsRemaining: number;
  totalInterestRemaining: number;
  /**
   * Amortization-schedule ESTIMATE of interest paid so far. A paid-off loan
   * reports the scheduled interest for the months it was actually open (the
   * full lifetime figure when the open duration is unknown). Null when
   * termMonths is unset. Payments are recorded as 100% principal — no actual
   * interest split is stored — so this is derived, not measured.
   */
  estimatedInterestPaid: number | null;
  monthlyPrincipal: null;
}

/**
 * An active loan with no usable payoff trajectory: either no planned payment is
 * set, or the payment is too small to amortize. Every forward-looking metric is
 * null; `warning` says which case applies.
 */
interface StalledLoanProjection extends LoanProjectionProgress {
  isPaidOff: false;
  warning: LoanProjectionWarning;
  payoffDate: null;
  monthsRemaining: null;
  totalInterestRemaining: null;
  estimatedInterestPaid: null;
  monthlyPrincipal: null;
}

/**
 * An active loan on a real payoff trajectory: a planned payment large enough to
 * amortize within the horizon, so every forward-looking metric is populated.
 */
interface AmortizingLoanProjection extends LoanProjectionProgress {
  isPaidOff: false;
  warning: null;
  /** ISO date (YYYY-MM-DD) when the loan would be paid off at the current trajectory. */
  payoffDate: string;
  monthsRemaining: number;
  /** Total interest still to be paid between now and payoff. */
  totalInterestRemaining: number;
  /**
   * Amortization-schedule ESTIMATE of interest paid so far: scheduled lifetime
   * interest (originalPrincipal amortized over termMonths at interestRate)
   * minus totalInterestRemaining, clamped at 0. Null when termMonths is unset.
   * Payments are recorded as 100% principal — no actual interest split is
   * stored — so this is derived, not measured.
   */
  estimatedInterestPaid: number | null;
  /** plannedPayment − monthlyInterest. */
  monthlyPrincipal: number;
}

/**
 * Forward-looking payoff projection for a loan. A discriminated union over
 * `isPaidOff`/`warning` so contradictory shapes (e.g. a warning alongside a
 * populated payoff date) are unrepresentable. The wire shape is the same set of
 * fields in every branch — only their nullability differs by state.
 */
export type LoanProjection = PaidOffLoanProjection | StalledLoanProjection | AmortizingLoanProjection;

/**
 * Serialized loan-details sidecar. Money fields are decimals; `events` carry the decimal
 * `LoanEventApi` wire shape.
 */
export interface LoanDetailsApiResponse {
  id: RecordId;
  loanType: LOAN_TYPE;
  /** `provider`: the bank reports the balance, so payments and balance corrections are not available. */
  balanceSource: LOAN_BALANCE_SOURCE;
  originalPrincipal: number;
  refOriginalPrincipal: number;
  interestRate: number;
  termMonths: number | null;
  startDate: string;
  balanceAnchorDate: string;
  minPayment: number | null;
  refMinPayment: number | null;
  plannedPayment: number | null;
  refPlannedPayment: number | null;
  paymentFrequency: LOAN_PAYMENT_FREQUENCY;
  paymentDayOfMonth: number | null;
  lenderName: string | null;
  accountNumber: string | null;
  events: LoanEventApi[];
  createdAt: string;
  updatedAt: string;
}

/**
 * A loan response spreads the underlying Account at the top level (a loan IS an
 * Account) with `loanDetails` and `projection` nested alongside, so consumers
 * treat a loan as an Account plus extras instead of a new shape. `id` is the
 * underlying Account id; liability balances arrive negative.
 */
export type LoanApiResponse = AccountApiResponse & {
  loanDetails: LoanDetailsApiResponse;
  projection: LoanProjection;
  /** Payment-leg count; the frontend warns that deletion is blocked before the user confirms. */
  paymentsCount: number;
};

/** One point in a loan's outstanding-balance series, in the loan's native currency. */
export interface LoanBalanceHistoryPoint {
  /** yyyy-MM-dd */
  date: string;
  /**
   * Signed outstanding balance, decimal in the loan's native currency —
   * negative while debt is outstanding, 0 once settled (never positive).
   */
  amount: number;
}

/**
 * 1:1 sidecar on `Accounts` for loan-category accounts (APR, payment plan,
 * lender metadata, event log); the Account still owns the balance (stored
 * negative) and currency. Monetary values are decimals (DECIMAL(36,18)),
 * surfaced as Money via model getters.
 */
export interface LoanDetailsModel {
  id: RecordId;
  accountId: RecordId;
  userId: number;
  /** Sub-type (mortgage, auto, student…) – drives UI grouping only. */
  loanType: LOAN_TYPE;
  /**
   * Lender-issued principal, immutable after create —
   * Account.initialBalance drifts with balance corrections, so this frozen
   * field preserves the amortization reference.
   */
  originalPrincipal: number;
  /** Same value converted to the user's base currency at LoanDetails creation. */
  refOriginalPrincipal: number;
  /** APR as percent, e.g. 3.75. Range [0, 100). DECIMAL at rest; the model getter parses Postgres' string to number. */
  interestRate: number;
  termMonths: number | null;
  startDate: string;
  /**
   * Date the outstanding balance (Account.initialBalance) is asserted as-of;
   * post-anchor payments adjust it, earlier ones are baked into the snapshot.
   * Distinct from startDate (contractual origination, never moves).
   */
  balanceAnchorDate: string;
  minPayment: number | null;
  refMinPayment: number | null;
  plannedPayment: number | null;
  refPlannedPayment: number | null;
  paymentFrequency: LOAN_PAYMENT_FREQUENCY;
  /** Day-of-month [1, 31]. Values 29/30/31 clamp to the last day of short months at display/schedule time. */
  paymentDayOfMonth: number | null;
  lenderName: string | null;
  /** Lender's account/loan identifier as the user records it — last four, full number, or any reference they prefer. No format enforced. */
  accountNumber: string | null;
  /** Append-only audit/timeline; see LoanEvent. */
  events: LoanEvent[];
  createdAt: Date;
  updatedAt: Date;
}
