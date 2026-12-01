import { DataTypes, QueryInterface } from 'sequelize';

/**
 * The asset (a property) a subscription is a cost of or income from. Null for every existing row.
 * Deleting the asset account drops the link and keeps the subscription.
 */
module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn(
        'Subscriptions',
        'assetAccountId',
        {
          type: DataTypes.UUID,
          allowNull: true,
          references: { model: 'Accounts', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL',
        },
        { transaction },
      );
      await queryInterface.addIndex('Subscriptions', ['assetAccountId'], {
        name: 'Subscriptions_assetAccountId_idx',
        transaction,
      });
    });
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.removeIndex('Subscriptions', 'Subscriptions_assetAccountId_idx', { transaction });
      await queryInterface.removeColumn('Subscriptions', 'assetAccountId', { transaction });
    });
  },
};
