import { type Locator, expect } from '@playwright/test';

// A translation key that was never resolved renders as its own path, e.g.
// "planned.subscriptions.createTitle". The first segments are the top-level
// namespaces of the locale files, so ordinary text with a dot never matches.
const RAW_KEY_PATTERN =
  /\b(?:planned|pages|common|accounts|account|sidebar|navigation|breadcrumbs|errors|forms|dialogs|layout|transactions|loans|investments)\.[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*/g;

/**
 * Fails when the text under `locator` contains an unresolved translation key. A page whose route does
 * not declare the locale chunk a component reads shows the key instead of its copy.
 */
export async function expectNoRawI18nKeys({ locator }: { locator: Locator }): Promise<void> {
  await expect(locator).toBeVisible();
  const text = (await locator.innerText()) ?? '';
  expect(text.match(RAW_KEY_PATTERN) ?? [], 'unresolved translation keys on screen').toEqual([]);
}
