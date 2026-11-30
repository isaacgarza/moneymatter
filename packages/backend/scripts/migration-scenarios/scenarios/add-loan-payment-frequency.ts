import type { MigrationScenarioFile, ScenarioContext } from '../types';

const TABLE = 'LoanDetails';

const insertLoan = ({
  ctx,
  id,
  balanceSource,
  interestRate = 6,
}: {
  ctx: ScenarioContext;
  id: string;
  balanceSource: string;
  interestRate?: number;
}) =>
  ctx.insert({
    table: TABLE,
    values: {
      id,
      accountId: id,
      userId: 1,
      loanType: 'mortgage',
      balanceSource,
      originalPrincipal: 200000,
      refOriginalPrincipal: 200000,
      interestRate,
      startDate: '2020-06-15',
      balanceAnchorDate: '2020-06-15',
      events: [],
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
  });

const frequencies = async (ctx: ScenarioContext) =>
  ctx.rows<{ id: string; paymentFrequency: string; balanceSource: string; interestRate: string }>(
    `SELECT id, "paymentFrequency", "balanceSource", "interestRate" FROM "${TABLE}" ORDER BY id`,
  );

const columnExists = async (ctx: ScenarioContext) =>
  (
    await ctx.rows(
      `SELECT 1 FROM information_schema.columns WHERE table_name = '${TABLE}' AND column_name = 'paymentFrequency'`,
    )
  ).length === 1;

const scenario: MigrationScenarioFile = {
  migration: '20261130000000-add-loan-payment-frequency',
  scenarios: [
    {
      name: 'loans of every balance source that existed before the column',
      seed: async (ctx) => {
        await ctx.relaxForeignKeys([TABLE]);
        await insertLoan({ ctx, id: '00000000-0000-4000-8000-000000000001', balanceSource: 'engine' });
        await insertLoan({
          ctx,
          id: '00000000-0000-4000-8000-000000000002',
          balanceSource: 'provider',
          interestRate: 4.25,
        });
        await insertLoan({ ctx, id: '00000000-0000-4000-8000-000000000003', balanceSource: 'manual' });
      },
      afterUp: async (ctx) => {
        const loans = await frequencies(ctx);
        ctx.check({ ok: loans.length === 3, label: `keeps all three loans, got ${loans.length}` });
        ctx.check({
          ok: loans.every((loan) => loan.paymentFrequency === 'monthly'),
          label: 'every existing loan is paid monthly',
        });
        ctx.check({
          ok: loans.map((loan) => loan.balanceSource).join() === 'engine,provider,manual',
          label: 'balance sources are untouched',
        });
        ctx.check({ ok: Number(loans[1]?.interestRate) === 4.25, label: 'other columns are untouched' });
      },
      afterDown: async (ctx) => {
        ctx.check({ ok: !(await columnExists(ctx)), label: 'down removes the column' });
        const loans = await ctx.rows(`SELECT id FROM "${TABLE}"`);
        ctx.check({ ok: loans.length === 3, label: `down keeps all three loans, got ${loans.length}` });
      },
    },
    {
      name: 'a database with no loans',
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
        await insertLoan({ ctx, id: '00000000-0000-4000-8000-000000000009', balanceSource: 'engine' });
        const [loan] = await frequencies(ctx);
        ctx.check({ ok: loan?.paymentFrequency === 'monthly', label: 'a new loan defaults to monthly' });

        await ctx.exec(`UPDATE "${TABLE}" SET "paymentFrequency" = 'weekly'`);
        const [updated] = await frequencies(ctx);
        ctx.check({ ok: updated?.paymentFrequency === 'weekly', label: 'the column takes another frequency' });

        let rejectedNull = false;
        try {
          await ctx.exec(`UPDATE "${TABLE}" SET "paymentFrequency" = NULL`);
        } catch {
          rejectedNull = true;
        }
        ctx.check({ ok: rejectedNull, label: 'the column refuses null' });
      },
    },
  ],
};

export default scenario;
