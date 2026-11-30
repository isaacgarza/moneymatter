import {
  ACCOUNT_CATEGORIES,
  BUDGET_PLAN_ATTACHABLE_ACCOUNT_CATEGORIES,
  DEDICATED_FLOW_ACCOUNT_CATEGORIES,
  GOAL_ELIGIBLE_ACCOUNT_CATEGORIES,
  NET_WORTH_LIABILITY_KINDS,
  getAccountCategoriesOfKind,
  getAccountDetailType,
  getAccountKind,
  getAccountSection,
  getAssetValueSource,
  getCategoryConversion,
  isAssetCategory,
  isDedicatedFlowAccountCategory,
  isLiabilityCategory,
  isLoanCategory,
  isPortfolioCategory,
  isRealEstateCategory,
  showsCreditLimit,
  ASSET_CATEGORY_RULES,
  ASSET_FIELDS,
  REAL_ESTATE_CATEGORIES,
} from '@bt/shared/types';

// Pins the lists the account-category registry derives, so moving them onto the
// registry cannot change which categories each one holds.
describe('account category derived lists', () => {
  it('dedicated flow holds loan, vehicle, real estate and portfolio', () => {
    expect([...DEDICATED_FLOW_ACCOUNT_CATEGORIES]).toEqual([
      ACCOUNT_CATEGORIES.loan,
      ACCOUNT_CATEGORIES.vehicle,
      ACCOUNT_CATEGORIES.house,
      ACCOUNT_CATEGORIES.apartment,
      ACCOUNT_CATEGORIES.land,
      ACCOUNT_CATEGORIES.portfolio,
    ]);
  });

  it('isDedicatedFlowAccountCategory is true only for loan, vehicle, real estate and portfolio', () => {
    const dedicated = Object.values(ACCOUNT_CATEGORIES).filter(isDedicatedFlowAccountCategory);
    expect(dedicated).toEqual([
      ACCOUNT_CATEGORIES.loan,
      ACCOUNT_CATEGORIES.vehicle,
      ACCOUNT_CATEGORIES.house,
      ACCOUNT_CATEGORIES.apartment,
      ACCOUNT_CATEGORIES.land,
      ACCOUNT_CATEGORIES.portfolio,
    ]);
  });

  it('goal eligible categories', () => {
    expect(new Set(GOAL_ELIGIBLE_ACCOUNT_CATEGORIES)).toEqual(
      new Set([
        ACCOUNT_CATEGORIES.checking,
        ACCOUNT_CATEGORIES.general,
        ACCOUNT_CATEGORIES.cash,
        ACCOUNT_CATEGORIES.saving,
        ACCOUNT_CATEGORIES.investment,
        ACCOUNT_CATEGORIES.crypto,
      ]),
    );
  });

  it('budget plan attachable categories', () => {
    expect(new Set(BUDGET_PLAN_ATTACHABLE_ACCOUNT_CATEGORIES)).toEqual(
      new Set([
        ACCOUNT_CATEGORIES.checking,
        ACCOUNT_CATEGORIES.general,
        ACCOUNT_CATEGORIES.cash,
        ACCOUNT_CATEGORIES.saving,
        ACCOUNT_CATEGORIES.creditCard,
      ]),
    );
  });

  it('net worth liability kinds', () => {
    expect([...NET_WORTH_LIABILITY_KINDS]).toEqual([ACCOUNT_CATEGORIES.creditCard, ACCOUNT_CATEGORIES.loan]);
  });

  it('only assets, portfolios and loans leave the banking section; investment and crypto stay in it', () => {
    const bySection = (section: string) =>
      Object.values(ACCOUNT_CATEGORIES).filter((category) => getAccountSection(category) === section);
    const assets = [
      ACCOUNT_CATEGORIES.vehicle,
      ACCOUNT_CATEGORIES.house,
      ACCOUNT_CATEGORIES.apartment,
      ACCOUNT_CATEGORIES.land,
    ];

    expect(bySection('assets')).toEqual(assets);
    expect(bySection('loans')).toEqual([ACCOUNT_CATEGORIES.loan]);
    expect(bySection('investing')).toEqual([ACCOUNT_CATEGORIES.portfolio]);
    expect(bySection('banking')).toEqual(
      Object.values(ACCOUNT_CATEGORIES).filter(
        (category) =>
          !assets.includes(category) &&
          category !== ACCOUNT_CATEGORIES.loan &&
          category !== ACCOUNT_CATEGORIES.portfolio,
      ),
    );
  });

  it('an unknown category lands in banking', () => {
    expect(getAccountSection('from-a-newer-server' as ACCOUNT_CATEGORIES)).toBe('banking');
  });
});

