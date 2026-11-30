import {
  ACCOUNT_STATUSES,
  type AccountModel,
  type AccountSectionId,
  type NetWorthFilter,
  getAccountSection,
} from '@bt/shared/types';

import { type GroupBaseTotal, accountBaseBalance, isConvertedAccount } from './account-totals';

export interface NetWorthTotals extends GroupBaseTotal {
  /** Positive banking balances. Vehicles are reported by their own section. */
  assets: number;
  /** Negative banking balances plus, when loans count, loan balances (<= 0). */
  liabilities: number;
}

export interface AccountTotals {
  /** Base-currency total of every counted account in each section the accounts carry. */
  sections: Record<Exclude<AccountSectionId, 'investing'>, GroupBaseTotal>;
  /**
   * Net worth of accounts: banking always counts; the vehicles (assets) and loans sections count
   * per the shared net worth filter. Portfolios and ventures are not accounts and are added by
   * their own totals.
   */
  netWorth: NetWorthTotals;
}

const emptyTotal = (): GroupBaseTotal => ({ total: 0, isApprox: false });

/** Accounts a roll-up counts: active and owned by the user. Shared-in accounts are someone else's. */
export const isCountedAccount = ({ account }: { account: AccountModel }): boolean =>
  account.status === ACCOUNT_STATUSES.active && account.share?.isOwner !== false;

/**
 * The one account roll-up. Every surface that shows a per-section total or a net worth reads this,
 * so they cannot disagree: sections come from the account-category registry, the include toggles
 * from the shared net worth filter.
 */
export const computeAccountTotals = ({
  accounts,
  filter,
  baseCurrencyCode,
  includeCreditLimit,
}: {
  accounts: AccountModel[];
  filter: NetWorthFilter;
  baseCurrencyCode: string | undefined;
  includeCreditLimit: boolean;
}): AccountTotals => {
  const sections: AccountTotals['sections'] = {
    banking: emptyTotal(),
    assets: emptyTotal(),
    loans: emptyTotal(),
  };
  const netWorth: NetWorthTotals = { total: 0, isApprox: false, assets: 0, liabilities: 0 };

  for (const account of accounts) {
    if (!isCountedAccount({ account })) continue;

    const section = getAccountSection(account.accountCategory);
    if (section === 'investing') continue;

    const balance = accountBaseBalance({ account, includeCreditLimit });
    const isConverted = isConvertedAccount({ account, baseCurrencyCode });

    sections[section].total += balance;
    if (isConverted) sections[section].isApprox = true;

    const isCounted =
      section === 'banking' ||
      (section === 'assets' && filter.includeVehicles) ||
      (section === 'loans' && filter.includeLoans);
    if (!isCounted) continue;

    netWorth.total += balance;
    if (isConverted) netWorth.isApprox = true;
    if (section === 'loans') netWorth.liabilities += balance;
    else if (section === 'banking') {
      if (balance > 0) netWorth.assets += balance;
      else netWorth.liabilities += balance;
    }
  }

  return { sections, netWorth };
};
