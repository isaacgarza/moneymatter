import { ACCOUNT_TYPES, type RealEstateCategory } from '@bt/shared/types';
import { Money } from '@common/types/money';
import { ValidationError } from '@js/errors';
import { createAccount as createAccountInDb } from '@models/accounts.model';
import AssetDetails from '@models/asset-details.model';
import { calculateRefAmount } from '@services/calculate-ref-amount.service';
import { withTransaction } from '@services/common/with-transaction';
import { ensureUserCurrencyConnected } from '@services/sharing/auth/ensure-currency-connected.service';
import { roundPositiveAmount } from '@services/transactions/round-positive-amount';

import { ASSET_RESPONSE_INCLUDE } from './helpers';

interface CreateAssetParams {
  userId: number;
  category: RealEstateCategory;
  name: string;
  currencyCode: string;
  purchasePrice: Money;
  purchaseDate: string;
  address?: string | null;
}

/**
 * Creates a real estate account and its details. The account starts at the purchase price, which is
 * the first point of its value; later valuations replace it from their date on.
 */
const createAssetImpl = async ({
  userId,
  category,
  name,
  currencyCode,
  purchasePrice,
  purchaseDate,
  address = null,
}: CreateAssetParams) => {
  await ensureUserCurrencyConnected({ userId, currencyCode });

  const price = await roundPositiveAmount({ money: purchasePrice, userId, currencyCode });
  const refPrice = await calculateRefAmount({
    userId,
    definitionOwnerUserId: userId,
    amount: price,
    baseCode: currencyCode,
    date: new Date(),
  });
  const zero = Money.zero();

  const account = await createAccountInDb({
    userId,
    name,
    currencyCode,
    accountCategory: category,
    type: ACCOUNT_TYPES.system,
    initialBalance: price,
    refInitialBalance: refPrice,
    creditLimit: zero,
    refCreditLimit: zero,
  });
  if (!account) throw new ValidationError({ message: 'Failed to create asset account' });

  const asset = await AssetDetails.create({
    accountId: account.id,
    userId,
    purchasePrice: price,
    purchaseDate,
    address,
  });

  return AssetDetails.findByPk(asset.id, { include: ASSET_RESPONSE_INCLUDE });
};

export const createAsset = withTransaction(createAssetImpl);