describe('account kinds', () => {
  const kindOf = (kind: string) =>
    Object.values(ACCOUNT_CATEGORIES).filter((category) => getAccountKind(category) === kind);

  it('maps every category to one kind', () => {
    expect(kindOf('deposit')).toEqual([
      ACCOUNT_CATEGORIES.checking,
      ACCOUNT_CATEGORIES.general,
      ACCOUNT_CATEGORIES.cash,
      ACCOUNT_CATEGORIES.saving,
    ]);
    expect(kindOf('credit')).toEqual([ACCOUNT_CATEGORIES.creditCard]);
    expect(kindOf('investment')).toEqual([ACCOUNT_CATEGORIES.investment, ACCOUNT_CATEGORIES.crypto]);
    expect(kindOf('asset')).toEqual([
      ACCOUNT_CATEGORIES.vehicle,
      ACCOUNT_CATEGORIES.house,
      ACCOUNT_CATEGORIES.apartment,
      ACCOUNT_CATEGORIES.land,
    ]);
    expect(kindOf('portfolio')).toEqual([ACCOUNT_CATEGORIES.portfolio]);
    expect(kindOf('loan')).toEqual([ACCOUNT_CATEGORIES.loan]);
  });

  it('carries a detail only for asset and loan kinds', () => {
    expect(getAccountDetailType(ACCOUNT_CATEGORIES.vehicle)).toBe('asset');
    expect(getAccountDetailType(ACCOUNT_CATEGORIES.house)).toBe('asset');
    expect(getAccountDetailType(ACCOUNT_CATEGORIES.portfolio)).toBe('portfolio');
    expect(getAccountDetailType(ACCOUNT_CATEGORIES.loan)).toBe('loan');
    expect(getAccountDetailType(ACCOUNT_CATEGORIES.checking)).toBeNull();
    expect(getAccountDetailType(ACCOUNT_CATEGORIES.creditCard)).toBeNull();
  });

  it('isLiabilityCategory is true only for credit and loan kinds', () => {
    const liabilities = Object.values(ACCOUNT_CATEGORIES).filter(isLiabilityCategory);
    expect(liabilities).toEqual([ACCOUNT_CATEGORIES.creditCard, ACCOUNT_CATEGORIES.loan]);
  });

  it('an unknown category behaves as a plain deposit', () => {
    const unknown = 'from-a-newer-server' as ACCOUNT_CATEGORIES;

    expect(getAccountKind(unknown)).toBe('deposit');
    expect(getAccountDetailType(unknown)).toBeNull();
    expect(isLiabilityCategory(unknown)).toBe(false);
    expect(isDedicatedFlowAccountCategory(unknown)).toBe(false);
  });

  it('isLoanCategory and isAssetCategory match their kind and nothing else', () => {
    const all = Object.values(ACCOUNT_CATEGORIES);

    expect(all.filter(isLoanCategory)).toEqual([ACCOUNT_CATEGORIES.loan]);
    expect(all.filter(isAssetCategory)).toEqual([
      ACCOUNT_CATEGORIES.vehicle,
      ACCOUNT_CATEGORIES.house,
      ACCOUNT_CATEGORIES.apartment,
      ACCOUNT_CATEGORIES.land,
    ]);
  });

  it('isPortfolioCategory matches the portfolio kind and nothing else', () => {
    expect(Object.values(ACCOUNT_CATEGORIES).filter(isPortfolioCategory)).toEqual([ACCOUNT_CATEGORIES.portfolio]);
    expect(isPortfolioCategory(undefined)).toBe(false);
    expect(isPortfolioCategory(null)).toBe(false);
  });

  it('isLoanCategory and isAssetCategory are false for a missing category', () => {
    expect(isLoanCategory(undefined)).toBe(false);
    expect(isLoanCategory(null)).toBe(false);
    expect(isAssetCategory(undefined)).toBe(false);
    expect(isAssetCategory(null)).toBe(false);
  });

  it('getAccountCategoriesOfKind lists the categories of each kind', () => {
    expect(getAccountCategoriesOfKind('loan')).toEqual([ACCOUNT_CATEGORIES.loan]);
    expect(getAccountCategoriesOfKind('asset')).toEqual([
      ACCOUNT_CATEGORIES.vehicle,
      ACCOUNT_CATEGORIES.house,
      ACCOUNT_CATEGORIES.apartment,
      ACCOUNT_CATEGORIES.land,
    ]);
    expect(getAccountCategoriesOfKind('credit')).toEqual([ACCOUNT_CATEGORIES.creditCard]);
  });
});

