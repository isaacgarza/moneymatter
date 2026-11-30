import { randomUUID } from 'crypto';
import { DataTypes, QueryInterface, QueryTypes } from 'sequelize';

interface PortfolioRow {
  id: string;
  userId: number;
  name: string;
  deletedAt: Date | null;
  currencyCode: string | null;
}

/**
 * Every portfolio gets an account, so it can be told apart among accounts and linked to them. The account
 * holds no balance (every amount is 0) and is kept out of stats: the portfolio's value is still computed
 * from its holdings and cash, and nothing reads the account's balance, so net worth does not change.
 *
 * The account is in the account's category `portfolio`, in the currency the portfolio displays (the
 * user's default currency when it has none, USD when the user has neither). A portfolio in the trash gets
 * an archived account. `down` deletes the accounts it created and drops the column.
 *
 * The values written here are frozen on purpose: a migration never reads the live category enum.
 */
module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn(
        'Portfolios',
        'accountId',
        {
          type: DataTypes.UUID,
          allowNull: true,
          unique: true,
          references: { model: 'Accounts', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL',
        },
        { transaction },
      );

      const portfolios = await queryInterface.sequelize.query<PortfolioRow>(
        `SELECT p."id", p."userId", p."name", p."deletedAt",
                COALESCE(p."displayCurrencyCode", uc."currencyCode") AS "currencyCode"
           FROM "Portfolios" p
           LEFT JOIN "UsersCurrencies" uc ON uc."userId" = p."userId" AND uc."isDefaultCurrency" = true`,
        { type: QueryTypes.SELECT, transaction },
      );

      for (const portfolio of portfolios) {
        const accountId = randomUUID();
        await queryInterface.sequelize.query(
          `INSERT INTO "Accounts" ("id", "name", "initialBalance", "refInitialBalance", "currentBalance",
                                   "refCurrentBalance", "creditLimit", "refCreditLimit", "type", "accountCategory",
                                   "currencyCode", "userId", "status", "excludeFromStats", "createdAt", "updatedAt")
           VALUES (:accountId, :name, 0, 0, 0, 0, 0, 0, 'system', 'portfolio',
                   :currencyCode, :userId, :status, true, NOW(), NOW())`,
          {
            transaction,
            replacements: {
              accountId,
              name: portfolio.name,
              currencyCode: portfolio.currencyCode ?? 'USD',
              userId: portfolio.userId,
              status: portfolio.deletedAt ? 'archived' : 'active',
            },
          },
        );
        await queryInterface.sequelize.query(`UPDATE "Portfolios" SET "accountId" = :accountId WHERE "id" = :id`, {
          transaction,
          replacements: { accountId, id: portfolio.id },
        });
      }
    });
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `DELETE FROM "Accounts" WHERE "id" IN (SELECT "accountId" FROM "Portfolios" WHERE "accountId" IS NOT NULL)`,
        { transaction },
      );
      await queryInterface.removeColumn('Portfolios', 'accountId', { transaction });
    });
  },
};
