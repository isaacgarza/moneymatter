import { DataTypes, QueryInterface } from 'sequelize';

/**
 * The vehicle detail table becomes `AssetDetails`, the one detail table of the asset kind. No rows are
 * copied: the table is renamed, so ids, foreign keys from the valuation log and every stored value
 * stay as they are. The primary key, unique and foreign-key constraints keep their `Vehicles_` names;
 * Postgres tracks them by the table, so nothing depends on the name.
 *
 * Make, model, year and class describe a vehicle only, so they lose `NOT NULL` (class also loses its
 * default, so a row that is not a vehicle is not stamped `sedan`), and `address` is added for real
 * estate. Which fields a subtype shows and requires is the account category registry's rule, not the
 * database's: the database no longer enforces make, model and year on a vehicle.
 *
 * `down` refuses while any row lacks those four values, because restoring `NOT NULL` would fail or
 * need values to be invented. The class default is frozen here, as migrations never read live enums.
 */
module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.renameTable('Vehicles', 'AssetDetails', { transaction });

      for (const column of ['make', 'model', 'year', 'vehicleClass']) {
        await queryInterface.sequelize.query(`ALTER TABLE "AssetDetails" ALTER COLUMN "${column}" DROP NOT NULL`, {
          transaction,
        });
      }
      await queryInterface.sequelize.query(`ALTER TABLE "AssetDetails" ALTER COLUMN "vehicleClass" DROP DEFAULT`, {
        transaction,
      });

      await queryInterface.addColumn(
        'AssetDetails',
        'address',
        { type: DataTypes.STRING(255), allowNull: true },
        { transaction },
      );
    });
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const [rows] = await queryInterface.sequelize.query(
        `SELECT count(*)::int AS n FROM "AssetDetails"
         WHERE make IS NULL OR model IS NULL OR year IS NULL OR "vehicleClass" IS NULL`,
        { transaction },
      );
      const notVehicles = (rows as { n: number }[])[0]?.n ?? 0;
      if (notVehicles > 0) {
        throw new Error(
          `Cannot revert: AssetDetails holds ${notVehicles} row(s) that are not vehicles (no make, model, year or class).`,
        );
      }

      await queryInterface.removeColumn('AssetDetails', 'address', { transaction });
      for (const column of ['make', 'model', 'year', 'vehicleClass']) {
        await queryInterface.sequelize.query(`ALTER TABLE "AssetDetails" ALTER COLUMN "${column}" SET NOT NULL`, {
          transaction,
        });
      }
      await queryInterface.sequelize.query(
        `ALTER TABLE "AssetDetails" ALTER COLUMN "vehicleClass" SET DEFAULT 'sedan'`,
        { transaction },
      );
      await queryInterface.renameTable('AssetDetails', 'Vehicles', { transaction });
    });
  },
};
