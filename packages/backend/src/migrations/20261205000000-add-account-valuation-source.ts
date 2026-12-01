import { DataTypes, QueryInterface } from 'sequelize';

/**
 * Where a valuation came from. Every entry that exists today is the user's own figure, so the column
 * defaults to `manual`. The values (`manual`, `appraisal`, `estimate`) are frozen here: a migration
 * never reads the live enum.
 */
module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.addColumn('AccountValuations', 'source', {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: 'manual',
    });
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.removeColumn('AccountValuations', 'source');
  },
};
