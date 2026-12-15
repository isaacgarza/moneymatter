import { describe, expect, it, vi } from 'vitest';
import { ref, toValue } from 'vue';

const queryOptions: { queryKey: unknown[] }[] = [];

vi.mock('@tanstack/vue-query', () => ({
  keepPreviousData: {},
  useQuery: (options: { queryKey: unknown[] }) => {
    queryOptions.push(options);
    return {
      data: ref(undefined),
      isFetching: ref(false),
      isError: ref(false),
      isPlaceholderData: ref(false),
      refetch: vi.fn(),
    };
  },
}));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/api', () => ({ getSpendingsByCategories: vi.fn() }));
vi.mock('@/stores', () => ({ useCategoriesStore: () => ({ categories: [], categoriesMap: {} }) }));
vi.mock('@/composable/use-animated-number', () => ({ useAnimatedNumber: () => ({ displayValue: ref(0) }) }));

import { useExpensesStructureData } from './use-expenses-structure-data';

describe('useExpensesStructureData query key', () => {
  it('keys the first query by the selected period, not by the time the widget was created', () => {
    const from = new Date(2026, 10, 1);
    const to = new Date(2026, 10, 30);

    useExpensesStructureData({
      selectedPeriod: () => ({ from, to }),
      excludedCategoryIds: ref<string[]>([]),
      includePlanned: ref(true),
      metric: ref('expenses' as never),
      drilledCategoryId: ref<string | null>(null),
    });

    const periodKey = queryOptions.map((options) => toValue(options.queryKey[2] as never));
    expect(periodKey).toEqual([`${from.getTime()}-${to.getTime()}`, `${from.getTime()}-${to.getTime()}`]);
  });
});
