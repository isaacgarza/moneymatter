<template>
  <PageWrapper>
    <div class="@container/assets-page">
      <div class="mb-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <h1 class="text-3xl font-semibold tracking-tight">{{ $t('sidebar.accountsView.assets') }}</h1>

        <div class="flex items-center gap-2">
          <AccountsSortMenu trigger-variant="icon" />
          <NewAccountMenu />
        </div>
      </div>

      <div v-if="isInitialLoading" class="border-border/60 divide-border/60 divide-y overflow-hidden rounded-xl border">
        <div v-for="i in 3" :key="i" class="flex items-center gap-3 px-4 py-3">
          <div class="bg-muted size-9 animate-pulse rounded-lg" />
          <div class="flex-1 space-y-2">
            <div class="bg-muted h-4 w-32 animate-pulse rounded" />
            <div class="bg-muted h-3 w-24 animate-pulse rounded" />
          </div>
          <div class="bg-muted h-5 w-20 animate-pulse rounded" />
        </div>
      </div>

      <AccountsSection v-else-if="assetCount" :title="$t('accounts.sections.assets')" :count="assetCount">
        <template v-if="baseCurrencyCode" #action>
          <GroupTotal
            :amount="totals.sections.assets.total"
            :currency-code="baseCurrencyCode"
            :is-approx="totals.sections.assets.isApprox"
            emphasis
          />
        </template>

        <div class="border-border/60 bg-card divide-border/60 divide-y overflow-hidden rounded-xl border">
          <AccountListRow
            v-for="vehicle in sortedVehicles"
            :key="vehicle.id"
            :account="vehicle.account!"
            :subtitle="`${vehicle.year} ${vehicle.make} ${vehicle.model}`"
            :category-override="ACCOUNT_CATEGORIES.vehicle"
          />
          <AccountListRow
            v-for="property in sortedProperty"
            :key="property.id"
            :account="property"
            :subtitle="propertySubtitle({ account: property })"
          />
        </div>
      </AccountsSection>

      <p v-else class="text-muted-foreground py-6 text-sm">{{ $t('accounts.assetsEmpty') }}</p>
    </div>
  </PageWrapper>
</template>

<script setup lang="ts">
import { getVehicles } from '@/api/vehicles';
import { VUE_QUERY_CACHE_KEYS } from '@/common/const';
import { ACCOUNT_CATEGORIES_TRANSLATION_KEYS } from '@/common/const/account-categories-verbose';
import PageWrapper from '@/components/common/page-wrapper.vue';
import GroupTotal from '@/components/sidebar/accounts-view/group-total.vue';
import { useFormatCurrency } from '@/composable';
import { useAccountLinks } from '@/composable/data-queries/account-links';
import { useAccountTotals } from '@/composable/use-account-totals';
import AccountListRow from '@/pages/accounts/components/account-list-row.vue';
import AccountsSection from '@/pages/accounts/components/accounts-section.vue';
import AccountsSortMenu from '@/pages/accounts/components/accounts-sort-menu.vue';
import NewAccountMenu from '@/pages/accounts/components/new-account-menu.vue';
import { useAccountsSort } from '@/pages/accounts/use-accounts-sort';
import { getAssetEquity } from '@/pages/accounts/utils/account-equity';
import { useAccountsStore } from '@/stores';
import { ACCOUNT_CATEGORIES, type AccountModel, isRealEstateCategory } from '@bt/shared/types';
import { useQuery } from '@tanstack/vue-query';
import { storeToRefs } from 'pinia';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
const { sortLeafAccounts, sortVehicles } = useAccountsSort();
const { formatBaseCurrency } = useFormatCurrency();

const { accounts, accountsRecord, activeAccounts, isAccountsFetched } = storeToRefs(useAccountsStore());
const { totals, baseCurrencyCode } = useAccountTotals();
const { data: accountLinks } = useAccountLinks();

const { data: vehicles, isLoading: isVehiclesLoading } = useQuery({
  queryKey: VUE_QUERY_CACHE_KEYS.vehiclesList,
  queryFn: getVehicles,
});

const isInitialLoading = computed(() => !isAccountsFetched.value || isVehiclesLoading.value);

// Assets other users shared in are listed under "Shared with me" on the Accounts page, not here.
const sharedAccountIds = computed(
  () => new Set((accounts.value ?? []).filter((account) => account.share?.isOwner === false).map((a) => a.id)),
);

// VehicleModel.account is nullable: render and count only vehicles that have one.
const vehiclesWithAccount = computed(() =>
  (vehicles.value ?? []).filter((v) => v.account != null && !sharedAccountIds.value.has(v.accountId)),
);

// Real estate is listed from the accounts themselves: unlike a vehicle it has no list endpoint of its own.
const propertyAccounts = computed(() =>
  (activeAccounts.value ?? []).filter(
    (account) => isRealEstateCategory(account.accountCategory) && account.share?.isOwner !== false,
  ),
);

const sortedVehicles = computed(() => sortVehicles(vehiclesWithAccount.value));
const sortedProperty = computed(() => sortLeafAccounts(propertyAccounts.value));
const assetCount = computed(() => vehiclesWithAccount.value.length + propertyAccounts.value.length);

// A property with a secured loan shows its equity under the name, in the base currency; one without keeps
// the row's default category and currency line.
const propertySubtitle = ({ account }: { account: AccountModel }) => {
  const equity = getAssetEquity({
    assetAccountId: account.id,
    links: accountLinks.value ?? [],
    accountsRecord: accountsRecord.value,
  });
  if (equity === null) return undefined;

  const category = t(ACCOUNT_CATEGORIES_TRANSLATION_KEYS[account.accountCategory]);
  return `${category} · ${t('common.accountLinks.equity')} ${formatBaseCurrency(equity)}`;
};
</script>
