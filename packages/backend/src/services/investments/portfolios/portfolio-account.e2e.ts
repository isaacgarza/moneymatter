import { ACCOUNT_CATEGORIES, ACCOUNT_STATUSES, asDecimal, TRANSACTION_TYPES } from '@bt/shared/types';
import { describe, expect, it } from '@jest/globals';
import * as helpers from '@tests/helpers';

const accountOf = async (accountId: string | null) => {
  const accounts = await helpers.getAccounts();
  return accounts.find((account) => account.id === accountId);
};

describe('Portfolio accounts', () => {
  it('gives a new portfolio an empty account that is left out of stats', async () => {
    const portfolio = await helpers.createPortfolio({ payload: { name: 'Brokerage' }, raw: true });

    expect(portfolio.accountId).toEqual(expect.any(String));
    const account = await accountOf(portfolio.accountId);
    expect(account).toBeDefined();
    expect(account!.name).toBe('Brokerage');
    expect(account!.accountCategory).toBe(ACCOUNT_CATEGORIES.portfolio);
    expect(account!.status).toBe(ACCOUNT_STATUSES.active);
    expect(account!.excludeFromStats).toBe(true);
    expect(Number(account!.currentBalance)).toBe(0);
    expect(Number(account!.refCurrentBalance)).toBe(0);
  });

  it('puts the account in the currency the portfolio displays', async () => {
    await helpers.addUserCurrencies({ currencyCodes: ['EUR'] });

    const portfolio = await helpers.createPortfolio({ payload: { displayCurrencyCode: 'EUR' }, raw: true });

    expect((await accountOf(portfolio.accountId))!.currencyCode).toBe('EUR');
  });

  it('renames the account with the portfolio', async () => {
    const portfolio = await helpers.createPortfolio({ payload: { name: 'Old name' }, raw: true });

    await helpers.updatePortfolio({ portfolioId: portfolio.id, payload: { name: 'New name' }, raw: true });

    expect((await accountOf(portfolio.accountId))!.name).toBe('New name');
  });

  it('archives the account when the portfolio is trashed, and brings it back on restore', async () => {
    const portfolio = await helpers.createPortfolio({ raw: true });

    await helpers.deletePortfolio({ portfolioId: portfolio.id, raw: true });
    expect((await accountOf(portfolio.accountId))!.status).toBe(ACCOUNT_STATUSES.archived);

    await helpers.restorePortfolio({ portfolioId: portfolio.id, raw: true });
    expect((await accountOf(portfolio.accountId))!.status).toBe(ACCOUNT_STATUSES.active);
  });

  it('removes the account when the portfolio is deleted for good', async () => {
    const portfolio = await helpers.createPortfolio({ raw: true });

    await helpers.deletePortfolio({ portfolioId: portfolio.id, force: true, raw: true });

    expect(await accountOf(portfolio.accountId)).toBeUndefined();
  });

  it('does not change what net worth counts', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const snapshot = () =>
      helpers.getNetWorthHistory({ from: day, to: day, granularity: 'monthly', raw: true }).then((r) => r.points[0]!);
    const before = await snapshot();

    await helpers.createPortfolio({ raw: true });

    const after = await snapshot();
    expect(after.assetsTotal).toBe(before.assetsTotal);
    expect(after.netWorth).toBe(before.netWorth);
  });

  describe('Balance', () => {
    const baseCode = () => global.BASE_CURRENCY.code;
    const deposit = ({ portfolioId, amount }: { portfolioId: string; amount: string }) =>
      helpers.updatePortfolioBalance({
        portfolioId,
        currencyCode: baseCode(),
        setAvailableCash: amount,
        setTotalCash: amount,
        raw: true,
      });

    it('follows the portfolio value as cash is added', async () => {
      const portfolio = await helpers.createPortfolio({ raw: true });

      await deposit({ portfolioId: portfolio.id, amount: '1500' });

      const account = (await accountOf(portfolio.accountId))!;
      expect(Number(account.currentBalance)).toBe(1500);
      expect(Number(account.refCurrentBalance)).toBe(1500);
      expect(account.excludeFromStats).toBe(true);
    });

    it('is zero while the portfolio is in the trash and returns on restore', async () => {
      const portfolio = await helpers.createPortfolio({ raw: true });
      await deposit({ portfolioId: portfolio.id, amount: '800' });

      await helpers.deletePortfolio({ portfolioId: portfolio.id, raw: true });
      expect(Number((await accountOf(portfolio.accountId))!.currentBalance)).toBe(0);

      await helpers.restorePortfolio({ portfolioId: portfolio.id, raw: true });
      expect(Number((await accountOf(portfolio.accountId))!.currentBalance)).toBe(800);
    });

    it('is written in the new currency when the portfolio display currency changes', async () => {
      await helpers.addUserCurrencies({ currencyCodes: ['EUR'] });
      const portfolio = await helpers.createPortfolio({ raw: true });
      await deposit({ portfolioId: portfolio.id, amount: '1000' });

      await helpers.updatePortfolio({ portfolioId: portfolio.id, payload: { displayCurrencyCode: 'EUR' }, raw: true });

      const account = (await accountOf(portfolio.accountId))!;
      expect(account.currencyCode).toBe('EUR');
      // The reference amount stays the base-currency value; the native amount is what that is in EUR.
      expect(Number(account.refCurrentBalance)).toBe(1000);
      expect(Number(account.currentBalance)).toBeGreaterThan(0);
      expect(Number(account.currentBalance)).not.toBe(1000);
    });

    it('does not make net worth count the portfolio twice', async () => {
      const day = new Date().toISOString().slice(0, 10);
      const snapshot = () =>
        helpers.getNetWorthHistory({ from: day, to: day, granularity: 'monthly', raw: true }).then((r) => r.points[0]!);
      const before = await snapshot();
      const portfolio = await helpers.createPortfolio({ raw: true });

      await deposit({ portfolioId: portfolio.id, amount: '1000' });

      const after = await snapshot();
      expect(after.assetsTotal - before.assetsTotal).toBeCloseTo(1000, 2);
      expect(after.netWorth - before.netWorth).toBeCloseTo(1000, 2);
    });
  });

  describe('Write guards', () => {
    it('refuses to count the account in stats', async () => {
      const portfolio = await helpers.createPortfolio({ raw: true });

      const response = await helpers.updateAccount({
        id: portfolio.accountId!,
        payload: { excludeFromStats: false },
        raw: false,
      });

      expect(response.statusCode).toBe(422);
      expect((await accountOf(portfolio.accountId))!.excludeFromStats).toBe(true);
    });

    it('rejects a transaction on the account', async () => {
      const portfolio = await helpers.createPortfolio({ raw: true });

      const response = await helpers.createTransaction({
        payload: helpers.buildTransactionPayload({
          accountId: portfolio.accountId!,
          transactionType: TRANSACTION_TYPES.expense,
        }),
        raw: false,
      });

      expect(response.statusCode).toBe(422);
    });

    it('rejects a balance edit, a balance adjustment, a category change and a delete of the account', async () => {
      const portfolio = await helpers.createPortfolio({ raw: true });
      const accountId = portfolio.accountId!;

      const balance = await helpers.makeRequest({
        method: 'put',
        url: `/accounts/${accountId}`,
        payload: { currentBalance: 10 },
      });
      expect(balance.statusCode).toBe(422);

      const adjustment = await helpers.balanceAdjustment({
        id: accountId,
        payload: { targetBalance: asDecimal(10) },
        raw: false,
      });
      expect(adjustment.statusCode).toBe(422);

      const category = await helpers.updateAccount({
        id: accountId,
        payload: { accountCategory: ACCOUNT_CATEGORIES.checking },
        raw: false,
      });
      expect(category.statusCode).toBe(422);

      const deletion = await helpers.deleteAccount({ id: accountId, raw: false });
      expect(deletion.statusCode).toBe(422);

      expect(await accountOf(accountId)).toBeDefined();
    });

    it('refuses to create a portfolio account through the generic accounts endpoint', async () => {
      const response = await helpers.createAccount({
        payload: helpers.buildAccountPayload({ accountCategory: ACCOUNT_CATEGORIES.portfolio }),
        raw: false,
      });

      expect(response.statusCode).toBe(422);
    });
  });
});
