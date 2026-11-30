import type { MigrationScenarioFile, ScenarioContext } from '../types';

const OLD = 'Vehicles';
const NEW = 'AssetDetails';

const ID = {
  accountA: '00000000-0000-4000-8000-0000000000a1',
  accountB: '00000000-0000-4000-8000-0000000000a2',
  accountC: '00000000-0000-4000-8000-0000000000a3',
  vehicleA: '00000000-0000-4000-8000-0000000000c1',
  vehicleB: '00000000-0000-4000-8000-0000000000c2',
  vehicleC: '00000000-0000-4000-8000-0000000000c3',
};

const insertVehicle = ({
  ctx,
  id,
  accountId,
  userId = 1,
  ...rest
}: {
  ctx: ScenarioContext;
  id: string;
  accountId: string;
  userId?: number;
} & Record<string, unknown>) =>
  ctx.insert({
    table: OLD,
    values: {
      id,
      accountId,
      userId,
      make: 'Toyota',
      model: 'Camry',
      year: 2020,
      vehicleClass: 'sedan',
      purchasePrice: 30000,
      purchaseDate: '2020-03-01',
      ...rest,
    },
  });

const tableExists = async ({ ctx, name }: { ctx: ScenarioContext; name: string }) =>
  (await ctx.rows(`SELECT 1 FROM information_schema.tables WHERE table_name = '${name}'`)).length === 1;

const vehicles = (ctx: ScenarioContext) => ctx.rows<Record<string, unknown>>(`SELECT * FROM "${NEW}" ORDER BY id`);

