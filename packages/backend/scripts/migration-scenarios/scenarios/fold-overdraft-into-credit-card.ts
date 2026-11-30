import type { MigrationScenarioFile, ScenarioContext } from '../types';

const TABLE = 'Accounts';

const insertAccount = ({
  ctx,
  id,
  userId = 1,
  accountCategory,
  name = `Account ${id}`,
}: {
  ctx: ScenarioContext;
  id: string;
  userId?: number;
  accountCategory: string;
  name?: string;
}) => ctx.insert({ table: TABLE, values: { id, userId, accountCategory, name } });

const categories = async (ctx: ScenarioContext) =>
  Object.fromEntries(
    (await ctx.rows<{ id: string; accountCategory: string }>(`SELECT id, "accountCategory" FROM "${TABLE}"`)).map(
      (row) => [row.id, row.accountCategory],
    ),
  );

const ID = {
  overdraftA: '00000000-0000-4000-8000-0000000000a1',
  overdraftB: '00000000-0000-4000-8000-0000000000a2',
  card: '00000000-0000-4000-8000-0000000000b1',
  checking: '00000000-0000-4000-8000-0000000000b2',
  loan: '00000000-0000-4000-8000-0000000000b3',
  vehicle: '00000000-0000-4000-8000-0000000000b4',
};

const scenario: MigrationScenarioFile = {
  migration: '20261201000000-fold-overdraft-into-credit-card',
  scenarios: [
    {
      name: 'overdraft accounts of two users beside every other kind of account',
      seed: async (ctx) => {
        await ctx.relaxForeignKeys([TABLE]);
        await insertAccount({ ctx, id: ID.overdraftA, accountCategory: 'overdraft', name: 'Overdraft' });
        await insertAccount({ ctx, id: ID.overdraftB, userId: 2, accountCategory: 'overdraft' });
        await insertAccount({ ctx, id: ID.card, accountCategory: 'credit-card' });
        await insertAccount({ ctx, id: ID.checking, accountCategory: 'checking' });
        await insertAccount({ ctx, id: ID.loan, accountCategory: 'loan' });
        await insertAccount({ ctx, id: ID.vehicle, accountCategory: 'vehicle' });
      },
      afterUp: async (ctx) => {
        const byId = await categories(ctx);
        ctx.check({
          ok: byId[ID.overdraftA] === 'credit-card' && byId[ID.overdraftB] === 'credit-card',
          label: `both overdraft accounts become credit cards, got ${byId[ID.overdraftA]} and ${byId[ID.overdraftB]}`,
        });
        ctx.check({
          ok:
            byId[ID.card] === 'credit-card' &&
            byId[ID.checking] === 'checking' &&
            byId[ID.loan] === 'loan' &&
            byId[ID.vehicle] === 'vehicle',
          label: 'every other category is untouched',
        });
        const [kept] = await ctx.rows<{ name: string; userId: number }>(
          `SELECT name, "userId" FROM "${TABLE}" WHERE id = '${ID.overdraftA}'`,
        );
        ctx.check({ ok: kept?.name === 'Overdraft' && kept.userId === 1, label: 'name and owner are untouched' });
        const leftover = await ctx.rows(`SELECT 1 FROM "${TABLE}" WHERE "accountCategory" = 'overdraft'`);
        ctx.check({ ok: leftover.length === 0, label: 'no account is left on the removed category' });
      },
      // `down` cannot tell a moved account from a card that was always a card, so it changes nothing.
      afterDown: async (ctx) => {
        const byId = await categories(ctx);
        ctx.check({
          ok: byId[ID.overdraftA] === 'credit-card' && byId[ID.card] === 'credit-card',
          label: 'down leaves the moved accounts as credit cards',
        });
      },
    },
    {
      name: 'no overdraft accounts',
      seed: async (ctx) => {
        await ctx.relaxForeignKeys([TABLE]);
        await insertAccount({ ctx, id: ID.card, accountCategory: 'credit-card' });
        await insertAccount({ ctx, id: ID.checking, accountCategory: 'checking' });
      },
      afterUp: async (ctx) => {
        const byId = await categories(ctx);
        ctx.check({
          ok: byId[ID.card] === 'credit-card' && byId[ID.checking] === 'checking',
          label: 'accounts are untouched',
        });
      },
    },
    {
      name: 'a database with no accounts',
      seed: async () => {},
      afterUp: async (ctx) => {
        const accounts = await ctx.rows(`SELECT 1 FROM "${TABLE}"`);
        ctx.check({ ok: accounts.length === 0, label: 'runs on an empty table' });
      },
    },
  ],
};

export default scenario;
