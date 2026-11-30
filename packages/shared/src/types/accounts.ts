import type { CurrencyMeta } from './currencies';
import type { EntityLogoFields, EntityLogoPayload } from './entity-logo';
import type { Decimal } from './money';
import type { RecordId } from './record-id';
import type { ResourceShareInfo } from './sharing';
import type { PAYMENT_TYPES } from './transactions';

export enum ACCOUNT_TYPES {
  system = 'system',
  monobank = 'monobank', // monobank provider connection
  enableBanking = 'enable-banking', // enable-banking provider connection
  lunchflow = 'lunchflow', // lunchflow provider connection
  walutomat = 'walutomat', // walutomat provider connection
  simplefin = 'simplefin', // SimpleFIN Bridge provider connection
  akahu = 'akahu', // Akahu (NZ open banking) provider connection
}

/**
 * Supported bank data provider types
 */
export enum BANK_PROVIDER_TYPE {
  MONOBANK = 'monobank',
  ENABLE_BANKING = 'enable-banking',
  LUNCHFLOW = 'lunchflow',
  WALUTOMAT = 'walutomat',
  SIMPLEFIN = 'simplefin',
  AKAHU = 'akahu',
}

/**
 * Why a bank-data-provider connection was deactivated. Stored on
 * `BankDataProviderConnections.metadata.deactivationReason`. Drives the
 * "needs reauth" UI surfacing – only `AUTH_FAILURE` deactivations are
 * shown to the user, manual disconnects stay hidden.
 *
 * `RESTORED` marks a connection that came in through a data-backup restore:
 * its encrypted credentials were undecryptable on this instance and were
 * replaced with an empty stub, so the connection is honestly broken and the
 * user must reconnect before it can sync again.
 */
export const DEACTIVATION_REASON = {
  AUTH_FAILURE: 'auth_failure',
  RESTORED: 'restored',
} as const;

export type DeactivationReason = (typeof DEACTIVATION_REASON)[keyof typeof DEACTIVATION_REASON];

export enum ACCOUNT_STATUSES {
  active = 'active',
  archived = 'archived',
}

export enum ACCOUNT_CATEGORIES {
  checking = 'checking',
  /** The fallback for an account nobody has classified (synced, imported); shown as "Uncategorized". */
  general = 'general',
  cash = 'cash',
  creditCard = 'credit-card',
  saving = 'saving',
  investment = 'investment',
  loan = 'loan',
  crypto = 'crypto',
  vehicle = 'vehicle',
  house = 'house',
  apartment = 'apartment',
  land = 'land',
  /** The account of a portfolio: it identifies the portfolio among accounts and holds no balance of its own yet. */
  portfolio = 'portfolio',
}

export type AccountColorId =
  | 'checking'
  | 'saving'
  | 'credit'
  | 'cash'
  | 'investment'
  | 'crypto'
  | 'vehicle'
  | 'property';

/** Icon ids; the frontend maps each to a component. */
export type AccountIconId =
  | 'landmark'
  | 'wallet'
  | 'piggy-bank'
  | 'credit-card'
  | 'banknote'
  | 'trending-up'
  | 'bitcoin'
  | 'car'
  | 'house'
  | 'building'
  | 'trees'
  | 'hand-coins';

/**
 * The sections accounts are listed under in the sidebar and on the Accounts page, in display order.
 * `investing` holds the accounts of portfolios. Their balance is not read from the account yet, so the
 * portfolios and ventures render in it from their own entities, and investment and crypto accounts stay
 * under `banking`.
 */
export const ACCOUNT_SECTIONS = ['banking', 'investing', 'assets', 'loans'] as const;
export type AccountSectionId = (typeof ACCOUNT_SECTIONS)[number];

/**
 * The detail row a kind carries: a typed 1:1 sidecar keyed by the account (`LoanDetails`, `AssetDetails`).
 * An account of a kind with a detail must never be created through the generic `POST /accounts`
 * path, which would produce a detail-less account with none of the managed-balance machinery.
 */
export type AccountDetailType = 'loan' | 'asset' | 'portfolio';

/**
 * Behaviour shared by every category of a kind. A category (subtype) adds label, icon, colour and
 * the goal and budget flags; everything else about how an account behaves is read from its kind.
 */
