import { TRANSACTION_DELETION_REASON } from '@bt/shared/types';
import { randomUUID } from 'crypto';
import isPlainObject from 'lodash/isPlainObject';

type Row = Record<string, unknown>;

/** Format version whose archives still carry the pre-rename "budget" names for trackers. */
const LEGACY_TRACKER_NAMING_VERSION = 1;
/** First format version whose money columns are exact decimal strings; older ones hold integer cents. */
const MONEY_DECIMAL_FORMAT_VERSION = 4;
/** Format version whose archives still carry `type: 'category'` trackers instead of rules. */
const LEGACY_TRACKER_TYPE_VERSION = 2;

const LEGACY_FILE_NAMES: Record<string, string> = {
  budgets: 'trackers',
  'budget-transactions': 'tracker-transactions',
  'budget-categories': 'tracker-categories',
};

const TRACKER_CHILD_FILES = ['tracker-lines', 'tracker-transactions', 'tracker-categories', 'tracker-suggestions'];

const LEGACY_NOTIFICATION_TYPES: Record<string, string> = {
  budget_alert: 'tracker_alert',
  share_owner_budget_deleted: 'share_owner_tracker_deleted',
};

const asObject = (value: unknown): Row | null => (isPlainObject(value) ? (value as Row) : null);

function renameKey({ obj, from, to }: { obj: Row; from: string; to: string }): void {
  if (!(from in obj)) return;
  if (!(to in obj)) obj[to] = obj[from];
  delete obj[from];
}

function replaceInArray({ value, from, to }: { value: unknown; from: string; to: string }): void {
  if (!Array.isArray(value)) return;
  for (let i = 0; i < value.length; i++) if (value[i] === from) value[i] = to;
}

function rowsAt({ parsedByPath, name }: { parsedByPath: Map<string, unknown>; name: string }): Row[] {
  const value = parsedByPath.get(`data/${name}.json`);
  return Array.isArray(value) ? (value.map(asObject).filter(Boolean) as Row[]) : [];
}

function normalizeNotification({ row }: { row: Row }): void {
  if (typeof row.type === 'string') row.type = LEGACY_NOTIFICATION_TYPES[row.type] ?? row.type;
  const payload = asObject(row.payload);
  if (!payload) return;
  renameKey({ obj: payload, from: 'budgetId', to: 'trackerId' });
  renameKey({ obj: payload, from: 'budgetName', to: 'trackerName' });
  if (payload.resourceType === 'budget') payload.resourceType = 'tracker';
}

function normalizeSettings({ settings }: { settings: Row }): void {
  const types = asObject(asObject(settings.notifications)?.types);
  if (types) renameKey({ obj: types, from: 'budget_alert', to: 'tracker_alert' });

  if (Array.isArray(settings.savedTransactionViews)) {
    for (const view of settings.savedTransactionViews) {
      const filters = asObject(asObject(view)?.filters);
      if (!filters) continue;
      renameKey({ obj: filters, from: 'budgetIds', to: 'trackerIds' });
      renameKey({ obj: filters, from: 'excludedBudgetIds', to: 'excludedTrackerIds' });
    }
  }

  const transactionsTable = asObject(asObject(settings.ui)?.transactionsTable);
  replaceInArray({ value: transactionsTable?.extraFilters, from: 'budgets', to: 'trackers' });
  replaceInArray({ value: asObject(settings.onboarding)?.completedTasks, from: 'create-budget', to: 'create-tracker' });
}

/**
 * Categories an older archive may still carry that no longer exist, and the category an account
 * holding one restores as: the same moves as the migration that retired them.
 */
const REMOVED_ACCOUNT_CATEGORIES = new Map([
  ['current-account', 'checking'],
  ['bonus', 'general'],
  ['insurance', 'general'],
  ['overdraft', 'credit-card'],
]);

function replaceRemovedAccountCategories({ parsedByPath }: { parsedByPath: Map<string, unknown> }): void {
  for (const row of rowsAt({ parsedByPath, name: 'accounts' })) {
    if (typeof row.accountCategory !== 'string') continue;
    row.accountCategory = REMOVED_ACCOUNT_CATEGORIES.get(row.accountCategory) ?? row.accountCategory;
  }
}

/**
 * Category trackers were computed live and have no TrackerTransactions rows. They become rules
 * trackers that sync on the next visit or cron run. One with no categories stays rules-off.
 * Every row gets the rule columns: restore writes a key missing from one row as NULL.
 */
