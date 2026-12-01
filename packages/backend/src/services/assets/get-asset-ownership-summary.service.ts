import { SHARE_PERMISSIONS, TRANSACTION_TYPES } from '@bt/shared/types';
import { roundToCurrency } from '@common/lib/currency-precision';
import { Money, moneyToApiDecimal } from '@common/types/money';
import Subscriptions from '@models/subscriptions.model';
import { withTransaction } from '@services/common/with-transaction';
import { convertSubscriptionAmountToAccountCurrency } from '@services/subscriptions/convert-subscription-amount';
import { monthlyMultiplier } from '@services/subscriptions/get-subscriptions-summary';
import { Op } from 'sequelize';

import { findRealEstateOrThrow } from './helpers';

const MONTHS_PER_YEAR = 12;

/** A percentage of the value to one decimal, or null when the property has no value to measure against. */
const percentOfValue = ({ amount, value }: { amount: number; value: number }): number | null =>
  value > 0 ? Math.round((amount / value) * 1000) / 10 : null;

/**
 * What the recurring payments attached to a property come to in a year, in the property's currency:
 * expenses (tax, insurance, HOA, upkeep) as the yearly cost, income subscriptions (rent) as the yearly
 * rent. Only active subscriptions with an amount count. Yearly figures are the expected amount times its
 * schedule, so a weekly bill is 52 payments a year only approximately (the summary's 4.33 weeks a month).
 * The yields are against the property's current value; they are null while it has none (a sold property).
 */
const getAssetOwnershipSummaryImpl = async ({ userId, accountId }: { userId: number; accountId: string }) => {
  const asset = await findRealEstateOrThrow({ userId, accountId, permission: SHARE_PERMISSIONS.read });
  const { currencyCode, currentBalance } = asset.account;

  // The attached subscriptions are the owner's, whoever is looking at the property.
  const subscriptions = await Subscriptions.findAll({
    where: { userId: asset.userId, assetAccountId: accountId, isActive: true, expectedAmount: { [Op.ne]: null } },
  });

  const now = new Date();
  let yearlyCost = Money.zero();
  let yearlyRent = Money.zero();
  for (const subscription of subscriptions) {
    const amount = await convertSubscriptionAmountToAccountCurrency({
      subscription,
      accountCurrencyCode: currencyCode,
      date: now,
    });
    if (!amount) continue;

    const yearly = amount.multiply(monthlyMultiplier(subscription) * MONTHS_PER_YEAR);
    if (subscription.transactionType === TRANSACTION_TYPES.income) yearlyRent = yearlyRent.add(yearly);
    else yearlyCost = yearlyCost.add(yearly);
  }

  const round = (money: Money) => roundToCurrency({ money, userId: asset.userId, currencyCode, mode: 'half-even' });
  const cost = await round(yearlyCost);
  const rent = await round(yearlyRent);
  const net = rent.subtract(cost);

  const value = currentBalance.toNumber();
  return {
    currencyCode,
    yearlyCost: moneyToApiDecimal(cost),
    yearlyRent: moneyToApiDecimal(rent),
    netPerYear: moneyToApiDecimal(net),
    grossYieldPct: percentOfValue({ amount: rent.toNumber(), value }),
    costPct: percentOfValue({ amount: cost.toNumber(), value }),
    netYieldPct: percentOfValue({ amount: net.toNumber(), value }),
  };
};

export const getAssetOwnershipSummary = withTransaction(getAssetOwnershipSummaryImpl);