interface AccountKindDefinition {
  /** The section the kind's accounts are listed under. */
  section: AccountSectionId;
  /** The Net Worth report treats the kind as debt, so a balance counts against net worth. */
  liability: boolean;
  /** Accounts of the kind have a credit limit: the most that can be owed before they are maxed out. */
  creditLimit: boolean;
  /**
   * The sidecar the kind owns, or null. Its balance history belongs to the detail's flow (loan
   * projection, depreciation curve) rather than to `initialBalance + Σtransactions`, so the
   * balance-revalue paths skip such an account and the create-account UI hides it.
   */
  detail: AccountDetailType | null;
}

export const ACCOUNT_KINDS = ['deposit', 'credit', 'investment', 'asset', 'portfolio', 'loan'] as const;
export type AccountKind = (typeof ACCOUNT_KINDS)[number];

// Ventures become a kind when their account design lands. Investment and crypto accounts stay in
// `banking`; a portfolio's account is its own kind, in the `investing` section.
export const ACCOUNT_KIND_REGISTRY = {
  deposit: { section: 'banking', liability: false, creditLimit: false, detail: null },
  credit: { section: 'banking', liability: true, creditLimit: true, detail: null },
  investment: { section: 'banking', liability: false, creditLimit: false, detail: null },
  asset: { section: 'assets', liability: false, creditLimit: false, detail: 'asset' },
  portfolio: { section: 'investing', liability: false, creditLimit: false, detail: 'portfolio' },
  loan: { section: 'loans', liability: true, creditLimit: false, detail: 'loan' },
} as const satisfies Record<AccountKind, AccountKindDefinition>;

interface AccountCategoryDefinition {
  /** i18n key of the category's display name. */
  labelKey: string;
  icon: AccountIconId;
  color: AccountColorId;
  /** The kind that decides how accounts of this category behave. */
  kind: AccountKind;
  /** Owned accounts of this category may back a goal; debt and non-cash categories never do. */
  goalEligible: boolean;
  /** A budget plan may attach accounts of this category. */
  budgetAttachable: boolean;
}

const DEFAULTS = {
  goalEligible: false,
  budgetAttachable: false,
} as const;

type Overrides = Partial<Pick<AccountCategoryDefinition, keyof typeof DEFAULTS>>;

// Generic so each flag keeps its literal type; the derived category lists are typed from it.
const definition = <
  const T extends Pick<AccountCategoryDefinition, 'labelKey' | 'icon' | 'color' | 'kind'> & Overrides,
>(
  entry: T,
): Readonly<Omit<typeof DEFAULTS, keyof T> & T> => ({ ...DEFAULTS, ...entry });

/**
 * The one place that describes each account category. Behaviour lists, labels, icons and colours
 * elsewhere are derived from it; add or change a category here, not at its call sites.
 */
