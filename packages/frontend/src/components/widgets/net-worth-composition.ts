import { ACCOUNT_CATEGORIES, type NetWorthFilter, type NetWorthHistoryPoint } from '@bt/shared/types';

export interface NetWorthComponentBalances {
  accountsBalance: number;
  portfoliosBalance: number;
  venturesBalance: number;
  vehiclesBalance: number;
  loansBalance: number;
  totalBalance: number;
}

export function composeNetWorth({
  point,
  settings,
}: {
  point: NetWorthComponentBalances;
  settings: NetWorthFilter;
}): number {
  // With nothing excluded the server-computed total is authoritative.
  if (settings.includeVentures && settings.includeVehicles && settings.includeLoans) {
    return point.totalBalance;
  }

  let total = point.accountsBalance + point.portfoliosBalance;
  if (settings.includeVentures) total += point.venturesBalance;
  if (settings.includeVehicles) total += point.vehiclesBalance;
  // Loan balances are negative: including them subtracts debt, excluding them ignores it.
  if (settings.includeLoans) total += point.loansBalance;
  return total;
}

export interface FilteredNetWorth {
  /** Asset balances per kind; a kind the filter leaves out reads 0. */
  assets: NetWorthHistoryPoint['assets'];
  assetsTotal: number;
  /** Liability balances per kind (≤ 0 unless a loan is overpaid); a kind the filter leaves out reads 0. */
  liabilities: NetWorthHistoryPoint['liabilities'];
  liabilitiesTotal: number;
  netWorth: number;
}

const sumValues = (record: Record<string, number>): number => Object.values(record).reduce((sum, v) => sum + v, 0);

/**
 * One net-worth-history point with the user's include toggles applied. The server splits every
 * account by sign into assets and liabilities, so no surface re-derives that split from accounts:
 * they all read this.
 */
export function filterNetWorthPoint({
  point,
  settings,
}: {
  point: NetWorthHistoryPoint;
  settings: NetWorthFilter;
}): FilteredNetWorth {
  const assets = {
    ...point.assets,
    vehicles: settings.includeVehicles ? point.assets.vehicles : 0,
    ventures: settings.includeVentures ? point.assets.ventures : 0,
  };
  const liabilities = {
    ...point.liabilities,
    [ACCOUNT_CATEGORIES.loan]: settings.includeLoans ? point.liabilities[ACCOUNT_CATEGORIES.loan] : 0,
  };
  const assetsTotal = sumValues(assets);
  const liabilitiesTotal = sumValues(liabilities);

  return { assets, assetsTotal, liabilities, liabilitiesTotal, netWorth: assetsTotal + liabilitiesTotal };
}
