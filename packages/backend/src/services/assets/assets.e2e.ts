import {
  ACCOUNT_CATEGORIES,
  ACCOUNT_STATUSES,
  ACCOUNT_VALUATION_SOURCES,
  asDecimal,
  TRANSACTION_TYPES,
  VEHICLE_CLASS,
} from '@bt/shared/types';
import { generateRandomRecordId } from '@common/lib/record-id-helpers';
import { describe, expect, it } from '@jest/globals';
import * as helpers from '@tests/helpers';
import { format, subDays, subYears } from 'date-fns';

const day = (date: Date) => format(date, 'yyyy-MM-dd');

function houseBody(overrides: Partial<Parameters<typeof helpers.createAsset>[0]> = {}) {
  return {
    category: ACCOUNT_CATEGORIES.house,
    name: 'Maple Street',
    currencyCode: 'USD',
    purchasePrice: 300_000,
    purchaseDate: day(subYears(new Date(), 4)),
    address: '12 Maple Street',
    ...overrides,
  } as Parameters<typeof helpers.createAsset>[0];
}

const createHouse = (overrides: Partial<Parameters<typeof helpers.createAsset>[0]> = {}) =>
  helpers.createAsset({ ...houseBody(overrides), raw: true });

const balanceOf = async (accountId: string) =>
  Number((await helpers.getAccounts()).find((account) => account.id === accountId)!.currentBalance);

