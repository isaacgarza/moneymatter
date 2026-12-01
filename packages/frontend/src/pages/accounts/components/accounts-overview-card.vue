<template>
  <Card>
    <div
      class="flex flex-col gap-4 px-4 py-4 @[40rem]/accounts-page:flex-row @[40rem]/accounts-page:items-center @[40rem]/accounts-page:justify-between @[40rem]/accounts-page:gap-6 @[40rem]/accounts-page:px-6 @[40rem]/accounts-page:py-5"
    >
      <div>
        <div class="text-muted-foreground text-[10px] font-semibold tracking-[0.16em] uppercase">
          {{ $t('accounts.overview.totalBalance') }}
        </div>
        <div
          v-if="netWorth"
          class="mt-1 text-2xl font-semibold tracking-tight tabular-nums @[40rem]/accounts-page:text-4xl"
        >
          {{ totalDisplay }}
        </div>
        <div v-else class="bg-muted mt-1 h-8 w-48 animate-pulse rounded @[40rem]/accounts-page:h-10" />

        <i18n-t
          v-if="hasPendingPlans"
          keypath="accounts.overview.projected"
          :plural="planned.count"
          tag="div"
          class="text-muted-foreground mt-1 text-xs"
        >
          <template #amount>
            <span class="text-foreground font-semibold tabular-nums">{{ projectedDisplay }}</span>
          </template>
          <template #count>{{ planned.count }}</template>
          <template #date>{{ latestPlannedDisplay }}</template>
        </i18n-t>
      </div>

      <div class="flex gap-4 @[40rem]/accounts-page:gap-8">
        <div class="min-w-0 flex-1 @[40rem]/accounts-page:flex-none">
          <div class="text-muted-foreground text-[10px] font-semibold tracking-[0.16em] uppercase">
            {{ $t('accounts.overview.assets') }}
          </div>
          <div
            v-if="netWorth"
            class="mt-1 truncate text-base font-semibold tabular-nums @[40rem]/accounts-page:text-lg"
          >
            {{ formatBaseCurrency(netWorth.assetsTotal) }}
          </div>
          <div v-else class="bg-muted mt-1 h-6 w-24 animate-pulse rounded" />
        </div>

        <div class="min-w-0 flex-1 @[40rem]/accounts-page:flex-none">
          <div class="text-muted-foreground text-[10px] font-semibold tracking-[0.16em] uppercase">
            {{ $t('accounts.overview.liabilities') }}
          </div>
          <div
            v-if="netWorth"
            class="text-destructive-text mt-1 truncate text-base font-semibold tabular-nums @[40rem]/accounts-page:text-lg"
          >
            {{ formatBaseCurrency(netWorth.liabilitiesTotal) }}
          </div>
          <div v-else class="bg-muted mt-1 h-6 w-24 animate-pulse rounded" />
        </div>
      </div>
    </div>
  </Card>
</template>

<script setup lang="ts">
import { Card } from '@/components/lib/ui/card';
import { useFormatCurrency } from '@/composable';
import { type PlannedAggregate, usePlannedDateLabel } from '@/composable/use-projected-balance';
import type { FilteredNetWorth } from '@/components/widgets/net-worth-composition';
import { computed } from 'vue';

const props = defineProps<{
  /** The server's current net worth with the user's include toggles applied; null while it loads. */
  netWorth: FilteredNetWorth | null;
  /** True when the figure rolls up an account converted from another currency. */
  isApprox: boolean;
  planned: PlannedAggregate;
  /** Net worth plus pending planned changes; null while net worth loads. */
  projectedTotal: number | null;
}>();

const { formatBaseCurrency } = useFormatCurrency();
const { formatPlannedDate } = usePlannedDateLabel();

const approxPrefix = computed(() => (props.isApprox ? '≈ ' : ''));

const totalDisplay = computed(() => `${approxPrefix.value}${formatBaseCurrency(props.netWorth?.netWorth ?? 0)}`);

const hasPendingPlans = computed(() => props.planned.count > 0 && props.projectedTotal !== null);
const projectedDisplay = computed(() => `${approxPrefix.value}${formatBaseCurrency(props.projectedTotal ?? 0)}`);
const latestPlannedDisplay = computed(() => formatPlannedDate({ time: props.planned.latestTime }));
</script>
