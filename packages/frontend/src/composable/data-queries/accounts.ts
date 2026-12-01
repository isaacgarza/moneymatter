import { balanceAdjustment as apiBalanceAdjustment } from '@/api/accounts';
import { VUE_QUERY_GLOBAL_PREFIXES } from '@/common/const';
import type { ACCOUNT_VALUATION_SOURCES } from '@bt/shared/types';
import { useMutation, useQueryClient } from '@tanstack/vue-query';

export const useAdjustAccountBalance = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      targetBalance,
      note,
      time,
      source,
    }: {
      id: string;
      targetBalance: number;
      note?: string;
      time?: Date;
      source?: ACCOUNT_VALUATION_SOURCES;
    }) => apiBalanceAdjustment({ id, targetBalance, note, time, source }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        predicate: (query) => {
          const queryKey = query.queryKey as string[];
          return queryKey.includes(VUE_QUERY_GLOBAL_PREFIXES.transactionChange);
        },
      });
    },
  });
};