export const ACCOUNT_CATEGORY_REGISTRY = {
  [ACCOUNT_CATEGORIES.checking]: definition({
    labelKey: 'common.accountCategories.checking',
    icon: 'landmark',
    color: 'checking',
    kind: 'deposit',
    goalEligible: true,
    budgetAttachable: true,
  }),
  [ACCOUNT_CATEGORIES.general]: definition({
    labelKey: 'common.accountCategories.general',
    icon: 'wallet',
    color: 'checking',
    kind: 'deposit',
    goalEligible: true,
    budgetAttachable: true,
  }),
  [ACCOUNT_CATEGORIES.cash]: definition({
    labelKey: 'common.accountCategories.cash',
    icon: 'banknote',
    color: 'cash',
    kind: 'deposit',
    goalEligible: true,
    budgetAttachable: true,
  }),
  [ACCOUNT_CATEGORIES.creditCard]: definition({
    labelKey: 'common.accountCategories.creditCard',
    icon: 'credit-card',
    color: 'credit',
    kind: 'credit',
    budgetAttachable: true,
  }),
  [ACCOUNT_CATEGORIES.saving]: definition({
    labelKey: 'common.accountCategories.saving',
    icon: 'piggy-bank',
    color: 'saving',
    kind: 'deposit',
    goalEligible: true,
    budgetAttachable: true,
  }),
  [ACCOUNT_CATEGORIES.investment]: definition({
    labelKey: 'common.accountCategories.investment',
    icon: 'trending-up',
    color: 'investment',
    kind: 'investment',
    goalEligible: true,
  }),
  [ACCOUNT_CATEGORIES.loan]: definition({
    labelKey: 'common.accountCategories.loan',
    icon: 'hand-coins',
    color: 'checking',
    kind: 'loan',
  }),
  [ACCOUNT_CATEGORIES.crypto]: definition({
    labelKey: 'common.accountCategories.crypto',
    icon: 'bitcoin',
    color: 'crypto',
    kind: 'investment',
    goalEligible: true,
  }),
  [ACCOUNT_CATEGORIES.vehicle]: definition({
    labelKey: 'common.accountCategories.vehicle',
    icon: 'car',
    color: 'vehicle',
    kind: 'asset',
  }),
  [ACCOUNT_CATEGORIES.house]: definition({
    labelKey: 'common.accountCategories.house',
    icon: 'house',
    color: 'property',
    kind: 'asset',
  }),
  [ACCOUNT_CATEGORIES.apartment]: definition({
    labelKey: 'common.accountCategories.apartment',
    icon: 'building',
    color: 'property',
    kind: 'asset',
  }),
  [ACCOUNT_CATEGORIES.land]: definition({
    labelKey: 'common.accountCategories.land',
    icon: 'trees',
    color: 'property',
    kind: 'asset',
  }),
  [ACCOUNT_CATEGORIES.portfolio]: definition({
    labelKey: 'common.accountCategories.portfolio',
    icon: 'trending-up',
    color: 'investment',
    kind: 'portfolio',
  }),
} as const satisfies Record<ACCOUNT_CATEGORIES, AccountCategoryDefinition>;

type AccountCategoryRegistry = typeof ACCOUNT_CATEGORY_REGISTRY;

type CategoriesWithFlag<Flag extends 'goalEligible' | 'budgetAttachable'> = {
  [K in keyof AccountCategoryRegistry]: AccountCategoryRegistry[K][Flag] extends true ? K : never;
}[keyof AccountCategoryRegistry];

const categoriesWithFlag = <Flag extends 'goalEligible' | 'budgetAttachable'>(flag: Flag) =>
  Object.values(ACCOUNT_CATEGORIES).filter(
    (category) => ACCOUNT_CATEGORY_REGISTRY[category][flag] === true,
  ) as CategoriesWithFlag<Flag>[];

type KindRegistry = typeof ACCOUNT_KIND_REGISTRY;

/** Categories whose kind has `Key` equal to `Value`; typed from the registry so call sites narrow. */
type CategoriesOfKindWith<Key extends keyof AccountKindDefinition, Value> = {
  [K in keyof AccountCategoryRegistry]: KindRegistry[AccountCategoryRegistry[K]['kind']][Key] extends Value ? K : never;
}[keyof AccountCategoryRegistry];

/** The kind of an account category. An unknown category (a newer server value) is a plain deposit. */
export const getAccountKind = (category: ACCOUNT_CATEGORIES): AccountKind =>
  ACCOUNT_CATEGORY_REGISTRY[category]?.kind ?? 'deposit';

/** The detail row accounts of a category carry, or null when the kind has none. */
export const getAccountDetailType = (category: ACCOUNT_CATEGORIES): AccountDetailType | null =>
  ACCOUNT_KIND_REGISTRY[getAccountKind(category)].detail;

/** The categories whose kind owns a detail row and a dedicated creation flow (`/loans`, `/vehicles`, `/assets`). */
export const DEDICATED_FLOW_ACCOUNT_CATEGORIES = Object.values(ACCOUNT_CATEGORIES).filter(
  (category) => getAccountDetailType(category) !== null,
) as CategoriesOfKindWith<'detail', AccountDetailType>[];

type DedicatedFlowAccountCategory = CategoriesOfKindWith<'detail', AccountDetailType>;

export const isDedicatedFlowAccountCategory = (
  category: ACCOUNT_CATEGORIES,
): category is DedicatedFlowAccountCategory => getAccountDetailType(category) !== null;

/** Every category whose accounts are of `kind`, for queries that filter on `accountCategory`. */
export const getAccountCategoriesOfKind = (kind: AccountKind): ACCOUNT_CATEGORIES[] =>
  Object.values(ACCOUNT_CATEGORIES).filter((category) => getAccountKind(category) === kind);

