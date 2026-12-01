import {
  ACCOUNT_LINK_RELATIONS,
  type AccountLinkApiResponse,
  type AccountModel,
  computeEquity,
} from '@bt/shared/types';

/** The loans a link says secure the asset, in link order; a link to an account the user cannot see is skipped. */
export const getSecuredLoans = ({
  assetAccountId,
  links,
  accountsRecord,
}: {
  assetAccountId: string;
  links: AccountLinkApiResponse[];
  accountsRecord: Record<string, AccountModel>;
}): { link: AccountLinkApiResponse; loan: AccountModel }[] =>
  links
    .filter((item) => item.toAccountId === assetAccountId && item.relation === ACCOUNT_LINK_RELATIONS.securedBy)
    .flatMap((item) => {
      const loan = accountsRecord[item.fromAccountId];
      return loan ? [{ link: item, loan }] : [];
    });

/**
 * Equity in the base currency from the accounts' reference balances, or null when no loan secures the
 * asset (an asset with no debt has no equity figure worth showing beside its value).
 */
export const getAssetEquity = ({
  assetAccountId,
  links,
  accountsRecord,
}: {
  assetAccountId: string;
  links: AccountLinkApiResponse[];
  accountsRecord: Record<string, AccountModel>;
}): number | null => {
  const loans = getSecuredLoans({ assetAccountId, links, accountsRecord });
  if (!loans.length) return null;

  return computeEquity({
    assetValue: accountsRecord[assetAccountId]?.refCurrentBalance ?? 0,
    loanBalances: loans.map(({ loan }) => loan.refCurrentBalance),
  });
};
