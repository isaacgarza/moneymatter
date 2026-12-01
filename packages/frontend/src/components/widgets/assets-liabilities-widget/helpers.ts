import { ACCOUNT_CATEGORIES } from '@bt/shared/types';

import type { FilteredNetWorth } from '../net-worth-composition';

export type BucketKey = 'investments' | 'cash' | 'vehicles' | 'ventures' | 'loans' | 'creditAndOverdrafts';

export interface Bucket {
  key: BucketKey;
  amount: number;
}

const positiveDesc = ({ buckets }: { buckets: Bucket[] }): Bucket[] =>
  buckets.filter((bucket) => bucket.amount > 0).sort((a, b) => b.amount - a.amount);

const sumBuckets = ({ buckets }: { buckets: Bucket[] }): number =>
  buckets.reduce((total, bucket) => total + bucket.amount, 0);

/**
 * Display buckets for the server's net worth. The server already splits every account by sign into
 * assets and liabilities (an owing card or overdrawn account is a liability, a loan always is), and
 * the include toggles are already applied, so this only orders and relabels: nothing is re-derived
 * from accounts, and the net worth is the server's own.
 */
export const computeAssetsLiabilities = ({ netWorth }: { netWorth: FilteredNetWorth }) => {
  const assets = positiveDesc({
    buckets: [
      { key: 'investments', amount: netWorth.assets.investments },
      { key: 'cash', amount: netWorth.assets.cash },
      { key: 'vehicles', amount: netWorth.assets.vehicles },
      { key: 'ventures', amount: netWorth.assets.ventures },
    ],
  });
  const liabilities = positiveDesc({
    buckets: [
      { key: 'loans', amount: -netWorth.liabilities[ACCOUNT_CATEGORIES.loan] },
      { key: 'creditAndOverdrafts', amount: -netWorth.liabilities[ACCOUNT_CATEGORIES.creditCard] },
    ],
  });

  return {
    assets,
    liabilities,
    assetsTotal: sumBuckets({ buckets: assets }),
    liabilitiesTotal: sumBuckets({ buckets: liabilities }),
    netWorth: netWorth.netWorth,
  };
};

export const formatShareLabel = ({ part, total }: { part: number; total: number }): string => {
  const percent = (part / total) * 100;
  return percent > 0 && percent < 1 ? '<1%' : `${Math.round(percent)}%`;
};