/**
 * True when an account shows a credit limit: its kind has one, or one is already stored (an account
 * moved between categories keeps the limit it had, so it stays visible and editable).
 */
export const showsCreditLimit = ({
  category,
  creditLimit,
}: {
  category: ACCOUNT_CATEGORIES;
  creditLimit: number | null | undefined;
}): boolean => ACCOUNT_KIND_REGISTRY[getAccountKind(category)].creditLimit || Number(creditLimit ?? 0) !== 0;

/** True when the category's accounts are loans: a loan detail row, payments, a derived balance. */
export const isLoanCategory = (category: ACCOUNT_CATEGORIES | null | undefined): boolean =>
  category != null && getAccountKind(category) === 'loan';

/** True when the category's accounts are portfolio accounts: a `Portfolios` row points at each one. */
export const isPortfolioCategory = (category: ACCOUNT_CATEGORIES | null | undefined): boolean =>
  category != null && getAccountKind(category) === 'portfolio';

/** True when the category's accounts are valued assets (a vehicle or real estate): a valuation log, no ordinary transactions. */
export const isAssetCategory = (category: ACCOUNT_CATEGORIES | null | undefined): boolean =>
  category != null && getAccountKind(category) === 'asset';

/**
 * What an asset account's value comes from.
 * - `depreciation`: a curve from the latest valuation (or the purchase) down to a floor.
 * - `valuation-log`: the latest valuation on or before the date, with the purchase price as the first
 *   point; nothing is assumed between entries.
 */
export type AssetValueSource = 'depreciation' | 'valuation-log';

/** The fields an asset's detail rows can carry beyond the valuation columns every asset has. */
export const ASSET_FIELDS = [
  'make',
  'model',
  'trim',
  'year',
  'vehicleClass',
  'depreciationPreset',
  'customAnnualRatePct',
  'salvageFloorPct',
  'currentMileage',
  'address',
] as const;
export type AssetField = (typeof ASSET_FIELDS)[number];

export type AssetFieldRule = 'required' | 'optional';

interface AssetCategoryRules {
  valueSource: AssetValueSource;
  /** The fields the category carries; a field not listed is neither shown nor accepted. */
  fields: Partial<Record<AssetField, AssetFieldRule>>;
}

const REAL_ESTATE_RULES = { valueSource: 'valuation-log', fields: { address: 'optional' } } as const;

/**
 * Which fields each asset category requires or allows and where its value comes from. The vehicle
 * columns mirror `POST /vehicles`; a test pins the two together. Real estate is created through
 * `POST /assets`, which validates its body against these rules.
 */
export const ASSET_CATEGORY_RULES = {
  [ACCOUNT_CATEGORIES.vehicle]: {
    valueSource: 'depreciation',
    fields: {
      make: 'required',
      model: 'required',
      trim: 'optional',
      year: 'required',
      vehicleClass: 'required',
      depreciationPreset: 'optional',
      customAnnualRatePct: 'optional',
      salvageFloorPct: 'optional',
      currentMileage: 'optional',
    },
  },
  [ACCOUNT_CATEGORIES.house]: REAL_ESTATE_RULES,
  [ACCOUNT_CATEGORIES.apartment]: REAL_ESTATE_RULES,
  [ACCOUNT_CATEGORIES.land]: REAL_ESTATE_RULES,
} as const satisfies Record<AssetCategory, AssetCategoryRules>;

type AssetCategoryKey = keyof typeof ASSET_CATEGORY_RULES;

/** Every category of the asset kind, typed so a new one must be given rules. */
type AssetCategory = CategoriesOfKindWith<'detail', 'asset'>;

/** Categories created through `POST /assets`: the asset categories valued by their log alone. */
export const REAL_ESTATE_CATEGORIES = [
  ACCOUNT_CATEGORIES.house,
  ACCOUNT_CATEGORIES.apartment,
  ACCOUNT_CATEGORIES.land,
] as const;
export type RealEstateCategory = (typeof REAL_ESTATE_CATEGORIES)[number];

export const getAssetValueSource = (category: ACCOUNT_CATEGORIES): AssetValueSource | null =>
  isAssetCategory(category) ? ASSET_CATEGORY_RULES[category as AssetCategoryKey].valueSource : null;