const scenario: MigrationScenarioFile = {
  migration: '20261202000000-rename-vehicles-to-asset-details',
  scenarios: [
    {
      name: 'vehicles of two users with every column filled in',
      seed: async (ctx) => {
        await ctx.relaxForeignKeys([OLD]);
        await insertVehicle({
          ctx,
          id: ID.vehicleA,
          accountId: ID.accountA,
          trim: 'XLE',
          currentMileage: 42000,
          depreciationPreset: 'custom',
          customAnnualRatePct: '12.50',
          salvageFloorPct: '15.00',
          valueLastComputedAt: '2026-11-01T00:00:00Z',
        });
        await insertVehicle({
          ctx,
          id: ID.vehicleB,
          accountId: ID.accountB,
          userId: 2,
          make: 'BMW',
          model: 'X5',
          year: 2023,
          vehicleClass: 'luxury',
          purchasePrice: 80000.5,
        });
      },
      afterUp: async (ctx) => {
        ctx.check({ ok: await tableExists({ ctx, name: NEW }), label: 'the table is now AssetDetails' });
        ctx.check({ ok: !(await tableExists({ ctx, name: OLD })), label: 'no table is left named Vehicles' });

        const rows = await vehicles(ctx);
        ctx.check({ ok: rows.length === 2, label: `keeps both rows, got ${rows.length}` });
        const a = rows.find((row) => row.id === ID.vehicleA)!;
        const b = rows.find((row) => row.id === ID.vehicleB)!;
        ctx.check({
          ok:
            a.make === 'Toyota' &&
            a.model === 'Camry' &&
            a.trim === 'XLE' &&
            a.year === 2020 &&
            a.vehicleClass === 'sedan' &&
            a.currentMileage === 42000 &&
            a.depreciationPreset === 'custom',
          label: 'every vehicle column of the first row is unchanged',
        });
        ctx.check({
          ok: Number(a.customAnnualRatePct) === 12.5 && Number(a.salvageFloorPct) === 15 && a.accountId === ID.accountA,
          label: 'rate, floor and account of the first row are unchanged',
        });
        ctx.check({
          ok: Number(a.purchasePrice) === 30000 && Number(b.purchasePrice) === 80000.5 && b.userId === 2,
          label: 'purchase prices and owners are unchanged',
        });
        ctx.check({ ok: a.address === null && b.address === null, label: 'the new address column starts empty' });
      },
      afterDown: async (ctx) => {
        ctx.check({ ok: await tableExists({ ctx, name: OLD }), label: 'down restores the Vehicles table' });
        const rows = await ctx.rows<Record<string, unknown>>(`SELECT * FROM "${OLD}" ORDER BY id`);
        ctx.check({ ok: rows.length === 2 && rows[0]!.make === 'Toyota', label: 'down keeps the rows' });
        ctx.check({
          ok: !('address' in rows[0]!),
          label: 'down removes the address column',
        });
      },
    },
    {
      name: 'a vehicle with a valuation log',
      seed: async (ctx) => {
        await ctx.relaxForeignKeys([OLD, 'AccountValuations']);
        await insertVehicle({ ctx, id: ID.vehicleC, accountId: ID.accountC });
        await ctx.insert({
          table: 'AccountValuations',
          values: { accountId: ID.accountC, date: '2026-06-01', value: 21000.25, userId: 1 },
        });
        await ctx.insert({
          table: 'AccountValuations',
          values: { accountId: ID.accountC, date: '2026-10-01', value: 19500, userId: 1 },
        });
      },
      afterUp: async (ctx) => {
        const [vehicle] = await vehicles(ctx);
        ctx.check({ ok: vehicle?.accountId === ID.accountC, label: 'the vehicle keeps its account' });
        // The log is keyed by the account, not by the table, so the rename leaves it as it was.
        const log = await ctx.rows<{ date: string; value: string }>(
          `SELECT date::text AS date, value FROM "AccountValuations" WHERE "accountId" = '${ID.accountC}' ORDER BY date`,
        );
        ctx.check({
          ok: log.length === 2 && Number(log[0]!.value) === 21000.25 && Number(log[1]!.value) === 19500,
          label: 'the valuation log is untouched',
        });
      },
    },
    {
      name: 'a database with no vehicles',
      seed: async () => {},
      afterUp: async (ctx) => {
        ctx.check({ ok: await tableExists({ ctx, name: NEW }), label: 'renames an empty table' });
        const columns = await ctx.rows<{ column_name: string; is_nullable: string }>(
          `SELECT column_name, is_nullable FROM information_schema.columns WHERE table_name = '${NEW}'`,
        );
        const nullable = (name: string) => columns.find((column) => column.column_name === name)?.is_nullable;
        ctx.check({
          ok: ['make', 'model', 'year', 'vehicleClass', 'address'].every((column) => nullable(column) === 'YES'),
          label: 'make, model, year, class and address accept null',
        });
        ctx.check({ ok: nullable('purchasePrice') === 'NO', label: 'the shared valuation columns stay required' });
      },
      afterDown: async (ctx) => {
        ctx.check({ ok: await tableExists({ ctx, name: OLD }), label: 'down restores an empty Vehicles table' });
      },
    },
    {
      name: 'a row that is not a vehicle blocks down',
      seed: async () => {},
      afterUp: async (ctx) => {
        // A real estate row: no make, model, year or class.
        await ctx.relaxForeignKeys([NEW]);
        await ctx.insert({
          table: NEW,
          values: {
            accountId: ID.accountA,
            userId: 1,
            purchasePrice: 250000,
            purchaseDate: '2024-05-01',
            address: '1 Main St',
          },
        });
        const [row] = await vehicles(ctx);
        ctx.check({
          ok: row?.address === '1 Main St' && row.make === null && row.vehicleClass === null,
          label: 'a row without vehicle fields is accepted, and is not given a class',
        });

        // `down` would have to invent a make, model, year and class for it, so it refuses and changes nothing.
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const migration = require('../../../src/migrations/20261202000000-rename-vehicles-to-asset-details');
        let refusal = '';
        try {
          await migration.down(ctx.sequelize.getQueryInterface());
        } catch (error) {
          refusal = error instanceof Error ? error.message : String(error);
        }
        ctx.check({
          ok: /not vehicles/.test(refusal),
          label: `down refuses while such a row exists, got "${refusal}"`,
        });
        ctx.check({ ok: await tableExists({ ctx, name: NEW }), label: 'a refused down leaves the table renamed' });
      },
    },
  ],
};

export default scenario;
