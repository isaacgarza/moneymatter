import type { MigrationScenarioFile, ScenarioContext } from '../types';

const ID = {
  portfolioA: '00000000-0000-4000-8000-0000000000b1',
  portfolioB: '00000000-0000-4000-8000-0000000000b2',
  portfolioC: '00000000-0000-4000-8000-0000000000b3',
  portfolioTrashed: '00000000-0000-4000-8000-0000000000b4',
  ordinaryAccount: '00000000-0000-4000-8000-0000000000a1',
};

const seedUsers = async ({
  ctx,
  ids,
  defaultCurrency,
}: {
  ctx: ScenarioContext;
  ids: number[];
  defaultCurrency: boolean;
}) => {
  for (const id of ids) {
    await ctx.insert({ table: 'Users', values: { id } });
    if (defaultCurrency) {
      await ctx.insert({
        table: 'UsersCurrencies',
        values: { userId: id, currencyCode: 'USD', isDefaultCurrency: true },
      });
    }
  }
};

const insertPortfolio = ({
  ctx,
  id,
  userId,
  name,
  ...rest
}: { ctx: ScenarioContext; id: string; userId: number; name: string } & Record<string, unknown>) =>
  ctx.insert({ table: 'Portfolios', values: { id, userId, name, ...rest } });

const portfolioAccounts = (ctx: ScenarioContext) =>
  ctx.rows<Record<string, unknown>>(
    `SELECT p."id" AS "portfolioId", a.*
       FROM "Portfolios" p JOIN "Accounts" a ON a."id" = p."accountId" ORDER BY p."id"`,
  );

const scenario: MigrationScenarioFile = {
  migration: '20261204000000-add-portfolio-accounts',
  scenarios: [
    {
      name: 'portfolios of two users, one with a display currency',
      seed: async (ctx) => {
        await seedUsers({ ctx, ids: [1, 2], defaultCurrency: true });
        await insertPortfolio({ ctx, id: ID.portfolioA, userId: 1, name: 'Brokerage', displayCurrencyCode: 'EUR' });
        await insertPortfolio({ ctx, id: ID.portfolioB, userId: 1, name: 'Retirement' });
        await insertPortfolio({ ctx, id: ID.portfolioC, userId: 2, name: 'Crypto' });
      },
      afterUp: async (ctx) => {
        const rows = await portfolioAccounts(ctx);
        ctx.check({ ok: rows.length === 3, label: `every portfolio gets an account, got ${rows.length}` });
        const byPortfolio = (id: string) => rows.find((row) => row.portfolioId === id)!;
        ctx.check({
          ok:
            byPortfolio(ID.portfolioA).name === 'Brokerage' &&
            byPortfolio(ID.portfolioA).userId === 1 &&
            byPortfolio(ID.portfolioC).userId === 2,
          label: 'each account carries its portfolio name and owner',
        });
        ctx.check({
          ok: rows.every((row) => row.accountCategory === 'portfolio' && row.type === 'system'),
          label: 'every account is a system account of the portfolio category',
        });
        ctx.check({
          ok:
            byPortfolio(ID.portfolioA).currencyCode === 'EUR' &&
            byPortfolio(ID.portfolioB).currencyCode === 'USD' &&
            byPortfolio(ID.portfolioC).currencyCode === 'USD',
          label: 'the account takes the display currency, else the default currency',
        });
        ctx.check({
          ok: rows.every(
            (row) =>
              [row.initialBalance, row.currentBalance, row.refInitialBalance, row.refCurrentBalance].every(
                (value) => Number(value) === 0,
              ) && row.excludeFromStats === true,
          ),
          label: 'the accounts hold nothing and are left out of stats',
        });
        ctx.check({
          ok: new Set(rows.map((row) => row.id)).size === 3,
          label: 'no two portfolios share an account',
        });
      },
      afterDown: async (ctx) => {
        const accounts = await ctx.rows<{ n: number }>(
          `SELECT count(*)::int AS n FROM "Accounts" WHERE "accountCategory" = 'portfolio'`,
        );
        ctx.check({ ok: accounts[0]!.n === 0, label: 'down deletes the accounts it created' });
        const columns = await ctx.rows<{ column_name: string }>(
          `SELECT column_name FROM information_schema.columns WHERE table_name = 'Portfolios' AND column_name = 'accountId'`,
        );
        ctx.check({ ok: columns.length === 0, label: 'down drops the column' });
        const portfolios = await ctx.rows<{ n: number }>(`SELECT count(*)::int AS n FROM "Portfolios"`);
        ctx.check({ ok: portfolios[0]!.n === 3, label: 'down keeps every portfolio' });
      },
    },
    {
      name: 'a trashed portfolio and a user with no default currency',
      seed: async (ctx) => {
        await seedUsers({ ctx, ids: [1], defaultCurrency: true });
        await seedUsers({ ctx, ids: [2], defaultCurrency: false });
        await insertPortfolio({
          ctx,
          id: ID.portfolioTrashed,
          userId: 1,
          name: 'Old',
          deletedAt: '2026-10-01T00:00:00Z',
        });
        await insertPortfolio({ ctx, id: ID.portfolioC, userId: 2, name: 'No currency' });
      },
      afterUp: async (ctx) => {
        const rows = await portfolioAccounts(ctx);
        const trashed = rows.find((row) => row.portfolioId === ID.portfolioTrashed)!;
        const noCurrency = rows.find((row) => row.portfolioId === ID.portfolioC)!;
        ctx.check({ ok: trashed.status === 'archived', label: 'a trashed portfolio gets an archived account' });
        ctx.check({ ok: noCurrency.status === 'active', label: 'a live portfolio gets an active account' });
        ctx.check({
          ok: noCurrency.currencyCode === 'USD',
          label: 'a user with no default currency falls back to USD',
        });
      },
    },
    {
      name: 'an ordinary account next to a portfolio',
      seed: async (ctx) => {
        await seedUsers({ ctx, ids: [1], defaultCurrency: true });
        await ctx.insert({
          table: 'Accounts',
          values: {
            id: ID.ordinaryAccount,
            userId: 1,
            name: 'Checking',
            currencyCode: 'USD',
            accountCategory: 'checking',
          },
        });
        await insertPortfolio({ ctx, id: ID.portfolioA, userId: 1, name: 'Brokerage' });
      },
      afterUp: async (ctx) => {
        const accounts = await ctx.rows<{ id: string; accountCategory: string }>(
          `SELECT "id", "accountCategory" FROM "Accounts" ORDER BY "accountCategory"`,
        );
        ctx.check({
          ok: accounts.length === 2 && accounts[0]!.id === ID.ordinaryAccount,
          label: 'the ordinary account is untouched and one account is added',
        });
      },
      afterDown: async (ctx) => {
        const accounts = await ctx.rows<{ id: string }>(`SELECT "id" FROM "Accounts"`);
        ctx.check({
          ok: accounts.length === 1 && accounts[0]!.id === ID.ordinaryAccount,
          label: 'down leaves the ordinary account',
        });
      },
    },
    {
      name: 'a database with no portfolios',
      seed: async () => {},
      afterUp: async (ctx) => {
        const columns = await ctx.rows<{ column_name: string }>(
          `SELECT column_name FROM information_schema.columns WHERE table_name = 'Portfolios' AND column_name = 'accountId'`,
        );
        ctx.check({ ok: columns.length === 1, label: 'adds the column to an empty table' });
      },
    },
  ],
};

export default scenario;
