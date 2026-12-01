import { DataTypes, QueryInterface } from 'sequelize';

/**
 * What an asset cost for gain purposes when that differs from the purchase price (inherited, gifted or
 * improved). Null for every existing row, which reads as "the purchase price".
 */
module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.addColumn('AssetDetails', 'costBasis', {
      type: DataTypes.DECIMAL(36, 18),
      allowNull: true,
    });
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.removeColumn('AssetDetails', 'costBasis');
  },
};
