import type { RouteLocationNormalizedLoaded, RouteLocationRaw, RouteMeta, RouteRecordNameGeneric } from 'vue-router';

const PATH_PARAM_PATTERN = /:([A-Za-z0-9_]+)/g;

/** Names the path parameters a route path declares, e.g. `/portfolios/:portfolioId` gives `portfolioId`. */
const pathParamNames = ({ path }: { path: string }): string[] =>
  Array.from(path.matchAll(PATH_PARAM_PATTERN), (match) => match[1]!);

/** The params a route at `path` needs, taken from `params` by name; `null` when one is missing. */
const sharedParams = ({
  path,
  params,
}: {
  path: string;
  params: RouteLocationNormalizedLoaded['params'];
}): Record<string, string | string[]> | null => {
  const shared: Record<string, string | string[]> = {};
  for (const name of pathParamNames({ path })) {
    const value = params[name];
    if (value === undefined) return null;
    shared[name] = value;
  }
  return shared;
};

type RouteRecordLookup = (name: RouteRecordNameGeneric) => { path: string; meta: RouteMeta } | undefined;

/**
 * Where "up" is for the current route: the route named by `meta.parent`, carrying over the params
 * the two routes share by name. A parent that needs a param the current route lacks resolves to `null`.
 */
export const resolveParentLocation = ({
  route,
  recordPathByName,
}: {
  route: Pick<RouteLocationNormalizedLoaded, 'meta' | 'params'>;
  recordPathByName: (name: RouteRecordNameGeneric) => string | undefined;
}): RouteLocationRaw | null => {
  const parentName = route.meta.parent;
  if (!parentName) return null;

  const parentPath = recordPathByName(parentName);
  if (parentPath === undefined) return null;

  const params = sharedParams({ path: parentPath, params: route.params });
  return params ? { name: parentName, params } : null;
};

export interface Breadcrumb {
  name: RouteRecordNameGeneric;
  /** i18n key of the crumb's label, from the route's `meta.crumb`. */
  labelKey: string;
  /** Where the crumb links; `null` for the current page, and for an ancestor whose params are missing. */
  location: RouteLocationRaw | null;
}

/**
 * The trail from the topmost ancestor down to the current page, walked up the `meta.parent` chain.
 * A route without `meta.crumb` adds no crumb of its own but its ancestors still show.
 */
export const resolveBreadcrumbs = ({
  route,
  recordByName,
}: {
  route: Pick<RouteLocationNormalizedLoaded, 'name' | 'meta' | 'params'>;
  recordByName: RouteRecordLookup;
}): Breadcrumb[] => {
  const trail: Breadcrumb[] = [];

  if (route.name && route.meta.crumb) {
    trail.push({ name: route.name, labelKey: route.meta.crumb, location: null });
  }

  // A cycle in `meta.parent` would loop forever, so each route is visited once.
  const visited = new Set<RouteRecordNameGeneric>([route.name]);
  let parentName = route.meta.parent;
  while (parentName && !visited.has(parentName)) {
    visited.add(parentName);
    const record = recordByName(parentName);
    if (!record) break;

    if (record.meta.crumb) {
      const params = sharedParams({ path: record.path, params: route.params });
      trail.unshift({
        name: parentName,
        labelKey: record.meta.crumb,
        location: params ? { name: parentName, params } : null,
      });
    }
    parentName = record.meta.parent;
  }

  return trail;
};
