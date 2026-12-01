import type { RecordId } from './record-id';

/**
 * Where a valuation came from. `manual` is the user's own figure (the default, and every entry that
 * existed before sources); `appraisal` is a professional or official value; `estimate` is an
 * automated or third-party guess; `sale` is the zero entry written when the asset is sold, which only
 * selling writes.
 */
export enum ACCOUNT_VALUATION_SOURCES {
  manual = 'manual',
  appraisal = 'appraisal',
  estimate = 'estimate',
  sale = 'sale',
}

/** The sources a user may pick when stating a value. */
export const ACCOUNT_VALUATION_USER_SOURCES = [
  ACCOUNT_VALUATION_SOURCES.manual,
  ACCOUNT_VALUATION_SOURCES.appraisal,
  ACCOUNT_VALUATION_SOURCES.estimate,
] as const;

export interface AccountValuationApiResponse {
  id: RecordId;
  accountId: RecordId;
  /** yyyy-MM-dd */
  date: string;
  /** What the account is worth on `date`, in the account's currency. */
  value: number;
  note: string | null;
  source: ACCOUNT_VALUATION_SOURCES;
}
