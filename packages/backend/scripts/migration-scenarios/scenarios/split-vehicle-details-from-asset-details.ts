import type { MigrationScenarioFile, ScenarioContext } from '../types';

const ID = {
  accountA: '00000000-0000-4000-8000-0000000000a1',
  accountB: '00000000-0000-4000-8000-0000000000a2',
  accountC: '00000000-0000-4000-8000-0000000000a3',
  assetA: '00000000-0000-4000-8000-0000000000c1',
  assetB: '00000000-0000-4000-8000-0000000000c2',
  house: '00000000-0000-4000-8000-0000000000c3',
};

const insertAsset = ({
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
    table: 'AssetDetails',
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

// A vehicle row points at its owner, and the new table keeps that reference.
const seedUsers = async (ctx: ScenarioContext) => {
  for (const id of [1, 2]) await ctx.insert({ table: 'Users', values: { id } });
};

const details = (ctx: ScenarioContext) =>
  ctx.rows<Record<string, unknown>>(`SELECT * FROM "VehicleDetails" ORDER BY "assetDetailsId"`);
const assets = (ctx: ScenarioContext) => ctx.rows<Record<string, unknown>>(`SELECT * FROM "AssetDetails" ORDER BY id`);
const columnsOf = async ({ ctx, table }: { ctx: ScenarioContext; table: string }) =>
  (
    await ctx.rows<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = '${table}'`,
    )
  ).map((row) => row.column_name);

const scenario: MigrationScenarioFile = {
  migration: '20261203000000-split-vehicle-details-from-asset-details',
  scenarios: [
    {
      name: 'vehicles of two users with every column filled in',
      seed: async (ctx) => {
        await seedUsers(ctx);
        await ctx.relaxForeignKeys(['AssetDetails']);
        await insertAsset({
          ctx,
          id: ID.assetA,
          accountId: ID.accountA,
          trim: 'XLE',
          currentMileage: 42000,
          depreciationPreset: 'custom',
          customAnnualRatePct: '12.50',
          salvageFloorPct: '15.00',
          valueLastComputedAt: '2026-11-01T00:00:00Z',
        });
        await insertAsset({
          ctx,
          id: ID.assetB,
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
        const rows = await details(ctx);
        ctx.check({ ok: rows.length === 2, label: `one vehicle row per vehicle, got ${rows.length}` });
        const a = rows.find((row) => row.assetDetailsId === ID.assetA)!;
        const b = rows.find((row) => row.assetDetailsId === ID.assetB)!;
        ctx.check({
          ok: a.id === ID.assetA && b.id === ID.assetB,
          label: 'a vehicle row reuses the id of its asset row',
        });
        ctx.check({
          ok:
            a.make === 'Toyota' &&
            a.model === 'Camry' &&
            a.trim === 'XLE' &&
            a.year === 2020 &&
            a.vehicleClass === 'sedan' &&
            a.currentMileage === 42000 &&
            a.depreciationPreset === 'custom' &&
            a.userId === 1,
          label: 'every vehicle column of the first vehicle is carried over',
        });
        ctx.check({
          ok: Number(a.customAnnualRatePct) === 12.5 && Number(a.salvageFloorPct) === 15,
          label: 'rate and floor of the first vehicle are carried over',
        });
        ctx.check({
          ok: a.valueLastComputedAt !== null && b.make === 'BMW' && b.vehicleClass === 'luxury' && b.userId === 2,
          label: 'the cache stamp and the second vehicle are carried over',
        });

        const assetColumns = await columnsOf({ ctx, table: 'AssetDetails' });
        ctx.check({
          ok: ['make', 'model', 'year', 'vehicleClass', 'depreciationPreset', 'currentMileage'].every(
            (column) => !assetColumns.includes(column),
          ),
          label: 'the vehicle columns are gone from AssetDetails',
        });
        const rowsAfter = await assets(ctx);
        ctx.check({
          ok:
            rowsAfter.length === 2 &&
            Number(rowsAfter.find((row) => row.id === ID.assetB)!.purchasePrice) === 80000.5 &&
            rowsAfter.find((row) => row.id === ID.assetA)!.accountId === ID.accountA,
          label: 'the asset rows keep their price and account',
        });
      },
      afterDown: async (ctx) => {
        const rows = await assets(ctx);
        const a = rows.find((row) => row.id === ID.assetA)!;
        const b = rows.find((row) => row.id === ID.assetB)!;
        ctx.check({
          ok:
            a.make === 'Toyota' &&
            a.trim === 'XLE' &&
            a.currentMileage === 42000 &&
            a.depreciationPreset === 'custom' &&
            Number(a.customAnnualRatePct) === 12.5 &&
            Number(a.salvageFloorPct) === 15 &&
            b.model === 'X5' &&
            b.year === 2023 &&
            b.vehicleClass === 'luxury',
          label: 'down copies the vehicle columns back onto the asset rows',
        });
        ctx.check({
          ok: (await columnsOf({ ctx, table: 'VehicleDetails' })).length === 0,
          label: 'down drops VehicleDetails',
        });
      },
    },
    {
      name: 'an asset row that is not a vehicle gets no vehicle row',
      seed: async (ctx) => {
        await seedUsers(ctx);
        await ctx.relaxForeignKeys(['AssetDetails']);
        await insertAsset({ ctx, id: ID.assetA, accountId: ID.accountA });
        await insertAsset({
          ctx,
          id: ID.house,
          accountId: ID.accountC,
          make: null,
          model: null,
          year: null,
          vehicleClass: null,
          purchasePrice: 250000,
          purchaseDate: '2024-05-01',
          address: '1 Main St',
        });
      },
      afterUp: async (ctx) => {
        const rows = await details(ctx);
        ctx.check({
          ok: rows.length === 1 && rows[0]!.assetDetailsId === ID.assetA,
          label: `only the vehicle gets a row, got ${rows.length}`,
        });
        const house = (await assets(ctx)).find((row) => row.id === ID.house)!;
        ctx.check({
          ok: house.address === '1 Main St' && Number(house.purchasePrice) === 250000,
          label: 'the non-vehicle asset row is untouched',
        });
      },
      afterDown: async (ctx) => {
        const house = (await assets(ctx)).find((row) => row.id === ID.house)!;
        ctx.check({
          ok: house.make === null && house.vehicleClass === null && house.depreciationPreset === 'class-default',
          label: 'down leaves the non-vehicle row without vehicle values',
        });
      },
    },
    {
      name: 'a vehicle with a valuation log',
      seed: async (ctx) => {
        await seedUsers(ctx);
        await ctx.relaxForeignKeys(['AssetDetails', 'AccountValuations']);
        await insertAsset({ ctx, id: ID.assetA, accountId: ID.accountA });
        await ctx.insert({
          table: 'AccountValuations',
          values: { accountId: ID.accountA, date: '2026-06-01', value: 21000.25, userId: 1 },
        });
      },
      afterUp: async (ctx) => {
        const log = await ctx.rows<{ value: string }>(
          `SELECT value FROM "AccountValuations" WHERE "accountId" = '${ID.accountA}'`,
        );
        ctx.check({
          ok: log.length === 1 && Number(log[0]!.value) === 21000.25,
          label: 'the valuation log, keyed by the account, is untouched',
        });
      },
    },
    {
      name: 'a database with no assets',
      seed: async () => {},
      afterUp: async (ctx) => {
        ctx.check({ ok: (await details(ctx)).length === 0, label: 'creates an empty VehicleDetails' });
      },
    },
  ],
};

export default scenario;