describe('category conversions', () => {
  const convert = (from: ACCOUNT_CATEGORIES, to: ACCOUNT_CATEGORIES) => getCategoryConversion({ from, to });

  it('moves between categories without a detail directly', () => {
    expect(convert(ACCOUNT_CATEGORIES.general, ACCOUNT_CATEGORIES.checking)).toBe('direct');
    expect(convert(ACCOUNT_CATEGORIES.checking, ACCOUNT_CATEGORIES.saving)).toBe('direct');
  });

  it('moves an account into loan by attaching loan details', () => {
    expect(convert(ACCOUNT_CATEGORIES.general, ACCOUNT_CATEGORIES.loan)).toBe('attach-loan');
    expect(convert(ACCOUNT_CATEGORIES.creditCard, ACCOUNT_CATEGORIES.loan)).toBe('attach-loan');
  });

  it('never moves into or out of an asset category, and never out of a loan', () => {
    expect(convert(ACCOUNT_CATEGORIES.general, ACCOUNT_CATEGORIES.vehicle)).toBeNull();
    expect(convert(ACCOUNT_CATEGORIES.general, ACCOUNT_CATEGORIES.house)).toBeNull();
    expect(convert(ACCOUNT_CATEGORIES.house, ACCOUNT_CATEGORIES.general)).toBeNull();
    expect(convert(ACCOUNT_CATEGORIES.apartment, ACCOUNT_CATEGORIES.land)).toBeNull();
    expect(convert(ACCOUNT_CATEGORIES.general, ACCOUNT_CATEGORIES.portfolio)).toBeNull();
    expect(convert(ACCOUNT_CATEGORIES.portfolio, ACCOUNT_CATEGORIES.general)).toBeNull();
    expect(convert(ACCOUNT_CATEGORIES.loan, ACCOUNT_CATEGORIES.general)).toBeNull();
    expect(convert(ACCOUNT_CATEGORIES.vehicle, ACCOUNT_CATEGORIES.general)).toBeNull();
    expect(convert(ACCOUNT_CATEGORIES.loan, ACCOUNT_CATEGORIES.loan)).toBeNull();
  });
});

describe('credit limit visibility', () => {
  it('shows a credit limit for the credit kind and no other', () => {
    const shown = Object.values(ACCOUNT_CATEGORIES).filter((category) =>
      showsCreditLimit({ category, creditLimit: 0 }),
    );

    expect(shown).toEqual(getAccountCategoriesOfKind('credit'));
  });

  it('keeps a stored limit visible on an account of any other kind', () => {
    expect(showsCreditLimit({ category: ACCOUNT_CATEGORIES.checking, creditLimit: 500 })).toBe(true);
    expect(showsCreditLimit({ category: ACCOUNT_CATEGORIES.checking, creditLimit: 0 })).toBe(false);
    expect(showsCreditLimit({ category: ACCOUNT_CATEGORIES.checking, creditLimit: null })).toBe(false);
  });
});

describe('asset category rules', () => {
  const assetCategories = getAccountCategoriesOfKind('asset');

  it('every asset category has rules, and no other category does', () => {
    expect(Object.keys(ASSET_CATEGORY_RULES).toSorted()).toEqual([...assetCategories].toSorted());
  });

  it('values a vehicle by depreciation and real estate by its log alone', () => {
    expect(getAssetValueSource(ACCOUNT_CATEGORIES.vehicle)).toBe('depreciation');
    for (const category of REAL_ESTATE_CATEGORIES) expect(getAssetValueSource(category)).toBe('valuation-log');
    expect(getAssetValueSource(ACCOUNT_CATEGORIES.checking)).toBeNull();
    expect(getAssetValueSource(ACCOUNT_CATEGORIES.loan)).toBeNull();
  });

  it('real estate categories are the asset categories valued by their log', () => {
    expect(assetCategories.filter((category) => getAssetValueSource(category) === 'valuation-log')).toEqual([
      ...REAL_ESTATE_CATEGORIES,
    ]);
    expect(Object.values(ACCOUNT_CATEGORIES).filter(isRealEstateCategory)).toEqual([...REAL_ESTATE_CATEGORIES]);
    expect(isRealEstateCategory(undefined)).toBe(false);
    expect(isRealEstateCategory(ACCOUNT_CATEGORIES.vehicle)).toBe(false);
  });

  it('rules only name known fields', () => {
    for (const category of assetCategories) {
      for (const field of Object.keys(ASSET_CATEGORY_RULES[category as keyof typeof ASSET_CATEGORY_RULES].fields)) {
        expect(ASSET_FIELDS).toContain(field);
      }
    }
  });

  it('a vehicle requires make, model, year and class; real estate requires nothing', () => {
    const required = (category: keyof typeof ASSET_CATEGORY_RULES) =>
      Object.entries(ASSET_CATEGORY_RULES[category].fields)
        .filter(([, rule]) => rule === 'required')
        .map(([field]) => field)
        .toSorted();

    expect(required(ACCOUNT_CATEGORIES.vehicle)).toEqual(['make', 'model', 'vehicleClass', 'year']);
    for (const category of REAL_ESTATE_CATEGORIES) expect(required(category)).toEqual([]);
  });
});
