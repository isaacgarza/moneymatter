import { DataTypes, QueryInterface } from 'sequelize';

/**
 * The sale of an asset: the day, what the buyer paid and what selling cost. All null while the asset is
 * owned, which is every existing row.
 */
module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn(
        'AssetDetails',
        'soldDate',
        { type: DataTypes.DATEONLY, allowNull: true },
        { transaction },
      );
      await queryInterface.addColumn(
        'AssetDetails',
        'salePrice',
        { type: DataTypes.DECIMAL(36, 18), allowNull: true },
        { transaction },
      );
      await queryInterface.addColumn(
        'AssetDetails',
        'sellingCosts',
        { type: DataTypes.DECIMAL(36, 18), allowNull: true },
        { transaction },
      );
    });
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.removeColumn('AssetDetails', 'sellingCosts', { transaction });
      await queryInterface.removeColumn('AssetDetails', 'salePrice', { transaction });
      await queryInterface.removeColumn('AssetDetails', 'soldDate', { transaction });
    });
  },
};
