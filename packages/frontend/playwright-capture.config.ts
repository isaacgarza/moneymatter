import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

// Separate from playwright.config.ts so `npm run test:e2e` never runs the capture specs.
// The capture script starts the stack and waits for it before this runs, so there is no globalSetup.
const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173';
const outDir = process.env.CAPTURE_OUT || 'pr-screenshots';

export default defineConfig({
  testDir: './e2e/capture',
  fullyParallel: false,
  workers: 1,
  retries: 1,
  reporter: [['list'], ['json', { outputFile: path.join(outDir, 'playwright-results.json') }]],
  use: {
    baseURL,
    ignoreHTTPSErrors: true,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  timeout: 90_000,
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
