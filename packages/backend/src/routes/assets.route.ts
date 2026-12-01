import createAsset from '@controllers/assets/create-asset';
import getAsset from '@controllers/assets/get-asset';
import getAssetOwnershipSummary from '@controllers/assets/get-asset-ownership-summary';
import sellAsset from '@controllers/assets/sell-asset';
import unsellAsset from '@controllers/assets/unsell-asset';
import updateAsset from '@controllers/assets/update-asset';
import { authenticateSession } from '@middlewares/better-auth';
import { checkBaseCurrencyLock } from '@middlewares/check-base-currency-lock';
import { Router } from 'express';

const router = Router({});

router.use(authenticateSession);

router.get('/:accountId', getAsset);
router.get('/:accountId/ownership-summary', getAssetOwnershipSummary);
router.post('/', checkBaseCurrencyLock, createAsset);
router.patch('/:accountId', checkBaseCurrencyLock, updateAsset);
router.post('/:accountId/sell', checkBaseCurrencyLock, sellAsset);
router.delete('/:accountId/sale', checkBaseCurrencyLock, unsellAsset);

export default router;
