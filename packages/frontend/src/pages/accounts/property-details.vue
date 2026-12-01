<template>
  <PageWrapper>
    <div v-if="isLoading" class="@container/property grid gap-6">
      <div class="bg-card h-28 animate-pulse rounded-2xl"></div>
      <div class="grid gap-4 @lg/property:grid-cols-3">
        <div class="bg-card h-24 animate-pulse rounded-2xl"></div>
        <div class="bg-card h-24 animate-pulse rounded-2xl"></div>
        <div class="bg-card h-24 animate-pulse rounded-2xl"></div>
      </div>
    </div>

    <div v-else-if="!asset || !asset.account" class="flex flex-col items-center justify-center gap-3 py-20 text-center">
      <HouseIcon class="text-muted-foreground/40 size-12" />
      <h3 class="text-foreground text-lg font-medium">{{ $t('pages.propertyDetails.notFound') }}</h3>
      <RouterLink :to="{ name: ROUTES_NAMES.accounts }">
        <UiButton variant="outline" size="sm">{{ $t('pages.propertyDetails.backToAccounts') }}</UiButton>
      </RouterLink>
    </div>

    <div v-else class="@container/property grid gap-6">
      <section class="bg-card relative overflow-hidden rounded-2xl border shadow-xs">
        <div
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 opacity-[0.06]"
          :style="{
            background:
              'radial-gradient(circle at 100% 0%, var(--primary), transparent 55%), radial-gradient(circle at 0% 100%, var(--hero-accent), transparent 50%)',
            '--hero-accent': changeDirection === 'down' ? 'var(--app-expense-color)' : 'var(--app-income-color)',
          }"
        ></div>

        <div
          v-if="isOwner"
          class="absolute top-5 right-5 z-10 flex flex-wrap justify-end gap-2 @md/property:top-6 @md/property:right-6"
        >
          <UiButton v-if="!asset.soldDate" variant="outline" @click="isValueOpen = true">
            {{ $t('pages.propertyDetails.updateValueButton') }}
          </UiButton>
          <UiButton v-if="!asset.soldDate" variant="outline" @click="isSellOpen = true">
            {{ $t('pages.propertyDetails.sellButton') }}
          </UiButton>
          <UiButton v-else variant="outline" :disabled="undoSaleMutation.isPending.value" @click="undoSale">
            {{ $t('pages.propertyDetails.undoSaleButton') }}
          </UiButton>
          <UiButton variant="outline" @click="isEditOpen = true">
            {{ $t('pages.propertyDetails.editButton') }}
          </UiButton>
          <DesktopOnlyTooltip :content="$t('pages.propertyDetails.deleteTitle')">
            <UiButton variant="soft-destructive" size="icon" @click="isDeleteOpen = true">
              <Trash2Icon class="size-4" />
            </UiButton>
          </DesktopOnlyTooltip>
        </div>

        <div class="relative grid gap-6 p-5 pt-20 @md/property:p-8 @md/property:pt-8 @md/property:pr-104">
          <div class="grid gap-4">
            <div class="flex items-center gap-3">
              <AccountLogoPicker v-if="isOwner" :account-id="asset.accountId" class="size-9" />
              <AccountLogo v-else-if="linkedAccount" :account="linkedAccount" class="size-9" />
              <div class="grid gap-0.5">
                <div class="text-muted-foreground text-xs tracking-wider uppercase">
                  {{ $t(`common.accountCategories.${asset.category}`) }}
                </div>
                <h1 class="text-2xl leading-tight font-semibold tracking-tight @md/property:text-3xl">
                  {{ asset.account.name }}
                </h1>
                <div v-if="asset.address" class="text-muted-foreground text-sm">{{ asset.address }}</div>
              </div>
            </div>

            <div class="grid gap-1">
              <span class="text-muted-foreground text-xs tracking-wider uppercase">
                {{ $t('pages.propertyDetails.currentValue') }}
              </span>
              <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span class="text-3xl font-semibold tracking-tight tabular-nums @md/property:text-5xl">
                  {{ formatAmountByCurrencyCode({ amount: asset.account.currentBalance, currencyCode }) }}
                </span>
                <span
                  v-if="changeAmount !== 0"
                  class="inline-flex items-center gap-1 text-sm font-medium tabular-nums"
                  :class="changeDirection === 'down' ? 'text-app-expense-color' : 'text-app-income-color'"
                >
                  <component :is="changeDirection === 'down' ? ArrowDownRightIcon : ArrowUpRightIcon" class="size-4" />
                  {{ formatAmountByCurrencyCode({ amount: Math.abs(changeAmount), currencyCode }) }}
                  <span class="text-muted-foreground font-normal">
                    ({{ changeDirection === 'down' ? '-' : '+' }}{{ Math.abs(changePercent).toFixed(1) }}%)
                  </span>
                </span>
              </div>
              <span v-if="showRefValue" class="text-muted-foreground text-sm tabular-nums">
                ≈
                {{
                  formatAmountByCurrencyCode({
                    amount: asset.account.refCurrentBalance,
                    currencyCode: baseCurrencyCode,
                  })
                }}
              </span>
              <span v-if="asset.soldDate" class="text-muted-foreground text-xs">
                {{ $t('pages.propertyDetails.soldOn', { date: formatDisplayDate(asset.soldDate) }) }}
              </span>
              <span v-else class="text-muted-foreground text-xs">
                {{ $t('pages.propertyDetails.sincePurchased', { date: formatDisplayDate(asset.purchaseDate) }) }}
              </span>
            </div>
          </div>
        </div>
      </section>

      <section class="grid gap-4 @lg/property:grid-cols-3">
        <div class="bg-card rounded-2xl border p-5 shadow-xs">
          <div class="text-muted-foreground text-xs tracking-wider uppercase">
            {{ $t('pages.propertyDetails.purchasePrice') }}
          </div>
          <div class="mt-2 text-2xl font-semibold tabular-nums">
            {{ formatAmountByCurrencyCode({ amount: asset.purchasePrice, currencyCode }) }}
          </div>
          <div class="text-muted-foreground mt-1 text-xs">{{ formatDisplayDate(asset.purchaseDate) }}</div>
        </div>

        <div class="bg-card rounded-2xl border p-5 shadow-xs">
          <div class="text-muted-foreground text-xs tracking-wider uppercase">
            {{ $t('pages.propertyDetails.valueChange') }}
          </div>
          <div class="mt-2 flex items-baseline gap-2 text-2xl font-semibold tabular-nums">
            <span
              :class="
                changeAmount === 0
                  ? ''
                  : changeDirection === 'down'
                    ? 'text-app-expense-color'
                    : 'text-app-income-color'
              "
            >
              {{ changeAmount > 0 ? '+' : changeAmount < 0 ? '-' : ''
              }}{{ formatAmountByCurrencyCode({ amount: Math.abs(changeAmount), currencyCode }) }}
            </span>
            <span class="text-muted-foreground text-sm font-normal">{{ Math.abs(changePercent).toFixed(1) }}%</span>
          </div>
          <div class="text-muted-foreground mt-1 text-xs">{{ $t('pages.propertyDetails.valueChangeExplain') }}</div>
        </div>

        <div class="bg-card rounded-2xl border p-5 shadow-xs">
          <div class="text-muted-foreground text-xs tracking-wider uppercase">
            {{ $t('pages.propertyDetails.latestValuation') }}
          </div>
          <template v-if="asset.valueAnchor !== null && asset.valueAnchorDate !== null">
            <div class="mt-2 text-2xl font-semibold tabular-nums">
              {{ formatAmountByCurrencyCode({ amount: asset.valueAnchor, currencyCode }) }}
            </div>
            <div class="text-muted-foreground mt-1 text-xs">{{ formatDisplayDate(asset.valueAnchorDate) }}</div>
          </template>
          <div v-else class="text-muted-foreground mt-2 text-sm">
            {{ $t('pages.propertyDetails.noValuationYet') }}
          </div>
          <div v-if="isValueStale" class="text-warning-text mt-2 flex items-center gap-1 text-xs">
            <TriangleAlertIcon class="size-3.5 shrink-0" />
            {{ $t('pages.propertyDetails.valueStale') }}
          </div>
        </div>
      </section>

      <section>
        <DetailsCard :title="$t('pages.propertyDetails.sections.property')" :icon="HouseIcon">
          <DetailRow :label="$t('pages.propertyDetails.type')">
            {{ $t(`common.accountCategories.${asset.category}`) }}
          </DetailRow>
          <DetailRow v-if="asset.address" :label="$t('pages.propertyDetails.address')">{{ asset.address }}</DetailRow>
          <DetailRow :label="$t('pages.propertyDetails.purchased')">
            {{ formatDisplayDate(asset.purchaseDate) }}
          </DetailRow>
          <template v-if="asset.costBasis !== null">
            <DetailRow :label="$t('pages.propertyDetails.costBasis')">
              {{ formatAmountByCurrencyCode({ amount: asset.costBasis, currencyCode }) }}
            </DetailRow>
            <DetailRow :label="$t('pages.propertyDetails.gainOnCost')">
              {{ gainOnCost >= 0 ? '+' : '-'
              }}{{ formatAmountByCurrencyCode({ amount: Math.abs(gainOnCost), currencyCode }) }}
            </DetailRow>
          </template>
          <template v-if="asset.soldDate && asset.salePrice !== null">
            <DetailRow :label="$t('pages.propertyDetails.salePrice')">
              {{ formatAmountByCurrencyCode({ amount: asset.salePrice, currencyCode }) }}
            </DetailRow>
            <DetailRow v-if="asset.sellingCosts" :label="$t('pages.propertyDetails.sellingCosts')">
              {{ formatAmountByCurrencyCode({ amount: asset.sellingCosts, currencyCode }) }}
            </DetailRow>
            <DetailRow v-if="asset.realizedGain !== null" :label="$t('pages.propertyDetails.realizedGain')">
              {{ asset.realizedGain >= 0 ? '+' : '-'
              }}{{ formatAmountByCurrencyCode({ amount: Math.abs(asset.realizedGain), currencyCode }) }}
            </DetailRow>
          </template>
        </DetailsCard>
      </section>

      <SecuredLoansCard :asset-account-id="asset.accountId" />

      <AssetSubscriptionsCard :asset-account-id="asset.accountId" :currency-code="currencyCode" :is-owner="isOwner" />

      <OverrideHistoryCard
        :account-id="asset.accountId"
        :currency-code="currencyCode"
        :readonly="!isOwner"
        copy-prefix="pages.propertyDetails.valuationHistory"
      />

      <SellPropertyDialog v-if="isOwner && isSellOpen" :asset="asset" @close="isSellOpen = false" />

      <BalanceAdjustmentDialog v-if="isOwner && isValueOpen" :account="asset.account" @close="onValueClosed" />

      <EditPropertyDialog v-if="isOwner" v-model:open="isEditOpen" :asset="asset" />

      <ResponsiveAlertDialog
        v-if="isOwner"
        v-model:open="isDeleteOpen"
        :confirm-label="$t('pages.propertyDetails.deleteConfirm')"
        confirm-variant="destructive"
        @confirm="handleDelete"
      >
        <template #title>{{ $t('pages.propertyDetails.deleteTitle') }}</template>
        <template #description>{{ $t('pages.propertyDetails.deleteDescription') }}</template>
      </ResponsiveAlertDialog>
    </div>
  </PageWrapper>