function normalizeCategoryTrackers({ parsedByPath }: { parsedByPath: Map<string, unknown> }): void {
  const trackerIdsWithCategories = new Set(
    rowsAt({ parsedByPath, name: 'tracker-categories' }).map((row) => row.trackerId),
  );
  for (const row of rowsAt({ parsedByPath, name: 'trackers' })) {
    const rulesEnabled = row.type === 'category' && trackerIdsWithCategories.has(row.id);
    Object.assign(row, { rulesEnabled, rulesCleanup: true, rulesSyncedAt: null });
    delete row.type;
    delete row.autoInclude;
  }
  if (!parsedByPath.has('data/tracker-tags.json')) parsedByPath.set('data/tracker-tags.json', []);
}

/**
 * A vehicle's manual value used to be `vehicles.valueAnchor` (+ date) plus a `transfer_out_wallet`
 * adjustment transaction per override. It is now the latest entry of the account's valuation log,
 * and no transaction exists on a vehicle account. The amount is copied as stored: an archive
 * before decimal money still holds cents here, and the cents conversion reaches the valuation
 * column through the frozen list's relocation. Only the latest value survives; earlier overrides
 * of an old archive were never stored as values.
 */
function moveVehicleAnchorsToValuations({ parsedByPath }: { parsedByPath: Map<string, unknown> }): void {
  const vehicleAccountIds = new Set<unknown>();
  const valuations: Row[] = [];
  const now = new Date().toISOString();

  for (const vehicle of rowsAt({ parsedByPath, name: 'vehicles' })) {
    vehicleAccountIds.add(vehicle.accountId);
    const { valueAnchor, valueAnchorDate } = vehicle;
    delete vehicle.valueAnchor;
    delete vehicle.valueAnchorDate;
    if (valueAnchor === undefined || valueAnchor === null || typeof valueAnchorDate !== 'string') continue;
    valuations.push({
      id: randomUUID(),
      userId: vehicle.userId,
      accountId: vehicle.accountId,
      date: valueAnchorDate,
      value: valueAnchor,
      note: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (valuations.length) {
    const existing = parsedByPath.get('data/account-valuations.json');
    parsedByPath.set('data/account-valuations.json', [...(Array.isArray(existing) ? existing : []), ...valuations]);
  }

  const transactions = parsedByPath.get('data/transactions.json');
  if (!Array.isArray(transactions) || !vehicleAccountIds.size) return;
  parsedByPath.set(
    'data/transactions.json',
    transactions.filter((row) => {
      const tx = asObject(row);
      const isOverride =
        tx !== null &&
        tx.transferNature === 'transfer_out_wallet' &&
        asObject(tx.externalData)?.balanceAdjustment === true &&
        vehicleAccountIds.has(tx.accountId);
      return !isOverride;
    }),
  );
}

/** Columns that moved from the `vehicles` file's rows (the asset details) to `vehicle-details`. */
const VEHICLE_DETAIL_COLUMNS = [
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

/**
 * An archive written while the vehicle columns sat on the asset row carries them in `vehicles`;
 * they move to a `vehicle-details` row that reuses the asset's id, as the migration that split the
 * table did. A `vehicles` row without a make is not a vehicle and gets none.
 */
function splitVehicleDetails({ parsedByPath }: { parsedByPath: Map<string, unknown> }): void {
  if (parsedByPath.has('data/vehicle-details.json')) return;

  const details: Row[] = [];
  for (const asset of rowsAt({ parsedByPath, name: 'vehicles' })) {
    if (typeof asset.make !== 'string') continue;
    const detail: Row = {
      id: asset.id,
      assetDetailsId: asset.id,
      userId: asset.userId,
      createdAt: asset.createdAt,
      updatedAt: asset.updatedAt,
    };
    for (const column of VEHICLE_DETAIL_COLUMNS) {
      if (column in asset) detail[column] = asset[column];
      delete asset[column];
    }
    details.push(detail);
  }
  if (details.length) parsedByPath.set('data/vehicle-details.json', details);
}

/** The currency of a portfolio's account when neither the portfolio nor the archive's user decides one. */
const FALLBACK_PORTFOLIO_ACCOUNT_CURRENCY = 'USD';

/**
 * An archive written before portfolios had accounts has portfolios with no `accountId`. Each gets the
 * account its migration would have created: category `portfolio`, nothing in it, left out of stats,
 * archived while the portfolio is in the trash. Money is written as the archive's own format holds it
 * (cents before format 4, decimal strings from it), so the money conversion treats it like any row.
 */
function addPortfolioAccounts({
  formatVersion,
  parsedByPath,
}: {
  formatVersion: number;
  parsedByPath: Map<string, unknown>;
}): void {
  const portfolios = rowsAt({ parsedByPath, name: 'portfolios' }).filter((row) => row.accountId == null);
  if (!portfolios.length) return;

  const defaultCurrency = rowsAt({ parsedByPath, name: 'users-currencies' }).find(
    (row) => row.isDefaultCurrency === true,
  )?.currencyCode;
  const zero = formatVersion < MONEY_DECIMAL_FORMAT_VERSION ? 0 : '0';
  const now = new Date().toISOString();

  const accounts = portfolios.map((portfolio): Row => {
    const id = randomUUID();
    portfolio.accountId = id;
    return {
      id,
      name: portfolio.name,
      userId: portfolio.userId,
      type: 'system',
      accountCategory: 'portfolio',
      currencyCode: portfolio.displayCurrencyCode ?? defaultCurrency ?? FALLBACK_PORTFOLIO_ACCOUNT_CURRENCY,
      status: portfolio.deletedAt ? 'archived' : 'active',
      excludeFromStats: true,
      initialBalance: zero,
      refInitialBalance: zero,
      currentBalance: zero,
      refCurrentBalance: zero,
      creditLimit: zero,
      refCreditLimit: zero,
      createdAt: now,
      updatedAt: now,
    };
  });

  const existing = parsedByPath.get('data/accounts.json');
  parsedByPath.set('data/accounts.json', [...(Array.isArray(existing) ? existing : []), ...accounts]);
}

/**
 * Rewrite an older archive's tracker file names, row keys and embedded stored values
 * to the current shapes, and drop files of tables that no longer exist, in place.
 * Runs after checksum verification (which uses the original paths) and before any
 * file is mapped to a table.
 */
export function normalizeLegacyArchive({
  formatVersion,
  parsedByPath,
}: {
  formatVersion: number;
  parsedByPath: Map<string, unknown>;
}): void {
  // Archives of any version may carry MCC data; `mcc_rule` stamps would lock rows away from AI and payee rules.
  parsedByPath.delete('data/user-merchant-category-codes.json');
  for (const row of rowsAt({ parsedByPath, name: 'transactions' })) {
    if (asObject(row.categorizationMeta)?.source === 'mcc_rule') row.categorizationMeta = null;
    // Rows soft-deleted before `deletionReason` existed came from reconciliation; the DB CHECK needs a reason.
    if (row.deletedAt && !row.deletionReason) row.deletionReason = TRANSACTION_DELETION_REASON.reconciliation;
  }
  replaceRemovedAccountCategories({ parsedByPath });
  moveVehicleAnchorsToValuations({ parsedByPath });
  splitVehicleDetails({ parsedByPath });
  addPortfolioAccounts({ formatVersion, parsedByPath });
  if (formatVersion > LEGACY_TRACKER_TYPE_VERSION) return;
  if (formatVersion <= LEGACY_TRACKER_NAMING_VERSION) normalizeTrackerNaming({ parsedByPath });
  normalizeCategoryTrackers({ parsedByPath });
}

function normalizeTrackerNaming({ parsedByPath }: { parsedByPath: Map<string, unknown> }): void {
  for (const [legacyName, name] of Object.entries(LEGACY_FILE_NAMES)) {
    const legacyPath = `data/${legacyName}.json`;
    const path = `data/${name}.json`;
    if (!parsedByPath.has(legacyPath) || parsedByPath.has(path)) continue;
    parsedByPath.set(path, parsedByPath.get(legacyPath));
    parsedByPath.delete(legacyPath);
  }

  for (const name of TRACKER_CHILD_FILES) {
    for (const row of rowsAt({ parsedByPath, name })) renameKey({ obj: row, from: 'budgetId', to: 'trackerId' });
  }

  for (const row of rowsAt({ parsedByPath, name: 'notifications' })) normalizeNotification({ row });

  for (const row of rowsAt({ parsedByPath, name: 'user-settings' })) {
    const settings = asObject(row.settings);
    if (settings) normalizeSettings({ settings });
  }
}
