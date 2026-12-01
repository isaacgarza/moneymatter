import { getNetWorthHistory } from '@/api/stats';
import { VUE_QUERY_CACHE_KEYS } from '@/common/const';
import { filterNetWorthPoint } from '@/components/widgets/net-worth-composition';
import { useRootStore } from '@/stores';
import { useQuery } from '@tanstack/vue-query';
import { format, startOfDay } from 'date-fns';
import { storeToRefs } from 'pinia';
import { computed } from 'vue';

import { useBaseBalanceTotals } from './use-base-balance-totals';
import { useNetWorthFilter } from './use-net-worth-filter';

/**
 * Today's net worth, owned by the server: it values every account, portfolio, vehicle and venture
 * and splits each account by sign into assets and liabilities. The include toggles reshape the
 * loaded point on the client (`filterNetWorthPoint`), so they never belong in the query key.
 * The Accounts overview and the Assets/Liabilities widget both read this, so neither re-derives
 * the figure from the accounts store.
 */
export const useCurrentNetWorth = () => {
  const { isAppInitialized } = storeToRefs(useRootStore());
  const { filter } = useNetWorthFilter();
  // The server nets each account's credit limit off its balance when this setting is on, so the
  // setting shapes the figure and belongs in the key.
  const { includeCreditLimit } = useBaseBalanceTotals();

  const today = startOfDay(new Date());
  const day = format(today, 'yyyy-MM-dd');

  // A one-day range yields exactly one bucket, clamped to `to`, so the point is the end-of-today snapshot.
  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: computed(() => [...VUE_QUERY_CACHE_KEYS.currentNetWorth, day, includeCreditLimit.value]),
    queryFn: () => getNetWorthHistory({ from: today, to: today, granularity: 'weekly' }),
    staleTime: Infinity,
    placeholderData: (previous) => previous,
    enabled: isAppInitialized,
  });

  const netWorth = computed(() => {
    const point = data.value?.points.at(-1);
    return point ? filterNetWorthPoint({ point, settings: filter.value }) : null;
  });

  return { netWorth, degraded: computed(() => data.value?.degraded), isLoading, isFetching, isError, error, refetch };
};
