import { describe, expect, it } from '@jest/globals';
import { ERROR_CODES } from '@js/errors';
import * as helpers from '@tests/helpers';

describe('net worth filter settings slice', () => {
  it('has no netWorth slice until the user saves one', async () => {
    const fetched = await helpers.getUserSettings({ raw: true });

    expect(fetched.netWorth).toBeUndefined();
  });

  it('stores only the patched component', async () => {
    await helpers.patchUserSettings({ raw: true, patch: { netWorth: { includeLoans: false } } });

    const fetched = await helpers.getUserSettings({ raw: true });
    expect(fetched.netWorth).toStrictEqual({ includeLoans: false });
  });

  it('keeps the saved components when another one is patched', async () => {
    await helpers.patchUserSettings({ raw: true, patch: { netWorth: { includeLoans: false } } });
    await helpers.patchUserSettings({ raw: true, patch: { netWorth: { includeVehicles: false } } });

    const fetched = await helpers.getUserSettings({ raw: true });
    expect(fetched.netWorth).toStrictEqual({ includeLoans: false, includeVehicles: false });
  });

  it('rejects a value that is not a boolean and keeps the stored slice', async () => {
    await helpers.patchUserSettings({ raw: true, patch: { netWorth: { includeVentures: false } } });

    const response = await helpers.patchUserSettings({ patch: { netWorth: { includeVentures: 'no' } } });

    expect(response.statusCode).toBe(ERROR_CODES.ValidationError);
    const fetched = await helpers.getUserSettings({ raw: true });
    expect(fetched.netWorth).toStrictEqual({ includeVentures: false });
  });
});
