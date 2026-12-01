import { getCurrencyDecimals } from '@common/lib/currency-precision';
import { Money } from '@common/types/money';
import { logger } from '@js/utils';
import AccountValuations from '@models/account-valuations.model';
import Accounts from '@models/accounts.model';
import AssetDetails from '@models/asset-details.model';
import ExchangeRates from '@models/exchange-rates.model';
import UserExchangeRates from '@models/user-exchange-rates.model';
import UsersCurrencies from '@models/users-currencies.model';
import { computeAssetValue, toAssetValueCurve, type AssetValueCurve } from '@services/assets/compute-asset-value';
import { API_LAYER_BASE_CURRENCY_CODE } from '@services/exchange-rates/constants';
import { buildUsdRateLookup } from '@services/stats/build-usd-rate-lookup';
import {
  createFindLatestUsdRate,
  createGetExchangeRate,
} from '@services/stats/get-combined-balance-history/exchange-rate-lookup';
import { VEHICLE_JOIN } from '@services/vehicles/helpers';
import { endOfDay, format, parseISO, startOfDay, subDays } from 'date-fns';
import { Op } from 'sequelize';

const formatDate = (date: Date | string): string => format(date, 'yyyy-MM-dd');

// An asset contributes nothing before its purchase: it did not exist in net worth yet.
const vehicleValueAtDate = (vehicle: VehicleCompute, dateStr: string): number => {
  if (vehicle.purchaseDate > dateStr) return 0;

  return computeAssetValue({
    purchasePrice: vehicle.purchasePrice,
    purchaseDate: vehicle.purchaseDate,
    valuations: vehicle.valuations,
    curve: vehicle.curve,
    asOf: parseISO(dateStr),
  }).toMinorUnits({ decimals: vehicle.accountDecimals });
};

interface VehicleCompute {
  id: string;
  accountId: string;
  accountCurrencyCode: string;
  /** Decimals of the account currency: the scale of every anchor and per-day value of this vehicle. */
  accountDecimals: number;
  purchaseDate: string;
  purchasePrice: Money;
  /** The depreciation curve of a vehicle; null for an asset valued by its log alone (real estate). */
  curve: AssetValueCurve | null;
  /** The account's valuations up to the end of the range, each an absolute value. */
  valuations: AccountValuations[];
}

/**
 * Day-by-day value of every asset account of a user (vehicles and real estate), in minor units of
 * the base currency. A vehicle follows its depreciation curve; real estate is worth what its log says.
 *
 * Why we don't read `Balances` for vehicles: those rows are sparse — written
 * only on vehicle create, on a new valuation, and on the 7-day lazy refresh.
 * Filling forward from those snapshots makes the chart show a flat vehicle
 * value across the entire range. Instead, we recompute the depreciation curve
 * for each chart date using the same pure function the live read path uses.
 *
 * Anchor handling mirrors `refresh-vehicle-value.service`: start from
 * (purchaseDate, purchasePrice), then each valuation on the vehicle's account
 * resets the anchor to its (date, value). For dates before a
 * vehicle's purchase, it contributes 0 — it didn't exist in net worth yet.
 */
