import { type Breadcrumb, resolveBreadcrumbs } from '@/routes/parent-route';
import { type MaybeRefOrGetter, computed, onBeforeUnmount, ref, toValue, watchEffect } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';

export interface BreadcrumbItem {
  key: string;
  label: string;
  /** Where the crumb links; `null` for the current page, and for an ancestor whose params are missing. */
  location: Breadcrumb['location'];
}

// One page owns the title at a time. The owner token keeps a page that is leaving from clearing the
// title the page replacing it has already set.
const pageTitle = ref<{ owner: symbol; title: string } | null>(null);

/**
 * Names the current page in the header breadcrumb, for pages whose name is data (an account's name)
 * rather than something the route can say. Pages that do not call it show the route's own label.
 */
export const useBreadcrumbTitle = (title: MaybeRefOrGetter<string | null | undefined>) => {
  const owner = Symbol('breadcrumb-title');

  watchEffect(() => {
    const value = toValue(title);
    if (value) pageTitle.value = { owner, title: value };
    else if (pageTitle.value?.owner === owner) pageTitle.value = null;
  });

  onBeforeUnmount(() => {
    if (pageTitle.value?.owner === owner) pageTitle.value = null;
  });
};

/** The header breadcrumb for the current route, built from the routes' `meta.parent` and `meta.crumb`. */
export const useBreadcrumbs = () => {
  const route = useRoute();
  const router = useRouter();
  const { t } = useI18n();

  const trail = computed(() =>
    resolveBreadcrumbs({
      route,
      recordByName: (name) => router.getRoutes().find((record) => record.name === name),
    }),
  );

  const items = computed<BreadcrumbItem[]>(() => {
    const crumbs = trail.value.map<BreadcrumbItem>((crumb) => ({
      key: String(crumb.name),
      label: t(crumb.labelKey),
      location: crumb.location,
    }));

    const title = pageTitle.value?.title;
    if (!title) return crumbs;

    const last = crumbs.at(-1);
    if (last && last.key === String(route.name)) return [...crumbs.slice(0, -1), { ...last, label: title }];
    return [...crumbs, { key: 'page-title', label: title, location: null }];
  });

  return { items };
};
