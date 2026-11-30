/**
 * Runs a migration against seeded data. The e2e template applies every migration to empty tables,
 * so a migration that rewrites or converts rows is only exercised on real rows here.
 *
 * For each migration that has scenarios (`scenarios/index.ts`), in migration order:
 *   1. a master database is brought to the schema just before that migration;
 *   2. each scenario runs in its own copy of the master (`CREATE DATABASE ... TEMPLATE`): it seeds
 *      rows, the migration runs `up`, the scenario asserts, and when the scenario has an `afterDown`
 *      the migration runs `down`, the scenario asserts again, and `up` and its assertions run once more;
 *   3. the master applies the migration and moves on to the next one.
 * One pass over the migrations serves every scenario file, and scenarios cannot affect each other.
 *
 * Usage (needs a Postgres the script may create and drop databases in):
 *   docker run --rm -d --name mm-migcheck -e POSTGRES_PASSWORD=test -p 55432:5432 postgres:16
 *   npm run check:migration-scenarios
 *
 * Connection settings come from MIGCHECK_DB_HOST, MIGCHECK_DB_PORT, MIGCHECK_DB_USER and
 * MIGCHECK_DB_PASSWORD (defaults: 127.0.0.1, 55432, postgres, test).
 */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Sequelize } from 'sequelize-typescript';

import { SCENARIO_FILES } from './scenarios';
import type { MigrationScenario, ScenarioContext } from './types';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const Umzug = require('umzug');

const MIGRATIONS_DIR = path.join(__dirname, '../../src/migrations');
const MASTER_DB = 'migration_scenarios_master';
const SCENARIO_DB = 'migration_scenarios_run';

const connection = {
  host: process.env.MIGCHECK_DB_HOST ?? '127.0.0.1',
  port: Number(process.env.MIGCHECK_DB_PORT ?? 55432),
  username: process.env.MIGCHECK_DB_USER ?? 'postgres',
  password: process.env.MIGCHECK_DB_PASSWORD ?? 'test',
  dialect: 'postgres' as const,
  logging: false,
};

let passed = 0;
const failures: string[] = [];

const record = ({ ok, label }: { ok: boolean; label: string }) => {
  if (ok) {
    passed += 1;
    return;
  }
  failures.push(label);
  console.log(`  FAIL ${label}`);
};

const open = ({ database }: { database: string }) => new Sequelize({ ...connection, database });

const quote = (identifier: string) => `"${identifier.replace(/"/g, '""')}"`;

/** Replaces `database` with a fresh one, optionally a copy of `template` (which must have no open connections). */
const createDatabase = async ({ database, template }: { database: string; template?: string }) => {
  const admin = open({ database: 'postgres' });
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${quote(database)}`);
    await admin.query(`CREATE DATABASE ${quote(database)}${template ? ` TEMPLATE ${quote(template)}` : ''}`);
  } finally {
    await admin.close();
  }
};

const dropDatabase = async ({ database }: { database: string }) => {
  const admin = open({ database: 'postgres' });
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${quote(database)}`);
  } finally {
    await admin.close();
  }
};

const makeUmzug = ({ sequelize }: { sequelize: Sequelize }) =>
  new Umzug({
    migrations: {
      path: MIGRATIONS_DIR,
      pattern: /\.(js|ts)$/,
      params: [sequelize.getQueryInterface(), Sequelize],
    },
    storage: 'sequelize',
    storageOptions: { sequelize },
  });

const pendingNames = async ({ umzug }: { umzug: ReturnType<typeof makeUmzug> }): Promise<string[]> => {
  const pending: { file: string }[] = await umzug.pending();
  return pending.map((entry) => entry.file.replace(/\.(js|ts)$/, ''));
};

let fillerCounter = 0;

/**
 * A value of the column's type, for a required column the scenario did not state. Distinct per call
 * so a unique column does not collide across rows.
 */
const placeholderValue = async ({
  sequelize,
  table,
  column,
  dataType,
  udtName,
}: {
  sequelize: Sequelize;
  table: string;
  column: string;
  dataType: string;
  udtName: string;
}): Promise<unknown> => {
  fillerCounter += 1;
  switch (dataType) {
    case 'integer':
    case 'bigint':
    case 'smallint':
    case 'numeric':
    case 'double precision':
    case 'real':
      return 0;
    case 'character varying':
    case 'character':
    case 'text':
      return String(fillerCounter);
    case 'boolean':
      return false;
    case 'timestamp with time zone':
    case 'timestamp without time zone':
      return '2026-01-01T00:00:00Z';
    case 'date':
      return '2026-01-01';
    case 'uuid':
      return randomUUID();
    case 'json':
    case 'jsonb':
      return {};
    case 'ARRAY':
      return '{}';
    case 'USER-DEFINED': {
      const [labels] = await sequelize.query(
        `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
         WHERE t.typname = :udtName ORDER BY e.enumsortorder LIMIT 1`,
        { replacements: { udtName } },
      );
      const label = (labels as { enumlabel: string }[])[0]?.enumlabel;
      if (label !== undefined) return label;
      break;
    }
  }
  throw new Error(`No placeholder for required column ${table}.${column} (${dataType}); state it in the scenario`);
};