export const calculateVehiclesBalanceHistory = async ({
  userId,
  maxDate,
  uniqueDates,
  userBaseCurrencyPromise,
  decimals,
}: {
  userId: number;
  maxDate: string;
  uniqueDates: string[];
  userBaseCurrencyPromise: Promise<Pick<UsersCurrencies, 'currencyCode'> | null>;
  /** Decimals of the base currency: the scale of the returned per-day values. */
  decimals: number;
}): Promise<Map<string, number> | null> => {
  const [userBaseCurrency, vehicles] = await Promise.all([
    userBaseCurrencyPromise,
    AssetDetails.findAll({
      where: { userId },
      include: [
        { ...VEHICLE_JOIN, required: false },
        { model: Accounts, attributes: ['id', 'currencyCode', 'excludeFromStats'] },
      ],
    }),
  ]);

  if (!userBaseCurrency?.currencyCode || vehicles.length === 0) {
    return null;
  }

  const activeVehicles = vehicles.filter((v) => v.account && !v.account.excludeFromStats);

  if (activeVehicles.length === 0) {
    return null;
  }

  const accountIds = activeVehicles.map((v) => v.accountId);

  const valuations = await AccountValuations.findAll({
    where: { accountId: { [Op.in]: accountIds }, date: { [Op.lte]: maxDate } },
    order: [
      ['accountId', 'ASC'],
      ['date', 'ASC'],
    ],
  });

  const valuationsByAccount = new Map<string, AccountValuations[]>();
  for (const valuation of valuations) {
    const list = valuationsByAccount.get(valuation.accountId);
    if (list) list.push(valuation);
    else valuationsByAccount.set(valuation.accountId, [valuation]);
  }

  const decimalsByCurrency = new Map<string, number>();
  for (const { account } of activeVehicles) {
    decimalsByCurrency.set(account.currencyCode, await getCurrencyDecimals({ userId, code: account.currencyCode }));
  }

  const vehicleComputes: VehicleCompute[] = activeVehicles.map((asset) => {
    const vehicle = asset.vehicle;
    const accountDecimals = decimalsByCurrency.get(asset.account.currencyCode)!;
    const compute: VehicleCompute = {
      id: asset.id,
      accountId: asset.accountId,
      accountCurrencyCode: asset.account.currencyCode,
      accountDecimals,
      purchaseDate: asset.purchaseDate,
      purchasePrice: asset.purchasePrice,
      curve: vehicle ? toAssetValueCurve(vehicle) : null,
      valuations: valuationsByAccount.get(asset.accountId) ?? [],
    };

    return compute;
  });

  const minRangeDate = uniqueDates[0] ?? maxDate;
  const dataFetchMinDate = format(subDays(parseISO(minRangeDate), 7), 'yyyy-MM-dd');

  const vehicleCurrencyCodes = [...new Set(vehicleComputes.map((v) => v.accountCurrencyCode))];
  const usdRateQuoteCodes = [...new Set([userBaseCurrency.currencyCode, ...vehicleCurrencyCodes])].filter(
    (code) => code !== API_LAYER_BASE_CURRENCY_CODE,
  );

  type ExchangeRateRow = Pick<UserExchangeRates, 'baseCode' | 'quoteCode' | 'date' | 'rate'>;

  const [userCustomExchangeRates, systemExchangeRates] = await Promise.all([
    UserExchangeRates.findAll({
      where: {
        userId,
        baseCode: { [Op.in]: vehicleCurrencyCodes },
        quoteCode: userBaseCurrency.currencyCode,
        date: { [Op.between]: [dataFetchMinDate, maxDate] },
      },
      attributes: ['baseCode', 'quoteCode', 'date', 'rate'],
      raw: true,
    }) as Promise<ExchangeRateRow[]>,
    ExchangeRates.findAll({
      where: {
        baseCode: API_LAYER_BASE_CURRENCY_CODE,
        quoteCode: { [Op.in]: usdRateQuoteCodes },
        date: {
          [Op.between]: [startOfDay(parseISO(dataFetchMinDate)), endOfDay(parseISO(maxDate))],
        },
      },
      order: [
        ['quoteCode', 'ASC'],
        ['date', 'ASC'],
      ],
      raw: true,
    }),
  ]);

  const userRatesMap = new Map<string, number>();
  for (const r of userCustomExchangeRates) {
    userRatesMap.set(`${r.baseCode}_${formatDate(r.date)}`, r.rate);
  }

  const { usdRatesMap, usdRateDatesByQuote } = await buildUsdRateLookup({
    systemRates: systemExchangeRates,
    quoteCodes: usdRateQuoteCodes,
    windowStart: dataFetchMinDate,
  });

  const missingRateCurrencies = new Set<string>();
  const getExchangeRate = createGetExchangeRate({
    userBaseCurrencyCode: userBaseCurrency.currencyCode,
    userRatesMap,
    findLatestUsdRate: createFindLatestUsdRate({ usdRatesMap, usdRateDatesByQuote }),
    onMissingRate: ({ currencyCode, approximated }) => {
      if (!approximated) missingRateCurrencies.add(currencyCode);
    },
  });

  const vehicleValuesByDate = new Map<string, number>();
  for (const dateStr of uniqueDates) {
    let totalInBaseMinor = 0;
    for (const vehicle of vehicleComputes) {
      const valueInAccountMinor = vehicleValueAtDate(vehicle, dateStr);
      if (valueInAccountMinor === 0) continue;
      const rate = getExchangeRate(vehicle.accountCurrencyCode, dateStr);
      totalInBaseMinor += Money.fromMinorUnits({ value: valueInAccountMinor, decimals: vehicle.accountDecimals })
        .multiply(rate)
        .roundHalfEven(decimals)
        .toMinorUnits({ decimals });
    }
    vehicleValuesByDate.set(dateStr, totalInBaseMinor);
  }

  if (missingRateCurrencies.size > 0) {
    logger.warn('Vehicle history exchange rate fallback to 1:1', {
      userId,
      baseCurrency: userBaseCurrency.currencyCode,
      currencies: Array.from(missingRateCurrencies),
      dateRange: { from: minRangeDate, to: maxDate },
    });
  }

  return vehicleValuesByDate;
};
