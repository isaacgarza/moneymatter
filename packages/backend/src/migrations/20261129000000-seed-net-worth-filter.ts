import { QueryInterface, QueryTypes, Transaction } from 'sequelize';

import { seedNetWorthFilter } from './utils/net-worth-filter-20261129';

interface SettingsRow {
  id: string;
  settings: unknown;
}

/**
 * Net worth used to be filtered by each dashboard widget's own toggles; it is now one user
 * setting, `settings.netWorth`. This copies what each user had saved so their numbers do not move.
 * Users who never saved a toggle get no `netWorth` key, which reads as everything included.
 * The widgets' old keys stay in their config, unread.
 */
module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    const t: Transaction = await queryInterface.sequelize.transaction();
    try {
      const rows = await queryInterface.sequelize.query<SettingsRow>(
        `SELECT "id", "settings" FROM "UserSettings" WHERE jsonb_typeof("settings") = 'object'`,
        { type: QueryTypes.SELECT, transaction: t },
      );

      for (const row of rows) {
        const filter = seedNetWorthFilter({ settings: row.settings });
        if (!filter) continue;

        await queryInterface.sequelize.query(
          `UPDATE "UserSettings" SET "settings" = jsonb_set("settings", '{netWorth}', CAST(:filter AS jsonb), true) WHERE "id" = :id`,
          { replacements: { id: row.id, filter: JSON.stringify(filter) }, transaction: t },
        );
      }

      await t.commit();
    } catch (err) {
      await t.rollback();
      throw err;
    }
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.query(`UPDATE "UserSettings" SET "settings" = "settings" - 'netWorth';`);
  },
};