</template>

<script setup lang="ts">
import { getAssetByAccountId, unsellAsset } from '@/api/assets';
import { VUE_QUERY_CACHE_KEYS, VUE_QUERY_GLOBAL_PREFIXES } from '@/common/const';
import SecuredLoansCard from '@/components/account-links/secured-loans-card.vue';
import AccountLogo from '@/components/common/account-logo.vue';
import PageWrapper from '@/components/common/page-wrapper.vue';
import ResponsiveAlertDialog from '@/components/common/responsive-alert-dialog.vue';
import EditPropertyDialog from '@/components/dialogs/edit-property-dialog.vue';
import SellPropertyDialog from '@/components/dialogs/sell-property-dialog.vue';
import UiButton from '@/components/lib/ui/button/Button.vue';
import { DesktopOnlyTooltip } from '@/components/lib/ui/tooltip';
import { NotificationType, useNotificationCenter } from '@/components/notification-center';
import { useFormatCurrency } from '@/composable';
import { useAccountAccess } from '@/composable/use-account-access';
import { useBreadcrumbTitle } from '@/composable/use-breadcrumbs';
import { captureException } from '@/lib/sentry';
import AccountLogoPicker from '@/pages/account/components/account-logo-picker.vue';
import BalanceAdjustmentDialog from '@/pages/account/components/balance-adjustment-dialog.vue';
import AssetSubscriptionsCard from '@/pages/accounts/components/asset-subscriptions-card.vue';
import DetailRow from '@/pages/accounts/components/vehicle-details/detail-row.vue';
import DetailsCard from '@/pages/accounts/components/vehicle-details/details-card.vue';
import OverrideHistoryCard from '@/pages/accounts/components/vehicle-details/override-history-card.vue';
import { isValuationStale } from '@/pages/accounts/utils/valuation-staleness';
import { ROUTES_NAMES } from '@/routes/constants';
import { useAccountsStore, useCurrenciesStore } from '@/stores';
import { ArrowDownRightIcon, ArrowUpRightIcon, HouseIcon, Trash2Icon, TriangleAlertIcon } from '@lucide/vue';
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { format, parseISO } from 'date-fns';
import { storeToRefs } from 'pinia';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const queryClient = useQueryClient();
const { addNotification } = useNotificationCenter();
const { formatAmountByCurrencyCode } = useFormatCurrency();

