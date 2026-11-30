import createAsset from '@controllers/assets/create-asset';
import getAsset from '@controllers/assets/get-asset';
import updateAsset from '@controllers/assets/update-asset';
import { authenticateSession } from '@middlewares/better-auth';
import { checkBaseCurrencyLock } from '@middlewares/check-base-currency-lock';
import { Router } from 'express';

const router = Router({});

router.use(authenticateSession);

router.get('/:accountId', getAsset);
router.post('/', checkBaseCurrencyLock, createAsset);
router.patch('/:accountId', checkBaseCurrencyLock, updateAsset);

export default router;
