import { type MinorUnits, isLoanCategory } from '@bt/shared/types';
import type Accounts from '@models/accounts.model';
import { getSelfOwnedLoanIds } from '@services/loans/is-managed-loan';

/**
 * Opening balance (minor units at `decimals`) per loan, used to back-fill each loan's
 * pre-anchor days. `refInitialBalance` is the outstanding as-of the anchor date and
 * is immutable on payment, so a payoff dated on the anchor day (which folds the
 * anchor row toward zero) cannot retroactively rewrite the loan balance on earlier
 * days. A loan a bank reports has no anchor — its `refInitialBalance` is the balance
 * at connect time, so back-filling from it would flatten the earlier days — and keeps
 * its own earliest balance row instead. Non-loan accounts are ignored.
 *
 * Shared by every balance history that nets loans (combined balance, net worth) so
 * both back-fill a loan identically.
 */
export const getLoanOpeningMinorByAccount = async ({
  userId,
  accounts,
  decimals,
}: {
  userId: number;
  accounts: Pick<Accounts, 'id' | 'accountCategory' | 'refInitialBalance'>[];
  decimals: number;
}): Promise<Map<string, MinorUnits>> => {
  const selfOwnedLoanIds = await getSelfOwnedLoanIds({ userId });

  return new Map(
    accounts
      .filter((account) => isLoanCategory(account.accountCategory) && !selfOwnedLoanIds.has(account.id))
      .map((account) => [account.id, account.refInitialBalance.toMinorUnits({ decimals })]),
  );
};
