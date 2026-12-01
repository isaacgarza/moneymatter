import { computeAccountTotals } from '@/components/sidebar/accounts-view/helpers/compute-account-totals';
import { useAccountsStore } from '@/stores';
import { storeToRefs } from 'pinia';
import { computed } from 'vue';

import { useBaseBalanceTotals } from './use-base-balance-totals';
import { useNetWorthFilter } from './use-net-worth-filter';

/**
 * The per-section account roll-up every surface reads, bound to the user's accounts, base currency
 * and credit-limit setting. Callers pass nothing, so two surfaces cannot sum different account sets.
 * The net worth filter is returned for callers that decide which sections to show; the net worth
 * itself comes from `useCurrentNetWorth`.
 */
export const useAccountTotals = () => {
  const { accounts } = storeToRefs(useAccountsStore());
  const { baseCurrencyCode, includeCreditLimit } = useBaseBalanceTotals();
  const { filter } = useNetWorthFilter();

  const totals = computed(() =>
    computeAccountTotals({
      accounts: accounts.value ?? [],
      baseCurrencyCode: baseCurrencyCode.value,
      includeCreditLimit: includeCreditLimit.value,
    }),
  );

  return { totals, filter, baseCurrencyCode };
};
