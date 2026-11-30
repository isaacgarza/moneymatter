import { describe, expect, it } from '@jest/globals';

import { normalizeLegacyArchive } from './normalize-legacy-archive';

describe('normalizeLegacyArchive', () => {
  it('drops MCC mappings and clears mcc_rule stamps, keeping other sources', () => {
    const transactions = [
      { id: 1, categorizationMeta: { source: 'mcc_rule', categorizedAt: '2024-01-01' } },
      { id: 2, categorizationMeta: { source: 'manual', categorizedAt: '2024-01-01' } },
      { id: 3, categorizationMeta: null },
    ];
    const parsedByPath = new Map<string, unknown>([
      ['data/transactions.json', transactions],
      ['data/user-merchant-category-codes.json', [{ id: 'x' }]],
    ]);

    normalizeLegacyArchive({ formatVersion: 99, parsedByPath });

    expect(parsedByPath.has('data/user-merchant-category-codes.json')).toBe(false);
    expect(transactions.map((row) => row.categorizationMeta?.source ?? null)).toEqual([null, 'manual', null]);
  });

  it('stamps legacy soft-deleted rows as reconciliation and leaves other rows alone', () => {
    const transactions: Record<string, unknown>[] = [
      { id: 1, deletedAt: '2024-01-01T00:00:00.000Z' },
      { id: 2, deletedAt: '2024-01-01T00:00:00.000Z', deletionReason: 'trash' },
      { id: 3, deletedAt: null, deletionReason: null },
    ];
    const parsedByPath = new Map<string, unknown>([['data/transactions.json', transactions]]);

    normalizeLegacyArchive({ formatVersion: 99, parsedByPath });

    expect(transactions.map((row) => row.deletionReason)).toEqual(['reconciliation', 'trash', null]);
  });

  it('restores accounts of removed categories as their replacement and keeps every other category', () => {
    const accounts = [
      { id: 1, accountCategory: 'current-account' },
      { id: 2, accountCategory: 'bonus' },
      { id: 3, accountCategory: 'insurance' },
      { id: 4, accountCategory: 'cash' },
      { id: 5, accountCategory: 'saving' },
      { id: 6, accountCategory: 'overdraft' },
    ];
    const parsedByPath = new Map<string, unknown>([['data/accounts.json', accounts]]);

    normalizeLegacyArchive({ formatVersion: 99, parsedByPath });

    expect(accounts.map((row) => row.accountCategory)).toEqual([
      'checking',
      'general',
      'general',
      'cash',
      'saving',
      'credit-card',
    ]);
  });

  describe('vehicle anchors', () => {
    const vehicle = (patch: Record<string, unknown> = {}) => ({
      id: 'v1',
      userId: 1,
      accountId: 'acc-car',
      valueAnchor: 1500075,
      valueAnchorDate: '2026-11-12',
      ...patch,
    });

    it('moves the stored anchor into a valuation, as stored, and drops the columns', () => {
      const vehicles = [vehicle()];
      const parsedByPath = new Map<string, unknown>([['data/vehicles.json', vehicles]]);

      normalizeLegacyArchive({ formatVersion: 3, parsedByPath });

      expect(vehicles[0]).not.toHaveProperty('valueAnchor');
      expect(vehicles[0]).not.toHaveProperty('valueAnchorDate');
      expect(parsedByPath.get('data/account-valuations.json')).toEqual([
        expect.objectContaining({ userId: 1, accountId: 'acc-car', date: '2026-11-12', value: 1500075, note: null }),
      ]);
    });

    it('writes no valuation for a vehicle without an anchor', () => {
      const parsedByPath = new Map<string, unknown>([
        ['data/vehicles.json', [vehicle({ valueAnchor: null, valueAnchorDate: null })]],
      ]);

      normalizeLegacyArchive({ formatVersion: 3, parsedByPath });

      expect(parsedByPath.has('data/account-valuations.json')).toBe(false);
    });

    it('removes the override transactions of a vehicle account and keeps every other transaction', () => {
      const override = (patch: Record<string, unknown>) => ({
        transferNature: 'transfer_out_wallet',
        externalData: { balanceAdjustment: true },
        accountId: 'acc-car',
        ...patch,
      });
      const kept = [
        override({ id: 'other-account', accountId: 'acc-bank' }),
        override({ id: 'import-transfer', externalData: {} }),
        { id: 'plain', accountId: 'acc-bank', transferNature: 'not_transfer' },
      ];
      const parsedByPath = new Map<string, unknown>([
        ['data/vehicles.json', [vehicle()]],
        ['data/transactions.json', [override({ id: 'override' }), ...kept]],
      ]);

      normalizeLegacyArchive({ formatVersion: 3, parsedByPath });

      expect(parsedByPath.get('data/transactions.json')).toEqual(kept);
    });
  });

  describe('vehicle details', () => {
    const asset = (patch: Record<string, unknown> = {}) => ({
      id: 'a1',
      userId: 1,
      accountId: 'acc-car',
      purchasePrice: '20000',
      purchaseDate: '2024-01-01',
      make: 'Toyota',
      model: 'Camry',
      trim: null,
      year: 2020,
      vehicleClass: 'sedan',
      depreciationPreset: 'class-default',
      customAnnualRatePct: null,
      salvageFloorPct: '10.00',
      currentMileage: 42000,
      valueLastComputedAt: '2026-11-01T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
      ...patch,
    });

    it('moves the vehicle columns of an asset row into a detail row that reuses its id', () => {
      const assets = [asset()];
      const parsedByPath = new Map<string, unknown>([['data/vehicles.json', assets]]);

      normalizeLegacyArchive({ formatVersion: 4, parsedByPath });

      expect(parsedByPath.get('data/vehicle-details.json')).toEqual([
        {
          id: 'a1',
          assetDetailsId: 'a1',
          userId: 1,
          make: 'Toyota',
          model: 'Camry',
          trim: null,
          year: 2020,
          vehicleClass: 'sedan',
          depreciationPreset: 'class-default',
          customAnnualRatePct: null,
          salvageFloorPct: '10.00',
          currentMileage: 42000,
          valueLastComputedAt: '2026-11-01T00:00:00.000Z',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-02-01T00:00:00.000Z',
        },
      ]);
      expect(assets[0]).toEqual({
        id: 'a1',
        userId: 1,
        accountId: 'acc-car',
        purchasePrice: '20000',
        purchaseDate: '2024-01-01',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-02-01T00:00:00.000Z',
      });
    });

    it('gives an asset row without a make no detail row', () => {
      const parsedByPath = new Map<string, unknown>([['data/vehicles.json', [asset({ make: undefined })]]]);

      normalizeLegacyArchive({ formatVersion: 4, parsedByPath });

      expect(parsedByPath.has('data/vehicle-details.json')).toBe(false);
    });

    it('leaves an archive that already has detail rows as it is', () => {
      const details = [{ id: 'a1', assetDetailsId: 'a1', userId: 1, make: 'Toyota' }];
      const assets = [asset({ make: undefined, model: undefined })];
      const parsedByPath = new Map<string, unknown>([
        ['data/vehicles.json', assets],
        ['data/vehicle-details.json', details],
      ]);

      normalizeLegacyArchive({ formatVersion: 5, parsedByPath });

      expect(parsedByPath.get('data/vehicle-details.json')).toBe(details);
    });
  });

  describe('portfolio accounts', () => {
    const portfolio = (patch: Record<string, unknown> = {}): Record<string, unknown> => ({
      id: 'p1',
      userId: 7,
      name: 'Brokerage',
      displayCurrencyCode: null,
      deletedAt: null,
      ...patch,
    });

    it('gives a portfolio with no account an empty portfolio account, in the archive money format', () => {
      const portfolios = [portfolio()];
      const parsedByPath = new Map<string, unknown>([
        ['data/portfolios.json', portfolios],
        ['data/users-currencies.json', [{ currencyCode: 'EUR', isDefaultCurrency: true }]],
      ]);

      normalizeLegacyArchive({ formatVersion: 4, parsedByPath });

      const [account] = parsedByPath.get('data/accounts.json') as Record<string, unknown>[];
      expect(portfolios[0]!.accountId).toBe(account!.id);
      expect(account).toMatchObject({
        name: 'Brokerage',
        userId: 7,
        accountCategory: 'portfolio',
        type: 'system',
        currencyCode: 'EUR',
        status: 'active',
        excludeFromStats: true,
        currentBalance: '0',
        initialBalance: '0',
      });
    });

    it('writes cents before format 4, archives the account of a trashed portfolio and prefers the display currency', () => {
      const parsedByPath = new Map<string, unknown>([
        ['data/portfolios.json', [portfolio({ displayCurrencyCode: 'PLN', deletedAt: '2026-10-01T00:00:00Z' })]],
        ['data/accounts.json', [{ id: 'existing' }]],
      ]);

      normalizeLegacyArchive({ formatVersion: 3, parsedByPath });

      const accounts = parsedByPath.get('data/accounts.json') as Record<string, unknown>[];
      expect(accounts).toHaveLength(2);
      expect(accounts[0]).toEqual({ id: 'existing' });
      expect(accounts[1]).toMatchObject({ currencyCode: 'PLN', status: 'archived', currentBalance: 0 });
    });

    it('leaves a portfolio that has an account alone', () => {
      const parsedByPath = new Map<string, unknown>([['data/portfolios.json', [portfolio({ accountId: 'a1' })]]]);

      normalizeLegacyArchive({ formatVersion: 4, parsedByPath });

      expect(parsedByPath.has('data/accounts.json')).toBe(false);
    });
  });
});
