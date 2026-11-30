import { DataTypes, QueryInterface } from 'sequelize';

/**
 * How often a loan is paid. Every loan that exists today is projected as one payment a
 * month, so the column defaults to `monthly`. The values are frozen here: a migration
 * never reads the live enum.
 */
module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.addColumn('LoanDetails', 'paymentFrequency', {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: 'monthly',
    });
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.removeColumn('LoanDetails', 'paymentFrequency');
  },
};
