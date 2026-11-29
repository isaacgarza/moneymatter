import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

/**
 * The tab named by a query value, or the fallback when it is missing, repeated, or not one of the
 * tabs on offer (for example a tab hidden for the current user).
 */
export const resolveRouteTab = <T extends string>({
  raw,
  allowed,
  fallback,
}: {
  raw: unknown;
  allowed: readonly T[];
  fallback: T;
}): T => allowed.find((tab) => tab === raw) ?? fallback;

/**
 * A tab kept in the URL query, so reload, a shared link and coming back from another page all land on
 * the same tab. Switching tabs replaces the history entry: tabs are one screen, not a trail of pages.
 */
export const useRouteTab = <T extends string>({
  allowed,
  fallback,
  key = 'tab',
}: {
  allowed: () => readonly T[];
  fallback: T;
  key?: string;
}) => {
  const route = useRoute();
  const router = useRouter();

  return computed<T>({
    get: () => resolveRouteTab({ raw: route.query[key], allowed: allowed(), fallback }),
    set: (tab) => {
      router.replace({ query: { ...route.query, [key]: tab === fallback ? undefined : tab } });
    },
  });
};
