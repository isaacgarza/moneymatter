import { QueryInterface } from 'sequelize';

/**
 * `overdraft` leaves the category list. It was a debt category with the same kind, colour, icon and
 * budget behaviour as `creditCard`, so its accounts become credit cards and nothing about them changes
 * in net worth, budgets or goals. A row left on a value the registry no longer knows would get no
 * label, icon or colour, and would be refused whenever an update re-sent its category.
 *
 * The values are frozen here on purpose: a migration never reads the live category enum, so it keeps
 * doing what it did when the enum changes again. `down` cannot tell the moved rows apart from cards
 * that were always cards, so it is a no-op.
 */
module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.query(
      `UPDATE "Accounts" SET "accountCategory" = 'credit-card' WHERE "accountCategory" = 'overdraft'`,
    );
  },

  down: async (): Promise<void> => {},
};