export const isRealEstateCategory = (category: ACCOUNT_CATEGORIES | null | undefined): category is RealEstateCategory =>
  category != null && (REAL_ESTATE_CATEGORIES as readonly ACCOUNT_CATEGORIES[]).includes(category);

/**
 * How an existing account moves from one category to another.
 * - `direct`: the generic account update; neither side carries a detail row.
 * - `attach-loan`: loan details are attached, which moves the account into the loan category.
 * `null` means the move is not allowed: a category whose kind owns a detail row is entered only
 * through that detail's own flow, and leaves it only by dropping the detail.
 */
export type CategoryConversion = 'direct' | 'attach-loan';

export const getCategoryConversion = ({
  from,
  to,
}: {
  from: ACCOUNT_CATEGORIES;
  to: ACCOUNT_CATEGORIES;
}): CategoryConversion | null => {
  if (getAccountDetailType(from) !== null) return null;
  if (getAccountDetailType(to) === null) return 'direct';
  return getAccountDetailType(to) === 'loan' ? 'attach-loan' : null;
};

/** True when the category's kind is a liability kind (credit card, loan). */
export const isLiabilityCategory = (category: ACCOUNT_CATEGORIES): boolean =>
  ACCOUNT_KIND_REGISTRY[getAccountKind(category)].liability;

/** The section a category's accounts are listed under; an unknown category (a newer server value) lands in `banking`. */
export const getAccountSection = (category: ACCOUNT_CATEGORIES): AccountSectionId =>
  ACCOUNT_KIND_REGISTRY[getAccountKind(category)].section;

export const GOAL_ELIGIBLE_ACCOUNT_CATEGORIES: readonly ACCOUNT_CATEGORIES[] = categoriesWithFlag('goalEligible');

/** The account categories a budget plan may attach. */
export const BUDGET_PLAN_ATTACHABLE_ACCOUNT_CATEGORIES: readonly ACCOUNT_CATEGORIES[] =
  categoriesWithFlag('budgetAttachable');

export type NetWorthLiabilityKind = CategoriesOfKindWith<'liability', true>;
export const NET_WORTH_LIABILITY_KINDS = Object.values(ACCOUNT_CATEGORIES).filter(
  isLiabilityCategory,
) as NetWorthLiabilityKind[];

/** Where linking puts the balance residual the post-link sync leaves unexplained. */
export const LINK_RESIDUAL_TARGETS = ['opening-balance', 'adjustment'] as const;
export type LinkResidualTarget = (typeof LINK_RESIDUAL_TARGETS)[number];

/**
 * Known structure for account externalData field.
 * This is a JSONB field that can contain additional custom data.
 */
export interface AccountExternalData {
  /** Bank connection linking metadata (for linked system accounts) */
  bankConnection?: {
    linkedAt: string; // ISO date string
    linkingStrategy: 'forward-only' | 'full-reconciliation';
    balanceReconciliation: {
      systemBalance: Decimal;
      externalBalance: Decimal;
      difference: Decimal;
      adjustmentTransactionId: RecordId | null;
      /** Where the post-link residual goes. Absent means the opening-balance path. */
      residualTarget?: LinkResidualTarget;
      /** Residual the post-link sync left unexplained, folded into the opening balance. */
      absorbedResidual?: Decimal;
      /**
       * Set at link time for queue-synced providers, whose residual cannot be
       * measured until the worker persists the sync. The queue's completion
       * path runs the deferred absorb and clears this.
       */
      pendingAbsorb?: boolean;
    };
  };
  // Allow any additional custom fields
  [key: string]: unknown;
}

export interface AccountModel extends EntityLogoFields {
  type: ACCOUNT_TYPES;
  id: RecordId;
  name: string;
  initialBalance: number;
  refInitialBalance: number;
  currentBalance: number;
  refCurrentBalance: number;
  creditLimit: number;
  refCreditLimit: number;
  accountCategory: ACCOUNT_CATEGORIES;
  defaultPaymentType: PAYMENT_TYPES | null;
  currencyCode: string;
  userId: number;
  externalId?: RecordId;
  externalUrl: string | null;
  status: ACCOUNT_STATUSES;
  excludeFromStats: boolean;
  bankDataProviderConnectionId?: RecordId;
  /**
   * Provider type denormalized from the connection so the account list / card can render
   * the bank logo without a per-account `GET /connections/:id` round-trip. Safe to expose
   * to share recipients (who can't reach the owner-scoped connection-details endpoint).
   */
  bankProviderType?: BANK_PROVIDER_TYPE | null;
  bankSeamAt: string | null;
  /** Present on user-facing list/detail responses; absent on internal serializations. */
  share?: ResourceShareInfo;
  /** Decimals, symbol and kind of the account currency as the account owner defines them. */
  currencyMeta?: CurrencyMeta;
}

