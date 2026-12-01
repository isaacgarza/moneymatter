import { DEPRECIATION_PRESET, VEHICLE_CLASS } from '@bt/shared/types';
import { Money } from '@common/types/money';
import { describe, expect, it } from '@jest/globals';

import { type AssetValueCurve, computeAssetValue } from './compute-asset-value';

const purchasePrice = Money.fromDecimal(300_000);
const purchaseDate = '2022-01-01';
const day = (value: string) => new Date(`${value}T12:00:00`);

const valuation = (date: string, value: number) => ({ date, value: Money.fromDecimal(value) });

const curve: AssetValueCurve = {
  vehicleClass: VEHICLE_CLASS.sedan,
  preset: DEPRECIATION_PRESET.custom,
  customAnnualRatePct: 10,
  salvageFloorPct: 10,
};

const house = (valuations: ReturnType<typeof valuation>[], asOf: string) =>
  computeAssetValue({ purchasePrice, purchaseDate, valuations, curve: null, asOf: day(asOf) }).toNumber();

describe('computeAssetValue without a curve', () => {
  it('is the purchase price while the log is empty', () => {
    expect(house([], '2026-06-01')).toBe(300_000);
  });

  it('is the latest entry on or before the day, whatever order the log is in', () => {
    const log = [valuation('2025-01-01', 350_000), valuation('2023-01-01', 320_000), valuation('2027-01-01', 999_000)];

    expect(house(log, '2026-06-01')).toBe(350_000);
    expect(house(log, '2024-06-01')).toBe(320_000);
  });

  it('lets an entry dated the purchase day replace the purchase price', () => {
    expect(house([valuation(purchaseDate, 310_000)], '2026-06-01')).toBe(310_000);
  });

  it('ignores an entry dated before the purchase, as the history always has', () => {
    expect(house([valuation('2021-06-01', 250_000)], '2026-06-01')).toBe(300_000);
  });

  it('falls back to the purchase price on a day before the purchase', () => {
    expect(house([valuation('2023-01-01', 320_000)], '2021-01-01')).toBe(300_000);
  });
});

describe('computeAssetValue with a curve', () => {
  const vehicle = (valuations: ReturnType<typeof valuation>[], asOf: string) =>
    computeAssetValue({ purchasePrice, purchaseDate, valuations, curve, asOf: day(asOf) }).toNumber();

  it('is the anchor itself on the anchor day', () => {
    expect(vehicle([], purchaseDate)).toBe(300_000);
    expect(vehicle([valuation('2023-01-01', 200_000)], '2023-01-01')).toBe(200_000);
  });

  it('depreciates from the purchase, then restarts from a later valuation', () => {
    const fromPurchase = vehicle([], '2024-01-01');
    expect(fromPurchase).toBeLessThan(300_000);

    const restarted = vehicle([valuation('2023-01-01', 280_000)], '2024-01-01');
    expect(restarted).toBeGreaterThan(fromPurchase);
    expect(restarted).toBeLessThan(280_000);
  });
});
