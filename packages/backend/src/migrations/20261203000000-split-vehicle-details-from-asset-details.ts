import { DataTypes, QueryInterface } from 'sequelize';

/**
 * What describes a vehicle (make, model, trim, year, class, depreciation curve, mileage and the value
 * cache stamp) moves out of `AssetDetails` into `VehicleDetails`, 1:1 with it. `AssetDetails` keeps
 * what every asset has (account, owner, purchase price and date, address), so a row of another
 * subtype carries no vehicle columns to leave empty, and vehicle code reaches vehicles only through
 * the join.
 *
 * Each vehicle keeps its id: the new row reuses the `AssetDetails` id, so ids the API has handed out
 * stay valid. A row with no make, model, year or class is not a vehicle and gets no vehicle row.
 *
 * `down` puts the columns back on `AssetDetails` as the previous migration left them (the four
 * descriptive ones nullable, the depreciation columns required with their defaults) and copies the
 * values across; nothing is lost. The defaults are frozen here, as migrations never read live enums.
 */
const VEHICLE_COLUMNS = [
  'make',
  'model',
  'trim',
  'year',
  'vehicleClass',
  'depreciationPreset',
  'customAnnualRatePct',
  'salvageFloorPct',
  'currentMileage',
  'valueLastComputedAt',
];

module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'VehicleDetails',
        {
          id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
          assetDetailsId: {
            type: DataTypes.UUID,
            allowNull: false,
            unique: true,
            references: { model: 'AssetDetails', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          userId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: { model: 'Users', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          make: { type: DataTypes.STRING(100), allowNull: false },
          model: { type: DataTypes.STRING(100), allowNull: false },
          trim: { type: DataTypes.STRING(100), allowNull: true },
          year: { type: DataTypes.SMALLINT, allowNull: false },
          vehicleClass: { type: DataTypes.STRING(20), allowNull: false },
          depreciationPreset: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'class-default' },
          customAnnualRatePct: { type: DataTypes.DECIMAL(5, 2), allowNull: true },
          salvageFloorPct: { type: DataTypes.DECIMAL(5, 2), allowNull: false, defaultValue: 10 },
          currentMileage: { type: DataTypes.INTEGER, allowNull: true },
          valueLastComputedAt: { type: DataTypes.DATE, allowNull: true },
          createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
          updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
        },
        { transaction },
      );
      await queryInterface.addIndex('VehicleDetails', ['userId'], { transaction });

      await queryInterface.sequelize.query(
        `INSERT INTO "VehicleDetails" ("id", "assetDetailsId", "userId", ${VEHICLE_COLUMNS.map((c) => `"${c}"`).join(', ')},
                                       "createdAt", "updatedAt")
         SELECT "id", "id", "userId", ${VEHICLE_COLUMNS.map((c) => `"${c}"`).join(', ')}, "createdAt", "updatedAt"
           FROM "AssetDetails"
          WHERE "make" IS NOT NULL AND "model" IS NOT NULL AND "year" IS NOT NULL AND "vehicleClass" IS NOT NULL`,
        { transaction },
      );

      for (const column of VEHICLE_COLUMNS) {
        await queryInterface.removeColumn('AssetDetails', column, { transaction });
      }
    });
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const add = (column: string, definition: Parameters<QueryInterface['addColumn']>[2]) =>
        queryInterface.addColumn('AssetDetails', column, definition, { transaction });

      await add('make', { type: DataTypes.STRING(100), allowNull: true });
      await add('model', { type: DataTypes.STRING(100), allowNull: true });
      await add('trim', { type: DataTypes.STRING(100), allowNull: true });
      await add('year', { type: DataTypes.SMALLINT, allowNull: true });
      await add('vehicleClass', { type: DataTypes.STRING(20), allowNull: true });
      await add('depreciationPreset', {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: 'class-default',
      });
      await add('customAnnualRatePct', { type: DataTypes.DECIMAL(5, 2), allowNull: true });
      await add('salvageFloorPct', { type: DataTypes.DECIMAL(5, 2), allowNull: false, defaultValue: 10 });
      await add('currentMileage', { type: DataTypes.INTEGER, allowNull: true });
      await add('valueLastComputedAt', { type: DataTypes.DATE, allowNull: true });

      await queryInterface.sequelize.query(
        `UPDATE "AssetDetails" a
            SET ${VEHICLE_COLUMNS.map((c) => `"${c}" = v."${c}"`).join(', ')}
           FROM "VehicleDetails" v
          WHERE v."assetDetailsId" = a."id"`,
        { transaction },
      );

      await queryInterface.dropTable('VehicleDetails', { transaction });
    });
  },
};