/**
 * Serialized account wire shape (DB → API): every monetary field is a decimal,
 * `id`/`type`/`accountCategory` are plain
 * strings, and owner-only bank-link metadata is stripped for share recipients.
 * The single source of truth for both the backend serializer's return type and
 * the frontend loan/account response shapes, so the two can't drift.
 */
export interface AccountApiResponse extends EntityLogoFields {
  id: string;
  name: string;
  initialBalance: number;
  refInitialBalance: number;
  currentBalance: number;
  refCurrentBalance: number;
  creditLimit: number;
  refCreditLimit: number;
  type: string;
  accountCategory: string;
  defaultPaymentType: PAYMENT_TYPES | null;
  currencyCode: string;
  userId: number;
  externalId: string | null;
  externalUrl: string | null;
  status: ACCOUNT_STATUSES;
  excludeFromStats: boolean;
  bankDataProviderConnectionId: string | null;
  /** Provider type denormalized from the connection so the frontend can render the
   *  bank logo without a per-account connection-details lookup (which is owner-scoped
   *  and unreachable for share recipients). */
  bankProviderType: BANK_PROVIDER_TYPE | null;
  /** Start of the day a manual account was linked to a bank: rows before it stay editable. */
  bankSeamAt: string | null;
  needsRelink?: boolean;
  /** Present on user-facing list/detail responses; absent on internal serializations. */
  share?: ResourceShareInfo;
  /** Decimals, symbol and kind of the account currency as the account owner defines them. */
  currencyMeta?: CurrencyMeta;
}

/**
 * Serialized account-group wire shape (DB → API), with nested accounts already
 * serialized and child groups nested the same way. The single source of truth
 * for both the backend serializer's return type and the frontend group type, so
 * the two can't drift.
 */
export interface AccountGroupApiResponse extends EntityLogoFields {
  id: string;
  name: string;
  userId: number;
  parentGroupId: string | null;
  bankDataProviderConnectionId: string | null;
  accounts: AccountApiResponse[];
  childGroups: AccountGroupApiResponse[];
}

/**
 * Account model with computed `needsRelink` flag.
 * Used in API responses where the backend computes whether an Enable Banking
 * account needs to be re-linked due to schema migration (externalId was uid,
 * now should be identification_hash).
 */
export interface AccountWithRelinkStatus extends AccountModel {
  needsRelink: boolean;
}

export interface BalanceModel {
  id: RecordId;
  date: Date;
  amount: number;
  accountId: RecordId;
  account: Omit<AccountModel, 'systemType'>;
}

/** Index signature for bodies whose keys accept an explicit `null` (clear the
 *  stored value) alongside "absent = leave alone". Opt-in per body,
 *  so nulls stay rejected on every other endpoint body. */
type NullableBodyPayload = {
  [key: string | number]: string | number | boolean | null | undefined;
};

export interface CreateAccountBody extends NullableBodyPayload, EntityLogoPayload {
  accountCategory: AccountModel['accountCategory'];
  defaultPaymentType?: AccountModel['defaultPaymentType'];
  currencyCode: AccountModel['currencyCode'];
  name: AccountModel['name'];
  initialBalance: AccountModel['initialBalance'];
  creditLimit: AccountModel['creditLimit'];
  type?: AccountModel['type'];
  externalUrl?: string | null;
}

export interface UpdateAccountBody extends NullableBodyPayload, EntityLogoPayload {
  accountCategory?: AccountModel['accountCategory'];
  defaultPaymentType?: AccountModel['defaultPaymentType'];
  name?: AccountModel['name'];
  currentBalance?: AccountModel['currentBalance'];
  initialBalance?: AccountModel['initialBalance'];
  creditLimit?: AccountModel['creditLimit'];
  status?: ACCOUNT_STATUSES;
  excludeFromStats?: boolean;
  externalUrl?: string | null;
}
