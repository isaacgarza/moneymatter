import { computeAccountTotals } from '@/components/sidebar/accounts-view/helpers/compute-account-totals';
import { useAccountsStore } from '@/stores';
import { storeToRefs } from 'pinia';
import { computed } from 'vue';

import { useBaseBalanceTotals } from './use-base-balance-totals';
import { useNetWorthFilter } from './use-net-worth-filter';

/**
 * The account roll-up every surface reads: per-section totals and net worth, bound to the user's
 * accounts, base currency, credit-limit setting and shared net worth filter. Callers pass nothing,
 * so two surfaces cannot sum different account sets or apply different toggles.
 */
export const useAccountTotals = () => {
  const { accounts } = storeToRefs(useAccountsStore());
  const { baseCurrencyCode, includeCreditLimit } = useBaseBalanceTotals();
  const { filter } = useNetWorthFilter();

  const totals = computed(() =>
    computeAccountTotals({
      accounts: accounts.value ?? [],
      filter: filter.value,
      baseCurrencyCode: baseCurrencyCode.value,
      includeCreditLimit: includeCreditLimit.value,
    }),
  );

  return { totals, filter, baseCurrencyCode };
};