/** Adds a placeholder for every required column without a default that the scenario left out. */
const withRequiredColumns = async ({
  sequelize,
  table,
  values,
}: {
  sequelize: Sequelize;
  table: string;
  values: Record<string, unknown>;
}): Promise<Record<string, unknown>> => {
  const [columns] = await sequelize.query(
    `SELECT column_name, data_type, udt_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = :table AND is_nullable = 'NO' AND column_default IS NULL`,
    { replacements: { table } },
  );
  const filled = { ...values };
  for (const { column_name, data_type, udt_name } of columns as {
    column_name: string;
    data_type: string;
    udt_name: string;
  }[]) {
    if (column_name in filled) continue;
    filled[column_name] = await placeholderValue({
      sequelize,
      table,
      column: column_name,
      dataType: data_type,
      udtName: udt_name,
    });
  }
  return filled;
};

const makeContext = ({
  sequelize,
  scenario,
  migration,
}: {
  sequelize: Sequelize;
  scenario: string;
  migration: string;
}): ScenarioContext => {
  const rows = async <T>(sql: string, replacements?: Record<string, unknown>) => {
    const [result] = await sequelize.query(sql, { replacements });
    return result as T[];
  };

  return {
    sequelize,
    rows,
    exec: async (sql, replacements) => {
      await sequelize.query(sql, { replacements });
    },
    insert: async ({ table, values: stated }) => {
      const values = await withRequiredColumns({ sequelize, table, values: stated });
      const columns = Object.keys(values);
      const placeholders = columns.map((column) => `:${column}`);
      const replacements = Object.fromEntries(
        Object.entries(values).map(([column, value]) => [
          column,
          value !== null && typeof value === 'object' ? JSON.stringify(value) : value,
        ]),
      );
      await sequelize.query(
        `INSERT INTO ${quote(table)} (${columns.map(quote).join(', ')}) VALUES (${placeholders.join(', ')})`,
        { replacements },
      );
    },
    relaxForeignKeys: async (tables) => {
      const constraints = await rows<{ tbl: string; conname: string }>(
        `SELECT conrelid::regclass::text AS tbl, conname FROM pg_constraint
         WHERE contype = 'f' AND conrelid::regclass::text = ANY(ARRAY[${tables.map((table) => `'${quote(table).replace(/'/g, "''")}'`).join(', ')}])`,
      );
      for (const { tbl, conname } of constraints) {
        await sequelize.query(`ALTER TABLE ${tbl} DROP CONSTRAINT ${quote(conname)}`);
      }
    },
    check: ({ ok, label }) => record({ ok, label: `${migration} / ${scenario}: ${label}` }),
  };
};

const runScenario = async ({ scenario, migration }: { scenario: MigrationScenario; migration: string }) => {
  console.log(`  ${scenario.name}`);
  await createDatabase({ database: SCENARIO_DB, template: MASTER_DB });
  const sequelize = open({ database: SCENARIO_DB });
  const ctx = makeContext({ sequelize, scenario: scenario.name, migration });
  const umzug = makeUmzug({ sequelize });

  try {
    await scenario.seed(ctx);
    await umzug.up({ to: migration });
    await scenario.afterUp(ctx);

    if (scenario.afterDown) {
      await umzug.down();
      await scenario.afterDown(ctx);
      await umzug.up({ to: migration });
      await scenario.afterUp(ctx);
    }
  } catch (error) {
    record({
      ok: false,
      label: `${migration} / ${scenario.name}: threw ${error instanceof Error ? error.message : String(error)}`,
    });
  } finally {
    await sequelize.close();
    await dropDatabase({ database: SCENARIO_DB });
  }
};

const main = async () => {
  const files = [...SCENARIO_FILES].sort((a, b) => a.migration.localeCompare(b.migration));
  await createDatabase({ database: MASTER_DB });

  try {
    for (const file of files) {
      console.log(file.migration);

      let master = open({ database: MASTER_DB });
      const before = await pendingNames({ umzug: makeUmzug({ sequelize: master }) });
      const index = before.indexOf(file.migration);
      if (index < 0) throw new Error(`${file.migration} is not a pending migration of the master database`);
      if (index > 0) await makeUmzug({ sequelize: master }).up({ to: before[index - 1] });
      // A template database cannot be copied while a connection to it is open.
      await master.close();

      for (const scenario of file.scenarios) {
        await runScenario({ scenario, migration: file.migration });
      }

      master = open({ database: MASTER_DB });
      await makeUmzug({ sequelize: master }).up({ to: file.migration });
      await master.close();
    }
  } finally {
    await dropDatabase({ database: MASTER_DB });
  }

  console.log(`\n${passed} checks passed, ${failures.length} failed.`);
  if (failures.length > 0) {
    failures.forEach((failure) => console.log(`  - ${failure}`));
    process.exit(1);
  }
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
