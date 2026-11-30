import { describe, expect, it } from 'vitest';

import { router } from './index';

// Every page that has a parent gets the header breadcrumb for free, but only when the routes
// involved are labelled. This holds new routes to that.
describe('route breadcrumbs', () => {
  const records = router.getRoutes();
  const byName = new Map(records.filter((record) => record.name).map((record) => [record.name, record]));

  const withParent = records.filter((record) => record.meta.parent);

  it('has routes that declare a parent', () => {
    expect(withParent.length).toBeGreaterThan(0);
  });

  it.each(withParent.map((record) => [String(record.name), record] as const))(
    '%s has a label and its parent resolves to a labelled route',
    (_name, record) => {
      expect(record.meta.crumb).toBeTruthy();

      const parent = byName.get(record.meta.parent!);
      expect(parent).toBeDefined();
      expect(parent?.meta.crumb).toBeTruthy();
    },
  );
});
