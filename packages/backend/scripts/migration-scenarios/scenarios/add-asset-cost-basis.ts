import type { MigrationScenarioFile, ScenarioContext } from '../types';

const TABLE = 'AssetDetails';

const insertAsset = ({ ctx, n, costBasis }: { ctx: ScenarioContext; n: number; costBasis?: number }) =>
  ctx.insert({
    table: TABLE,
    values: {
      id: `00000000-0000-4000-8000-00000000000${n}`,
      accountId: `00000000-0000-4000-8000-0000000000a${n}`,
      userId: 1,
      purchasePrice: 300000.5,
      purchaseDate: '2020-03-01',
      address: null,
      ...(costBasis === undefined ? {} : { costBasis }),
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
  });

const bases = async (ctx: ScenarioContext) =>
  ctx.rows<{ purchasePrice: string; costBasis: string | null }>(
    `SELECT "purchasePrice", "costBasis" FROM "${TABLE}" ORDER BY id`,
  );

const columnExists = async (ctx: ScenarioContext) =>
  (
    await ctx.rows(
      `SELECT 1 FROM information_schema.columns WHERE table_name = '${TABLE}' AND column_name = 'costBasis'`,
    )
  ).length === 1;

const scenario: MigrationScenarioFile = {
  migration: '20261206000000-add-asset-cost-basis',
  scenarios: [
    {
      name: 'assets that existed before the column',
      seed: async (ctx) => {
        await ctx.relaxForeignKeys([TABLE]);
        await insertAsset({ ctx, n: 1 });
        await insertAsset({ ctx, n: 2 });
      },
      afterUp: async (ctx) => {
        const rows = await bases(ctx);
        ctx.check({ ok: rows.length === 2, label: `keeps both assets, got ${rows.length}` });
        ctx.check({
          ok: rows.every((row) => row.costBasis === null),
          label: 'every existing asset has no cost basis, so it reads as the purchase price',
        });
        ctx.check({
          ok: rows.every((row) => Number(row.purchasePrice) === 300000.5),
          label: 'purchase prices are untouched',
        });
      },
      afterDown: async (ctx) => {
        ctx.check({ ok: !(await columnExists(ctx)), label: 'down removes the column' });
        const rows = await ctx.rows(`SELECT id FROM "${TABLE}"`);
        ctx.check({ ok: rows.length === 2, label: `down keeps both assets, got ${rows.length}` });
      },
    },
    {
      name: 'a database with no assets',
      seed: async () => {},
      afterUp: async (ctx) => {
        ctx.check({ ok: await columnExists(ctx), label: 'adds the column to an empty table' });
      },
      afterDown: async (ctx) => {
        ctx.check({ ok: !(await columnExists(ctx)), label: 'down removes the column from an empty table' });
      },
    },
    {
      name: 'rows written after the migration',
      seed: async (ctx) => {
        await ctx.relaxForeignKeys([TABLE]);
      },
      afterUp: async (ctx) => {
        await insertAsset({ ctx, n: 1, costBasis: 120000.25 });
        await insertAsset({ ctx, n: 2 });
        const rows = await bases(ctx);
        ctx.check({ ok: Number(rows[0]?.costBasis) === 120000.25, label: 'the column keeps a decimal amount' });
        ctx.check({ ok: rows[1]?.costBasis === null, label: 'the column stays empty when not set' });
      },
    },
  ],
};

export default scenario;
