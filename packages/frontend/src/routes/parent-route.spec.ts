import { describe, expect, it } from 'vitest';
import type { RouteMeta, RouteRecordNameGeneric } from 'vue-router';

import { resolveBreadcrumbs, resolveParentLocation } from './parent-route';

const PATHS: Record<string, string> = {
  investments: '/investments',
  portfolioDetail: '/portfolios/:portfolioId',
};

const recordPathByName = (name: RouteRecordNameGeneric) => (typeof name === 'string' ? PATHS[name] : undefined);

describe('resolveParentLocation', () => {
  it('is null for a route that declares no parent', () => {
    expect(resolveParentLocation({ route: { meta: {}, params: {} }, recordPathByName })).toBeNull();
  });

  it('names a parent that takes no params without carrying the current ones over', () => {
    const location = resolveParentLocation({
      route: { meta: { parent: 'investments' }, params: { portfolioId: '7' } },
      recordPathByName,
    });

    expect(location).toEqual({ name: 'investments', params: {} });
  });

  it('carries over the params the parent shares by name', () => {
    const location = resolveParentLocation({
      route: { meta: { parent: 'portfolioDetail' }, params: { portfolioId: '7', extra: 'x' } },
      recordPathByName,
    });

    expect(location).toEqual({ name: 'portfolioDetail', params: { portfolioId: '7' } });
  });

  it('is null when the parent needs a param the route does not have', () => {
    const location = resolveParentLocation({
      route: { meta: { parent: 'portfolioDetail' }, params: {} },
      recordPathByName,
    });

    expect(location).toBeNull();
  });

  it('is null when the named parent is not a registered route', () => {
    const location = resolveParentLocation({
      route: { meta: { parent: 'missing' }, params: {} },
      recordPathByName,
    });

    expect(location).toBeNull();
  });
});

describe('resolveBreadcrumbs', () => {
  const RECORDS: Record<string, { path: string; meta: RouteMeta }> = {
    investments: { path: '/investments', meta: { crumb: 'crumb.investments' } },
    portfolioDetail: {
      path: '/portfolios/:portfolioId',
      meta: { parent: 'investments', crumb: 'crumb.portfolio' },
    },
    unlabelled: { path: '/unlabelled', meta: { parent: 'investments' } },
    loopA: { path: '/a', meta: { parent: 'loopB', crumb: 'crumb.a' } },
    loopB: { path: '/b', meta: { parent: 'loopA', crumb: 'crumb.b' } },
  };

  const recordByName = (name: RouteRecordNameGeneric) => (typeof name === 'string' ? RECORDS[name] : undefined);

  it('lists the ancestors top-down and ends on the current page without a link', () => {
    const trail = resolveBreadcrumbs({
      route: {
        name: 'import',
        meta: { parent: 'portfolioDetail', crumb: 'crumb.import' },
        params: { portfolioId: '7' },
      },
      recordByName,
    });

    expect(trail).toEqual([
      { name: 'investments', labelKey: 'crumb.investments', location: { name: 'investments', params: {} } },
      {
        name: 'portfolioDetail',
        labelKey: 'crumb.portfolio',
        location: { name: 'portfolioDetail', params: { portfolioId: '7' } },
      },
      { name: 'import', labelKey: 'crumb.import', location: null },
    ]);
  });

  it('is empty for a route with no crumb and no parent', () => {
    expect(resolveBreadcrumbs({ route: { name: 'home', meta: {}, params: {} }, recordByName })).toEqual([]);
  });

  it('skips a route without a crumb but keeps the ancestors above it', () => {
    const trail = resolveBreadcrumbs({
      route: { name: 'page', meta: { parent: 'unlabelled', crumb: 'crumb.page' }, params: {} },
      recordByName,
    });

    expect(trail.map((crumb) => crumb.labelKey)).toEqual(['crumb.investments', 'crumb.page']);
  });

  it('leaves an ancestor unlinked when the route lacks the params it needs', () => {
    const trail = resolveBreadcrumbs({
      route: { name: 'import', meta: { parent: 'portfolioDetail', crumb: 'crumb.import' }, params: {} },
      recordByName,
    });

    expect(trail.find((crumb) => crumb.name === 'portfolioDetail')?.location).toBeNull();
  });

  it('stops at a parent cycle instead of looping', () => {
    const trail = resolveBreadcrumbs({
      route: { name: 'loopA', meta: { parent: 'loopB', crumb: 'crumb.a' }, params: {} },
      recordByName,
    });

    expect(trail.map((crumb) => crumb.labelKey)).toEqual(['crumb.b', 'crumb.a']);
  });
});