const accountId = computed(() => route.params.accountId as string);

const { data: asset, isLoading } = useQuery({
  // The ref, not its value, so the query refetches when the route param changes.
  queryKey: [...VUE_QUERY_CACHE_KEYS.assetDetail, accountId],
  queryFn: () => getAssetByAccountId({ accountId: accountId.value }),
});

useBreadcrumbTitle(() => asset.value?.account?.name ?? null);

const { accountsRecord } = storeToRefs(useAccountsStore());
const linkedAccount = computed(() => (asset.value ? accountsRecord.value[asset.value.accountId] : undefined));
const access = useAccountAccess(linkedAccount);
// useAccountAccess treats a missing account as owned; hide owner actions until the account loads.
const isOwner = computed(() => !!linkedAccount.value && access.isOwner.value);

// The page body renders only once the asset has its account, so the empty string never reaches a formatter.
const currencyCode = computed(() => asset.value?.account?.currencyCode ?? '');

const { baseCurrency } = storeToRefs(useCurrenciesStore());
const baseCurrencyCode = computed(() => baseCurrency.value?.currency?.code ?? '');

// Show the base-currency value only when the account's own balance pair gives a usable rate.
const showRefValue = computed(() => {
  const account = asset.value?.account;
  return (
    baseCurrencyCode.value !== '' &&
    baseCurrencyCode.value !== currencyCode.value &&
    !!account &&
    account.currentBalance !== 0
  );
});

