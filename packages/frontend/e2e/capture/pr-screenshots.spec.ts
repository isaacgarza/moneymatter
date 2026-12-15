import { type BrowserContextOptions, expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

import { scenariosFromEnv } from './scenarios';

const VIEWPORT_HEIGHT = 900;
const SKELETON_SETTLE_TIMEOUT_MS = 15_000;
const PAINT_SETTLE_MS = 750;
// The auth and user calls decide whether the app shows the signed-in shell, so they are never held.
const ALWAYS_ALLOWED_API = /\/api\/v1\/(auth|user)(\/|\?|$)/;

const outDir = process.env.CAPTURE_OUT;
if (!outDir) throw new Error('CAPTURE_OUT is required: the folder the PNGs are written to');

const scenarios = scenariosFromEnv({ env: process.env });

test.describe.configure({ mode: 'serial' });

let storageState: BrowserContextOptions['storageState'];

test.beforeAll(async ({ browser }) => {
  mkdirSync(outDir, { recursive: true });

  // A demo account holds generated data only, so a capture never sees a real user's finances.
  const context = await browser.newContext();
  const response = await context.request.post('/api/v1/demo');
  expect(response.ok(), `POST /api/v1/demo returned ${response.status()}`).toBe(true);
  storageState = await context.storageState();
  await context.close();
});

for (const scenario of scenarios) {
  test(scenario.name, async ({ browser }) => {
    const context = await browser.newContext({
      storageState,
      viewport: { width: scenario.width, height: VIEWPORT_HEIGHT },
      colorScheme: scenario.theme,
      deviceScaleFactor: 1,
    });

    await context.addInitScript(
      ({ theme, collapsed }) => {
        localStorage.setItem('preferred-theme', theme);
        localStorage.setItem('sidebar:collapsed', String(collapsed));
      },
      { theme: scenario.theme, collapsed: scenario.sidebar === 'collapsed' },
    );

    const page = await context.newPage();

    if (scenario.holdApi) {
      await page.route(/\/api\/v1\//, (route) => {
        if (ALWAYS_ALLOWED_API.test(route.request().url())) return route.continue();
        // The request is never answered, so the page stays in its loading state.
        return new Promise<void>(() => {});
      });
    }

    await page.goto(scenario.route);
    await expect(page.locator('main').first()).toBeVisible();

    if (!scenario.holdApi) {
      // The app holds an SSE stream open, so the network never goes idle: wait for the skeletons instead.
      await page
        .locator('.animate-pulse')
        .first()
        .waitFor({ state: 'detached', timeout: SKELETON_SETTLE_TIMEOUT_MS })
        .catch(() => {});
    }
    await page.waitForTimeout(PAINT_SETTLE_MS);

    await page.screenshot({ path: path.join(outDir, `${scenario.name}.png`), fullPage: true });
    await context.close();
  });
}
