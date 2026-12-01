import type { MigrationScenarioFile, ScenarioContext } from '../types';

const TABLE = 'AssetDetails';

interface Sale {
  soldDate: string;
  salePrice: number;
  sellingCosts: number;
}

const insertAsset = ({ ctx, n, sale }: { ctx: ScenarioContext; n: number; sale?: Sale }) =>
  ctx.insert({
    table: TABLE,
    values: {
      id: `00000000-0000-4000-8000-00000000000${n}`,
      accountId: `00000000-0000-4000-8000-0000000000a${n}`,
      userId: 1,
      purchasePrice: 300000.5,
      purchaseDate: '2020-03-01',
      address: null,
      ...(sale ?? {}),
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
  });

const sales = async (ctx: ScenarioContext) =>
  ctx.rows<{ purchasePrice: string; soldDate: string | null; salePrice: string | null; sellingCosts: string | null }>(
    `SELECT "purchasePrice", "soldDate"::text AS "soldDate", "salePrice", "sellingCosts" FROM "${TABLE}" ORDER BY id`,
  );

const columnExists = async (ctx: ScenarioContext, column: string) =>
  (
    await ctx.rows(
      `SELECT 1 FROM information_schema.columns WHERE table_name = '${TABLE}' AND column_name = '${column}'`,
    )
  ).length === 1;

const scenario: MigrationScenarioFile = {
  migration: '20261207000000-add-asset-sale',
  scenarios: [
    {
      name: 'assets that existed before the sale columns',
      seed: async (ctx) => {
        await ctx.relaxForeignKeys([TABLE]);
        await insertAsset({ ctx, n: 1 });
        await insertAsset({ ctx, n: 2 });
      },
      afterUp: async (ctx) => {
        const rows = await sales(ctx);
        ctx.check({ ok: rows.length === 2, label: `keeps both assets, got ${rows.length}` });
        ctx.check({
          ok: rows.every((row) => row.soldDate === null && row.salePrice === null && row.sellingCosts === null),
          label: 'every existing asset is unsold, with no sale details',
        });
        ctx.check({
          ok: rows.every((row) => Number(row.purchasePrice) === 300000.5),
          label: 'purchase prices are untouched',
        });
      },
      afterDown: async (ctx) => {
        for (const column of ['soldDate', 'salePrice', 'sellingCosts']) {
          ctx.check({ ok: !(await columnExists(ctx, column)), label: `down removes ${column}` });
        }
        const rows = await ctx.rows(`SELECT id FROM "${TABLE}"`);
        ctx.check({ ok: rows.length === 2, label: `down keeps both assets, got ${rows.length}` });
      },
    },
    {
      name: 'a database with no assets',
      seed: async () => {},
      afterUp: async (ctx) => {
        for (const column of ['soldDate', 'salePrice', 'sellingCosts']) {
          ctx.check({ ok: await columnExists(ctx, column), label: `adds ${column} to an empty table` });
        }
      },
      afterDown: async (ctx) => {
        ctx.check({
          ok: !(await columnExists(ctx, 'soldDate')),
          label: 'down removes the columns from an empty table',
        });
      },
    },
    {
      name: 'rows written after the migration',
      seed: async (ctx) => {
        await ctx.relaxForeignKeys([TABLE]);
      },
      afterUp: async (ctx) => {
        await insertAsset({ ctx, n: 1, sale: { soldDate: '2026-11-01', salePrice: 350000.75, sellingCosts: 12000.5 } });
        await insertAsset({ ctx, n: 2 });
        const rows = await sales(ctx);
        ctx.check({ ok: rows[0]?.soldDate === '2026-11-01', label: 'the sale day is kept' });
        ctx.check({
          ok: Number(rows[0]?.salePrice) === 350000.75 && Number(rows[0]?.sellingCosts) === 12000.5,
          label: 'the sale amounts keep their decimals',
        });
        ctx.check({ ok: rows[1]?.soldDate === null, label: 'the columns stay empty when not set' });
      },
    },
  ],
};

export default scenario;