describe('Real estate assets', () => {
  describe('POST /assets', () => {
    it('creates a house whose account starts at the purchase price', async () => {
      const asset = await createHouse();

      expect(asset.category).toBe(ACCOUNT_CATEGORIES.house);
      expect(asset.address).toBe('12 Maple Street');
      expect(asset.purchasePrice).toBe(300_000);
      expect(asset.valueAnchor).toBeNull();
      expect(asset.account!.accountCategory).toBe(ACCOUNT_CATEGORIES.house);
      expect(asset.account!.currentBalance).toBe(300_000);

      const accounts = await helpers.getAccounts();
      const found = accounts.find((account) => account.id === asset.accountId);
      expect(found!.accountCategory).toBe(ACCOUNT_CATEGORIES.house);
      expect(Number(found!.currentBalance)).toBe(300_000);
    });

    it.each([ACCOUNT_CATEGORIES.apartment, ACCOUNT_CATEGORIES.land])(
      'creates a %s without an address',
      async (category) => {
        const asset = await createHouse({ category: category as never, address: undefined });

        expect(asset.category).toBe(category);
        expect(asset.address).toBeNull();
        expect(asset.account!.accountCategory).toBe(category);
      },
    );

    it('rejects a vehicle category, a vehicle field, a non-positive price and a missing name', async () => {
      const accountsBefore = (await helpers.getAccounts()).length;

      const vehicleCategory = await helpers.createAsset({ ...houseBody({ category: 'vehicle' as never }), raw: false });
      expect(vehicleCategory.statusCode).toBe(422);

      const vehicleField = await helpers.createAsset({ ...houseBody({ make: 'Toyota' }), raw: false });
      expect(vehicleField.statusCode).toBe(422);

      const noPrice = await helpers.createAsset({ ...houseBody({ purchasePrice: 0 }), raw: false });
      expect(noPrice.statusCode).toBe(422);

      const noName = await helpers.createAsset({ ...houseBody({ name: '' }), raw: false });
      expect(noName.statusCode).toBe(422);

      expect(await helpers.getAccounts()).toHaveLength(accountsBefore);
    });

    it('is refused on the generic accounts endpoint', async () => {
      const accountsBefore = (await helpers.getAccounts()).length;

      const response = await helpers.createAccount({
        payload: helpers.buildAccountPayload({ accountCategory: ACCOUNT_CATEGORIES.house }),
        raw: false,
      });

      expect(response.statusCode).toBe(422);
      expect(await helpers.getAccounts()).toHaveLength(accountsBefore);
    });
  });

  describe('GET and PATCH /assets/:accountId', () => {
    it('returns the asset of an account', async () => {
      const created = await createHouse();

      const asset = await helpers.getAsset({ accountId: created.accountId, raw: true });

      expect(asset.id).toBe(created.id);
      expect(asset.address).toBe('12 Maple Street');
    });

    it('answers 404 for an unknown account and for a vehicle account', async () => {
      const unknown = await helpers.getAsset({ accountId: generateRandomRecordId(), raw: false });
      expect(unknown.statusCode).toBe(404);

      const vehicle = await helpers.createVehicle({
        name: 'Car',
        currencyCode: 'USD',
        make: 'Toyota',
        model: 'Camry',
        year: 2020,
        vehicleClass: VEHICLE_CLASS.sedan,
        purchasePrice: 25_000,
        purchaseDate: day(subYears(new Date(), 1)),
        raw: true,
      });
      const vehicleAsAsset = await helpers.getAsset({ accountId: vehicle.accountId, raw: false });
      expect(vehicleAsAsset.statusCode).toBe(404);

      const vehicleUpdate = await helpers.updateAsset({ accountId: vehicle.accountId, name: 'Nope', raw: false });
      expect(vehicleUpdate.statusCode).toBe(404);
    });

    it('renames the account and edits or clears the address', async () => {
      const created = await createHouse();

      const renamed = await helpers.updateAsset({
        accountId: created.accountId,
        name: 'Home',
        address: '99 Oak Avenue',
        raw: true,
      });
      expect(renamed.address).toBe('99 Oak Avenue');
      expect(renamed.account!.name).toBe('Home');

      const cleared = await helpers.updateAsset({ accountId: created.accountId, address: null, raw: true });
      expect(cleared.address).toBeNull();
      expect(cleared.account!.name).toBe('Home');
    });

    it('sets, rounds and clears the cost basis without touching the value', async () => {
      const created = await createHouse();
      expect(created.costBasis).toBeNull();

      const set = await helpers.updateAsset({ accountId: created.accountId, costBasis: 180_000.456, raw: true });
      expect(set.costBasis).toBe(180_000.46);
      expect(set.account!.currentBalance).toBe(300_000);

      const zero = await helpers.updateAsset({ accountId: created.accountId, costBasis: 0, raw: true });
      expect(zero.costBasis).toBe(0);

      const negative = await helpers.updateAsset({ accountId: created.accountId, costBasis: -1, raw: false });
      expect(negative.statusCode).toBe(422);
      expect((await helpers.getAsset({ accountId: created.accountId, raw: true })).costBasis).toBe(0);

      const cleared = await helpers.updateAsset({ accountId: created.accountId, costBasis: null, raw: true });
      expect(cleared.costBasis).toBeNull();
      expect(await balanceOf(created.accountId)).toBe(300_000);
    });

    it('refuses a field a house does not have, and a change of the purchase price', async () => {
      const created = await createHouse();

      const unknownField = await helpers.updateAsset({ accountId: created.accountId, make: 'Toyota', raw: false });
      expect(unknownField.statusCode).toBe(422);

      const priceChange = await helpers.updateAsset({ accountId: created.accountId, purchasePrice: 1, raw: false });
      expect(priceChange.statusCode).toBe(422);
    });
  });

  describe('Value', () => {
    it('stays at the purchase price: nothing depreciates and nothing is assumed', async () => {
      const asset = await createHouse({ purchaseDate: day(subYears(new Date(), 15)) });

      // The account list is read after years of "age"; a vehicle would have lost value by now.
      expect(await balanceOf(asset.accountId)).toBe(300_000);
      expect((await helpers.getAsset({ accountId: asset.accountId, raw: true })).account!.currentBalance).toBe(300_000);
    });

    it('follows the latest valuation on or before today, and returns to the price when it is removed', async () => {
      const asset = await createHouse();

      await helpers.setAssetValue({ accountId: asset.accountId, value: 340_000, time: subDays(new Date(), 30) });
      expect(await balanceOf(asset.accountId)).toBe(340_000);

      const log = await helpers.getAccountValuations({ accountId: asset.accountId, raw: true });
      expect(log).toHaveLength(1);

      await helpers.deleteAccountValuation({ id: log[0]!.id, raw: true });
      expect(await balanceOf(asset.accountId)).toBe(300_000);
    });

    it('ignores a valuation dated before the purchase, as its history does', async () => {
      const asset = await createHouse();

      await helpers.setAssetValue({ accountId: asset.accountId, value: 250_000, time: subYears(new Date(), 6) });

      expect(await balanceOf(asset.accountId)).toBe(300_000);
    });

    it('lets a later entry replace an earlier one, and ignores an entry dated after today', async () => {
      const asset = await createHouse();

      await helpers.setAssetValue({ accountId: asset.accountId, value: 320_000, time: subDays(new Date(), 60) });
      await helpers.setAssetValue({ accountId: asset.accountId, value: 350_000, time: subDays(new Date(), 10) });
      expect(await balanceOf(asset.accountId)).toBe(350_000);

      // A backdated entry older than the latest one does not change today's value.
      await helpers.setAssetValue({ accountId: asset.accountId, value: 310_000, time: subDays(new Date(), 90) });
      expect(await balanceOf(asset.accountId)).toBe(350_000);

      const fetched = await helpers.getAsset({ accountId: asset.accountId, raw: true });
      expect(fetched.valueAnchor).toBe(350_000);
      expect(fetched.valueAnchorDate).toBe(day(subDays(new Date(), 10)));
    });

    it('records where each valuation came from, defaulting to manual, and a same-day entry replaces it', async () => {
      const asset = await createHouse();
      const date = subDays(new Date(), 20);

      await helpers.setAssetValue({ accountId: asset.accountId, value: 320_000, time: subDays(new Date(), 40) });
      await helpers.setAssetValue({
        accountId: asset.accountId,
        value: 340_000,
        time: date,
        source: ACCOUNT_VALUATION_SOURCES.appraisal,
      });

      const log = await helpers.getAccountValuations({ accountId: asset.accountId, raw: true });
      expect(log.map((entry) => [entry.value, entry.source])).toEqual([
        [340_000, ACCOUNT_VALUATION_SOURCES.appraisal],
        [320_000, ACCOUNT_VALUATION_SOURCES.manual],
      ]);

      await helpers.setAssetValue({
        accountId: asset.accountId,
        value: 345_000,
        time: date,
        source: ACCOUNT_VALUATION_SOURCES.estimate,
      });
      const replaced = await helpers.getAccountValuations({ accountId: asset.accountId, raw: true });
      expect(replaced).toHaveLength(2);
      expect(replaced[0]).toMatchObject({ value: 345_000, source: ACCOUNT_VALUATION_SOURCES.estimate });

      // Re-entering the same day without a source is a manual figure again, not a silent keep of the old source.
      await helpers.setAssetValue({ accountId: asset.accountId, value: 350_000, time: date });
      const reset = await helpers.getAccountValuations({ accountId: asset.accountId, raw: true });
      expect(reset[0]).toMatchObject({ value: 350_000, source: ACCOUNT_VALUATION_SOURCES.manual });
    });

    it('rejects an unknown valuation source', async () => {
      const asset = await createHouse();

      const response = await helpers.balanceAdjustment({
        id: asset.accountId,
        payload: { targetBalance: asDecimal(330_000), source: 'guess' },
        raw: false,
      });

      expect(response.statusCode).toBe(422);
      expect(await helpers.getAccountValuations({ accountId: asset.accountId, raw: true })).toHaveLength(0);
    });

    it('cannot be set below zero', async () => {
      const asset = await createHouse();

      const response = await helpers.balanceAdjustment({
        id: asset.accountId,
        payload: { targetBalance: asDecimal(-1) },
        raw: false,
      });

      expect(response.statusCode).toBe(422);
      expect(await balanceOf(asset.accountId)).toBe(300_000);
    });
  });

  describe('Write guards', () => {
    it('rejects a transaction on a house account', async () => {
      const asset = await createHouse();

      const expense = await helpers.createTransaction({
        payload: helpers.buildTransactionPayload({
          accountId: asset.accountId,
          transactionType: TRANSACTION_TYPES.expense,
        }),
        raw: false,
      });

      expect(expense.statusCode).toBe(422);
      expect(await helpers.getTransactions({ raw: true })).toHaveLength(0);
    });

    it('rejects a direct balance edit and a category change on a house account', async () => {
      const asset = await createHouse();

      const balance = await helpers.makeRequest({
        method: 'put',
        url: `/accounts/${asset.accountId}`,
        payload: { currentBalance: 1 },
      });
      expect(balance.statusCode).toBe(422);

      const category = await helpers.updateAccount({
        id: asset.accountId,
        payload: { accountCategory: ACCOUNT_CATEGORIES.checking },
        raw: false,
      });
      expect(category.statusCode).toBe(422);

      expect(await balanceOf(asset.accountId)).toBe(300_000);
    });
  });

  describe('Alongside vehicles', () => {
    it('keeps houses out of the vehicle list, the vehicle endpoints and the value refresh', async () => {
      const house = await createHouse();
      const vehicle = await helpers.createVehicle({
        name: 'Car',
        currencyCode: 'USD',
        make: 'Toyota',
        model: 'Camry',
        year: 2020,
        vehicleClass: VEHICLE_CLASS.sedan,
        purchasePrice: 25_000,
        purchaseDate: day(subYears(new Date(), 1)),
        raw: true,
      });

      const vehicles = await helpers.getVehicles({ raw: true });
      expect(vehicles.map((item) => item.id)).toEqual([vehicle.id]);

      const houseAsVehicle = await helpers.getVehicleById({ id: house.id, raw: false });
      expect(houseAsVehicle.statusCode).toBe(404);

      const patched = await helpers.updateVehicle({ id: house.id, name: 'Nope', raw: false });
      expect(patched.statusCode).toBe(404);

      // Reading the account list refreshes every vehicle; the house must come through untouched.
      expect(await balanceOf(house.accountId)).toBe(300_000);
    });
  });

  describe('Selling', () => {
    const soldOn = day(subDays(new Date(), 5));

    const accountOf = async (accountId: string) =>
      (await helpers.getAccounts()).find((account) => account.id === accountId)!;

    it('zeroes the value from the sale day, keeps the sale details and archives the account', async () => {
      const asset = await createHouse();
      await helpers.setAssetValue({ accountId: asset.accountId, value: 340_000, time: subDays(new Date(), 30) });

      const sold = await helpers.sellAsset({
        accountId: asset.accountId,
        soldDate: soldOn,
        salePrice: 360_000,
        sellingCosts: 10_000,
        raw: true,
      });

      expect(sold).toMatchObject({ soldDate: soldOn, salePrice: 360_000, sellingCosts: 10_000 });
      // 360,000 - 10,000 - the purchase price, as no cost basis is set.
      expect(sold.realizedGain).toBe(50_000);
      expect(sold.account!.currentBalance).toBe(0);

      const account = await accountOf(asset.accountId);
      expect(account.status).toBe(ACCOUNT_STATUSES.archived);
      expect(Number(account.currentBalance)).toBe(0);

      const log = await helpers.getAccountValuations({ accountId: asset.accountId, raw: true });
      expect(log[0]).toMatchObject({ date: soldOn, value: 0, source: ACCOUNT_VALUATION_SOURCES.sale });
    });

    it('measures the gain against the cost basis when one is set', async () => {
      const asset = await createHouse();
      await helpers.updateAsset({ accountId: asset.accountId, costBasis: 200_000, raw: true });

      const sold = await helpers.sellAsset({
        accountId: asset.accountId,
        soldDate: soldOn,
        salePrice: 320_000,
        raw: true,
      });

      expect(sold.sellingCosts).toBe(0);
      expect(sold.realizedGain).toBe(120_000);
    });

    it('refuses a date before the purchase or the last valuation, a future date and a second sale', async () => {
      const asset = await createHouse();
      await helpers.setAssetValue({ accountId: asset.accountId, value: 340_000, time: subDays(new Date(), 30) });
      const sell = (soldDate: string) =>
        helpers.sellAsset({ accountId: asset.accountId, soldDate, salePrice: 350_000, raw: false });

      expect((await sell(day(subYears(new Date(), 10)))).statusCode).toBe(422);
      expect((await sell(day(subDays(new Date(), 40)))).statusCode).toBe(422);
      expect((await sell(day(subDays(new Date(), -2)))).statusCode).toBe(422);
      expect((await helpers.getAsset({ accountId: asset.accountId, raw: true })).soldDate).toBeNull();

      expect((await sell(soldOn)).statusCode).toBe(200);
      expect((await sell(soldOn)).statusCode).toBe(422);
    });

    it('takes no new value and keeps its sale entry until the sale is undone', async () => {
      const asset = await createHouse();
      await helpers.sellAsset({ accountId: asset.accountId, soldDate: soldOn, salePrice: 350_000, raw: true });

      const valueAfter = await helpers.balanceAdjustment({
        id: asset.accountId,
        payload: { targetBalance: asDecimal(400_000) },
        raw: false,
      });
      expect(valueAfter.statusCode).toBe(422);

      const [saleEntry] = await helpers.getAccountValuations({ accountId: asset.accountId, raw: true });
      const deleted = await helpers.deleteAccountValuation({ id: saleEntry!.id, raw: false });
      expect(deleted.statusCode).toBe(422);
      expect((await accountOf(asset.accountId)).status).toBe(ACCOUNT_STATUSES.archived);
    });

    it('brings the value, the status and an empty sale back when undone', async () => {
      const asset = await createHouse();
      await helpers.setAssetValue({ accountId: asset.accountId, value: 340_000, time: subDays(new Date(), 30) });
      await helpers.sellAsset({ accountId: asset.accountId, soldDate: soldOn, salePrice: 350_000, raw: true });

      const unsold = await helpers.unsellAsset({ accountId: asset.accountId, raw: true });

      expect(unsold).toMatchObject({ soldDate: null, salePrice: null, sellingCosts: null, realizedGain: null });
      expect(unsold.account!.currentBalance).toBe(340_000);
      expect((await accountOf(asset.accountId)).status).toBe(ACCOUNT_STATUSES.active);
      expect(await helpers.getAccountValuations({ accountId: asset.accountId, raw: true })).toHaveLength(1);

      const again = await helpers.unsellAsset({ accountId: asset.accountId, raw: false });
      expect(again.statusCode).toBe(422);
    });
  });

  describe('Deleting', () => {
    it('removes the account and its details', async () => {
      const asset = await createHouse();

      await helpers.deleteAccount({ id: asset.accountId, raw: true });

      const response = await helpers.getAsset({ accountId: asset.accountId, raw: false });
      expect(response.statusCode).toBe(404);
    });
  });

  describe('Value history', () => {
    it('counts a house from its purchase date at its latest valuation', async () => {
      const purchaseDate = day(subDays(new Date(), 40));
      // In the base currency, so the history needs no exchange rate.
      const asset = await createHouse({
        purchaseDate,
        purchasePrice: 200_000,
        currencyCode: global.BASE_CURRENCY.code,
      });
      await helpers.setAssetValue({ accountId: asset.accountId, value: 230_000, time: subDays(new Date(), 10) });

      // A one-day range is a snapshot of that day.
      const snapshot = async (daysAgo: number) => {
        const date = day(subDays(new Date(), daysAgo));
        const result = await helpers.getNetWorthHistory({ from: date, to: date, granularity: 'monthly', raw: true });
        return result.points[0]!;
      };

      expect((await snapshot(45)).assets.vehicles).toBe(0);
      expect((await snapshot(30)).assets.vehicles).toBe(200_000);
      expect((await snapshot(9)).assets.vehicles).toBe(230_000);
      const today = await snapshot(0);
      expect(today.assets.vehicles).toBe(230_000);
      expect(today.assetsTotal).toBe(230_000);
    });
  });
});
