import type { Sequelize } from 'sequelize-typescript';

/** What a scenario step gets: a connection to its own throwaway database and a few helpers. */
export interface ScenarioContext {
  sequelize: Sequelize;
  /** Runs a query and returns its rows. */
  rows: <T = Record<string, unknown>>(sql: string, replacements?: Record<string, unknown>) => Promise<T[]>;
  /** Runs a statement that returns nothing. */
  exec: (sql: string, replacements?: Record<string, unknown>) => Promise<void>;
  /**
   * Inserts one row; arrays and objects are written as JSON. A column with a default takes it; a required
   * column without one that the scenario leaves out gets a placeholder of its type, so a scenario states
   * only the columns it is about.
   */
  insert: (args: { table: string; values: Record<string, unknown> }) => Promise<void>;
  /**
   * Drops the foreign keys of tables a scenario seeds without their parent rows, so a scenario
   * states only the rows it is about.
   */
  relaxForeignKeys: (tables: string[]) => Promise<void>;
  /** Records one assertion under the scenario's name. */
  check: (args: { ok: boolean; label: string }) => void;
}

export interface MigrationScenario {
  /** What the data looks like, e.g. "a vehicle with every column filled". */
  name: string;
  /** Writes rows into the schema as it is just before the migration. */
  seed: (ctx: ScenarioContext) => Promise<void>;
  /** Asserts the state after `up`; runs again after a down and up round trip when `afterDown` is set. */
  afterUp: (ctx: ScenarioContext) => Promise<void>;
  /** Asserts the state after `down`. A scenario without it is not run down. */
  afterDown?: (ctx: ScenarioContext) => Promise<void>;
}

export interface MigrationScenarioFile {
  /** The migration's file name without its extension. */
  migration: string;
  scenarios: MigrationScenario[];
}
