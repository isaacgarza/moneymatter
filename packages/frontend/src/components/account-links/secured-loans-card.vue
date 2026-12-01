<template>
  <Card>
    <CardHeader class="pb-3">
      <div class="text-base font-semibold">{{ $t('common.accountLinks.securedLoans') }}</div>
    </CardHeader>
    <CardContent class="space-y-3">
      <p v-if="!securedLoans.length" class="text-muted-foreground text-sm">
        {{ $t('common.accountLinks.securedLoansEmpty') }}
      </p>

      <template v-else>
        <ul class="grid gap-1">
          <li v-for="item in securedLoans" :key="item.loan.id" class="flex items-center justify-between gap-2 text-sm">
            <router-link
              :to="{ name: ROUTES_NAMES.loanDetail, params: { id: item.loan.id } }"
              class="min-w-0 truncate font-medium hover:underline"
            >
              {{ item.loan.name }}
            </router-link>
            <span class="flex items-center gap-1">
              <span class="tabular-nums">
                {{
                  formatAmountByCurrencyCode({ amount: item.loan.currentBalance, currencyCode: item.loan.currencyCode })
                }}
              </span>
              <UiButton
                v-if="isOwner"
                variant="ghost"
                size="icon-sm"
                :aria-label="$t('common.accountLinks.removeLink')"
                :disabled="deleteMutation.isPending.value"
                @click="unlink(item.link.id)"
              >
                <XIcon class="size-4" />
              </UiButton>
            </span>
          </li>
        </ul>

        <div class="flex items-center justify-between border-t pt-3">
          <span class="flex items-center gap-1.5 text-sm font-medium">
            {{ $t('common.accountLinks.equity') }}
            <HintIcon :content="$t('common.accountLinks.equityHint')" />
          </span>
          <span class="text-base font-semibold tabular-nums">
            {{ formatAmountByCurrencyCode({ amount: equity, currencyCode: baseCurrencyCode }) }}
          </span>
        </div>
      </template>

      <Select.Select v-if="isOwner && candidates.length" :model-value="''" @update:model-value="link($event as string)">
        <Select.SelectTrigger>
          <Select.SelectValue :placeholder="$t('common.accountLinks.linkLoan')" />
        </Select.SelectTrigger>
        <Select.SelectContent>
          <Select.SelectItem v-for="loan in candidates" :key="loan.id" :value="loan.id">
            {{ loan.name }}
          </Select.SelectItem>
        </Select.SelectContent>
      </Select.Select>
    </CardContent>
  </Card>
</template>

<script setup lang="ts">
import HintIcon from '@/components/common/hint-icon.vue';
import UiButton from '@/components/lib/ui/button/Button.vue';
import { Card, CardContent, CardHeader } from '@/components/lib/ui/card';
import * as Select from '@/components/lib/ui/select';
import { NotificationType, useNotificationCenter } from '@/components/notification-center';
import { useFormatCurrency } from '@/composable';
import { useAccountLinks, useCreateAccountLink, useDeleteAccountLink } from '@/composable/data-queries/account-links';
import { useAccountAccess } from '@/composable/use-account-access';
import { captureException } from '@/lib/sentry';
import { getAssetEquity, getSecuredLoans } from '@/pages/accounts/utils/account-equity';
import { ROUTES_NAMES } from '@/routes/constants';
import { useAccountsStore, useCurrenciesStore } from '@/stores';
import { ACCOUNT_LINK_RELATIONS, type RecordId, isAccountLinkAllowed } from '@bt/shared/types';
import { XIcon } from '@lucide/vue';
import { storeToRefs } from 'pinia';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

const props = defineProps<{ assetAccountId: string }>();

const { t } = useI18n();
const { addNotification } = useNotificationCenter();
const { formatAmountByCurrencyCode } = useFormatCurrency();
const { accountsRecord, activeAccounts } = storeToRefs(useAccountsStore());
const { baseCurrency } = storeToRefs(useCurrenciesStore());
const baseCurrencyCode = computed(() => baseCurrency.value?.currency?.code ?? '');

const assetAccount = computed(() => accountsRecord.value[props.assetAccountId]);
const access = useAccountAccess(assetAccount);
const isOwner = computed(() => !!assetAccount.value && access.isOwner.value);

const { data: links } = useAccountLinks();
const createMutation = useCreateAccountLink();
const deleteMutation = useDeleteAccountLink();

const securedLoans = computed(() =>
  getSecuredLoans({
    assetAccountId: props.assetAccountId,
    links: links.value ?? [],
    accountsRecord: accountsRecord.value,
  }),
);

const equity = computed(
  () =>
    getAssetEquity({
      assetAccountId: props.assetAccountId,
      links: links.value ?? [],
      accountsRecord: accountsRecord.value,
    }) ?? 0,
);

// The registry decides which accounts may be secured by this asset; already-linked loans are not offered again.
const candidates = computed(() => {
  const assetCategory = assetAccount.value?.accountCategory;
  if (!assetCategory) return [];

  const linkedIds = new Set(securedLoans.value.map(({ loan }) => loan.id));
  return activeAccounts.value.filter(
    (account) =>
      !linkedIds.has(account.id) &&
      account.share?.isOwner !== false &&
      isAccountLinkAllowed({
        relation: ACCOUNT_LINK_RELATIONS.securedBy,
        fromCategory: account.accountCategory,
        toCategory: assetCategory,
      }),
  );
});

const link = async (loanId: string) => {
  if (!loanId) return;
  try {
    await createMutation.mutateAsync({
      fromAccountId: loanId as RecordId,
      toAccountId: props.assetAccountId as RecordId,
      relation: ACCOUNT_LINK_RELATIONS.securedBy,
    });
  } catch (error) {
    addNotification({ text: t('common.accountLinks.linkFailed'), type: NotificationType.error });
    captureException({ error, context: { source: 'accountLinkCreate', assetAccountId: props.assetAccountId } });
  }
};

const unlink = async (id: string) => {
  try {
    await deleteMutation.mutateAsync({ id });
  } catch (error) {
    addNotification({ text: t('common.accountLinks.unlinkFailed'), type: NotificationType.error });
    captureException({ error, context: { source: 'accountLinkDelete', linkId: id } });
  }
};
</script>
