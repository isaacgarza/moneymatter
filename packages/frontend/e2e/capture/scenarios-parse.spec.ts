import { expect, test } from '@playwright/test';

import { buildScenarios, DEFAULT_WIDTHS, parseRoutes, parseWidths, routeSlug } from './scenarios';

test.describe('capture scenarios', () => {
  test('defaults give exactly the 11 documented names', () => {
    const names = buildScenarios({ routes: [], widths: DEFAULT_WIDTHS }).map((scenario) => scenario.name);

    expect(names).toEqual([
      'dashboard--1440--light--open',
      'dashboard--1440--dark--open',
      'dashboard--1280--light--open',
      'dashboard--1280--dark--open',
      'dashboard--1024--light--open',
      'dashboard--1024--dark--open',
      'dashboard--768--light--open',
      'dashboard--768--dark--open',
      'dashboard--1280--light--collapsed',
      'dashboard--1280--dark--collapsed',
      'dashboard-loading--1280--light--open',
    ]);
  });

  test('only the loading scenario holds API responses', () => {
    const held = buildScenarios({ routes: [], widths: DEFAULT_WIDTHS }).filter((scenario) => scenario.holdApi);

    expect(held.map((scenario) => scenario.name)).toEqual(['dashboard-loading--1280--light--open']);
  });

  test('unset and empty routes both give no extra routes', () => {
    expect(parseRoutes({ raw: undefined })).toEqual([]);
    expect(parseRoutes({ raw: '' })).toEqual([]);
  });

  test('unset and empty widths both give the defaults', () => {
    expect(parseWidths({ raw: undefined })).toEqual(DEFAULT_WIDTHS);
    expect(parseWidths({ raw: '' })).toEqual(DEFAULT_WIDTHS);
  });

  test('widths replace the defaults', () => {
    const names = buildScenarios({ routes: [], widths: parseWidths({ raw: '900' }) }).map((scenario) => scenario.name);

    expect(names).toContain('dashboard--900--light--open');
    expect(names).not.toContain('dashboard--1440--light--open');
  });

  test('an extra route adds three pairable scenarios named by its slug', () => {
    const names = buildScenarios({ routes: ['/accounts'], widths: DEFAULT_WIDTHS }).map((scenario) => scenario.name);

    expect(names.slice(-3)).toEqual([
      'accounts--1280--light--open',
      'accounts--1280--dark--open',
      'accounts--768--light--open',
    ]);
  });

  test('routes are trimmed and split on commas', () => {
    expect(parseRoutes({ raw: '/accounts, /budgets' })).toEqual(['/accounts', '/budgets']);
  });

  test('a route that is not a plain path is refused and named', () => {
    expect(() => parseRoutes({ raw: '../x' })).toThrow('"../x"');
    expect(() => parseRoutes({ raw: 'https://evil' })).toThrow('"https://evil"');
    expect(() => parseRoutes({ raw: '/a b' })).toThrow('"/a b"');
    expect(() => parseRoutes({ raw: '/ok,/Not-Ok' })).toThrow('"/Not-Ok"');
  });

  test('a width outside 320 to 3840 or not a whole number is refused and named', () => {
    expect(() => parseWidths({ raw: '100' })).toThrow('"100"');
    expect(() => parseWidths({ raw: '5000' })).toThrow('"5000"');
    expect(() => parseWidths({ raw: '12.5' })).toThrow('"12.5"');
    expect(() => parseWidths({ raw: '1280,abc' })).toThrow('"abc"');
  });

  test('routeSlug flattens nested paths', () => {
    expect(routeSlug({ route: '/settings/currencies' })).toBe('settings-currencies');
    expect(routeSlug({ route: '/' })).toBe('home');
  });
});
