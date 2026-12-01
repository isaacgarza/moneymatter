import { type AccountModel, type AccountSectionId, type NetWorthFilter, getAccountSection } from '@bt/shared/types';

import { type GroupBaseTotal, accountBaseBalance, isConvertedAccount, isCountedAccount } from './account-totals';

export interface AccountTotals {
  /** Base-currency total of every counted account in each section the accounts carry. */
  sections: Record<Exclude<AccountSectionId, 'investing'>, GroupBaseTotal>;
}

const emptyTotal = (): GroupBaseTotal => ({ total: 0, isApprox: false });

/**
 * The one per-section account roll-up. Every surface that shows a section total reads this, so they
 * cannot disagree: sections come from the account-category registry and the counted accounts from
 * `isCountedAccount`. Net worth is not computed here: the server owns it (`useCurrentNetWorth`), and
 * these section totals are components, not a second net worth.
 */
export const computeAccountTotals = ({
  accounts,
  baseCurrencyCode,
  includeCreditLimit,
}: {
  accounts: AccountModel[];
  baseCurrencyCode: string | undefined;
  includeCreditLimit: boolean;
}): AccountTotals => {
  const sections: AccountTotals['sections'] = {
    banking: emptyTotal(),
    assets: emptyTotal(),
    loans: emptyTotal(),
  };

  for (const account of accounts) {
    if (!isCountedAccount({ account })) continue;

    const section = getAccountSection(account.accountCategory);
    if (section === 'investing') continue;

    sections[section].total += accountBaseBalance({ account, includeCreditLimit });
    if (isConvertedAccount({ account, baseCurrencyCode })) sections[section].isApprox = true;
  }

  return { sections };
};

/**
 * True when the net worth rolls up a converted account: banking always counts, the assets and loans
 * sections only when the net worth filter keeps them.
 */
export const isNetWorthApprox = ({ totals, filter }: { totals: AccountTotals; filter: NetWorthFilter }): boolean =>
  totals.sections.banking.isApprox ||
  (filter.includeVehicles && totals.sections.assets.isApprox) ||
  (filter.includeLoans && totals.sections.loans.isApprox);