// What the property is worth now against what was paid. Nothing is projected: real estate is worth
// what its latest valuation says, so a change shows only once a valuation has been entered.
const changeAmount = computed(() => (asset.value?.account?.currentBalance ?? 0) - (asset.value?.purchasePrice ?? 0));
const changePercent = computed(() =>
  asset.value && asset.value.purchasePrice !== 0 ? (changeAmount.value / asset.value.purchasePrice) * 100 : 0,
);
// Against the cost basis the owner set, which differs from the purchase price for an inherited or improved asset.
const gainOnCost = computed(
  () => (asset.value?.account?.currentBalance ?? 0) - (asset.value?.costBasis ?? asset.value?.purchasePrice ?? 0),
);
const changeDirection = computed<'up' | 'down'>(() => (changeAmount.value >= 0 ? 'up' : 'down'));

// The value is as old as its latest valuation, or the purchase when none was ever entered.
const isValueStale = computed(() =>
  asset.value && !asset.value.soldDate
    ? isValuationStale({ lastValuedOn: asset.value.valueAnchorDate ?? asset.value.purchaseDate })
    : false,
);

const formatDisplayDate = (iso: string) => format(parseISO(iso), 'MMM d, yyyy');

const isValueOpen = ref(false);
const isSellOpen = ref(false);
const isEditOpen = ref(false);
const isDeleteOpen = ref(false);

const invalidateAssetData = () =>
  queryClient.invalidateQueries({
    predicate: (q) => (q.queryKey as string[]).includes(VUE_QUERY_GLOBAL_PREFIXES.transactionChange),
  });

const undoSaleMutation = useMutation({ mutationFn: unsellAsset });

const undoSale = async () => {
  if (!asset.value) return;
  try {
    await undoSaleMutation.mutateAsync({ accountId: asset.value.accountId });
    addNotification({ text: t('pages.propertyDetails.undoSaleSuccess'), type: NotificationType.success });
    invalidateAssetData();
  } catch (error) {
    addNotification({ text: t('pages.propertyDetails.undoSaleError'), type: NotificationType.error });
    captureException({ error, context: { source: 'propertyUndoSale', accountId: asset.value.accountId } });
  }
};

const onValueClosed = () => {
  isValueOpen.value = false;
  invalidateAssetData();
};

const accountsStore = useAccountsStore();

const handleDelete = async () => {
  if (!asset.value) return;
  try {
    await accountsStore.deleteAccount({ id: asset.value.accountId });
    addNotification({ text: t('pages.propertyDetails.deleteSuccess'), type: NotificationType.success });
    invalidateAssetData();
    router.push({ name: ROUTES_NAMES.accounts });
  } catch (error) {
    addNotification({ text: t('pages.propertyDetails.deleteError'), type: NotificationType.error });
    captureException({ error, context: { source: 'propertyDetailsDelete', accountId: asset.value.accountId } });
  }
};
</script>
