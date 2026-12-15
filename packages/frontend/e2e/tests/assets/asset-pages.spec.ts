import { type BrowserContext, type Page, expect, test } from '@playwright/test';

import {
  completeOnboarding,
  createProperty,
  createSubscription,
  createVehicle,
  extractId,
} from '../../helpers/api-client';
import { loginViaUI } from '../../helpers/auth';
import { expectNoRawI18nKeys } from '../../helpers/i18n';
import { buildTestCredentials, signUpAndVerify } from '../../helpers/test-setup';

const CURRENCY = 'USD';
const PROPERTY_NAME = 'Broadview Street';
const VEHICLE_NAME = 'Family Sedan';

const creds = buildTestCredentials({ prefix: 'assets' });

test.describe.configure({ mode: 'serial' });

test.describe('Asset pages', () => {
  let context: BrowserContext;
  let page: Page;
  let propertyAccountId = '';
  let vehicleId = '';

  // One sign-in for the whole spec: the API rate-limits repeated sign-ins, so a login per test fails the later ones.
  test.beforeAll(async ({ browser }) => {
    await signUpAndVerify({ creds });
    context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
    page = await context.newPage();
    await loginViaUI({ page, email: creds.email, password: creds.password });

    const request = page.request;
    await completeOnboarding({ request, currencyCode: CURRENCY });
    propertyAccountId = await createProperty({
      request,
      name: PROPERTY_NAME,
      currencyCode: CURRENCY,
      purchasePrice: 475_000,
    });
    vehicleId = extractId(
      await createVehicle({ request, name: VEHICLE_NAME, currencyCode: CURRENCY, purchasePrice: 20_000 }),
    );
  });

  test.afterAll(async () => {
    await context.close();
  });

  test('the Assets page lists the property and the vehicle in plain text', async () => {
    await page.goto('/assets');

    await expect(page.getByText(PROPERTY_NAME)).toBeVisible();
    await expect(page.getByText(VEHICLE_NAME)).toBeVisible();
    await expectNoRawI18nKeys({ locator: page.locator('body') });
  });

  test('a vehicle page shows no raw translation keys', async () => {
    await page.goto(`/accounts/vehicles/${vehicleId}`);

    await expect(page.getByText(VEHICLE_NAME).first()).toBeVisible();
    await expectNoRawI18nKeys({ locator: page.locator('body') });
  });

  test('the add rent or cost dialog on a property page shows no raw translation keys', async () => {
    await page.goto(`/accounts/property/${propertyAccountId}`);

    await page.getByRole('button', { name: 'Add rent or cost' }).click();

    await expectNoRawI18nKeys({ locator: page.getByRole('dialog') });
  });

  test('the add rent or cost dialog asks for a day, not a time of day', async () => {
    await page.goto(`/accounts/property/${propertyAccountId}`);
    await page.getByRole('button', { name: 'Add rent or cost' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.locator('input[type="date"]')).toHaveCount(1);
    await expect(dialog.locator('input[type="datetime-local"]')).toHaveCount(0);
  });

  test('the link transactions dialog on a property page shows no raw translation keys', async () => {
    await createSubscription({
      request: page.request,
      payload: {
        name: 'Rent',
        type: 'subscription',
        transactionType: 'income',
        expectedAmount: 2_000,
        expectedCurrencyCode: CURRENCY,
        frequency: 'monthly',
        startDate: '2026-01-01',
        assetAccountId: propertyAccountId,
      },
    });

    await page.goto(`/accounts/property/${propertyAccountId}`);
    await page.getByRole('button', { name: 'Link transactions' }).click();

    await expectNoRawI18nKeys({ locator: page.getByRole('dialog') });
  });
});
