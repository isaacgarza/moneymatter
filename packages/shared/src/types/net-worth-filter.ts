/**
 * Which optional components count toward the user's net worth. Accounts and portfolios always
 * count; these three are the ones a user may leave out. Every net worth figure reads this one
 * setting, so two surfaces can never disagree on what "net worth" contains.
 */
export interface NetWorthFilter {
  includeVentures: boolean;
  includeVehicles: boolean;
  includeLoans: boolean;
}

/** What the user has saved. A missing key means the default. */
export type StoredNetWorthFilter = Partial<NetWorthFilter>;

/** Everything counts until the user leaves a component out. */
export const NET_WORTH_FILTER_DEFAULTS: NetWorthFilter = {
  includeVentures: true,
  includeVehicles: true,
  includeLoans: true,
};
