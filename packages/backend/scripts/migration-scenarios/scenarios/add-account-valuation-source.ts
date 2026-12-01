import type { MigrationScenarioFile, ScenarioContext } from '../types';

const TABLE = 'AccountValuations';

const insertValuation = ({
  ctx,
  id,
  date,
  source,
}: {
  ctx: ScenarioContext;
  id: string;
  date: string;
  source?: string;
}) =>
  ctx.insert({
    table: TABLE,
    values: {
      id,
      userId: 1,
      accountId: '00000000-0000-4000-8000-0000000000a1',
      date,
      value: 300000,
      note: null,
      ...(source ? { source } : {}),
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
  });

const sources = async (ctx: ScenarioContext) =>
  ctx.rows<{ date: string; source: string }>(`SELECT date::text AS date, source FROM "${TABLE}" ORDER BY date`);

const columnExists = async (ctx: ScenarioContext) =>
  (await ctx.rows(`SELECT 1 FROM information_schema.columns WHERE table_name = '${TABLE}' AND column_name = 'source'`))
    .length === 1;

const scenario: MigrationScenarioFile = {
  migration: '20261205000000-add-account-valuation-source',
  scenarios: [
    {
      name: 'valuations entered before sources existed',
      seed: async (ctx) => {
        await ctx.relaxForeignKeys([TABLE]);
        await insertValuation({ ctx, id: '00000000-0000-4000-8000-000000000001', date: '2025-01-01' });
        await insertValuation({ ctx, id: '00000000-0000-4000-8000-000000000002', date: '2026-01-01' });
      },
      afterUp: async (ctx) => {
        const rows = await sources(ctx);
        ctx.check({ ok: rows.length === 2, label: `keeps both valuations, got ${rows.length}` });
        ctx.check({
          ok: rows.every((row) => row.source === 'manual'),
          label: 'every existing valuation is manual',
        });
      },
      afterDown: async (ctx) => {
        ctx.check({ ok: !(await columnExists(ctx)), label: 'down removes the column' });
        const rows = await ctx.rows(`SELECT id FROM "${TABLE}"`);
        ctx.check({ ok: rows.length === 2, label: `down keeps both valuations, got ${rows.length}` });
      },
    },
    {
      name: 'a database with no valuations',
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
        await insertValuation({ ctx, id: '00000000-0000-4000-8000-000000000009', date: '2026-03-01' });
        await insertValuation({
          ctx,
          id: '00000000-0000-4000-8000-000000000010',
          date: '2026-04-01',
          source: 'appraisal',
        });
        const rows = await sources(ctx);
        ctx.check({ ok: rows[0]?.source === 'manual', label: 'a new valuation defaults to manual' });
        ctx.check({ ok: rows[1]?.source === 'appraisal', label: 'the column takes another source' });

        let rejectedNull = false;
        try {
          await ctx.exec(`UPDATE "${TABLE}" SET "source" = NULL`);
        } catch {
          rejectedNull = true;
        }
        ctx.check({ ok: rejectedNull, label: 'the column refuses null' });
      },
    },
  ],
};

export default scenario;
