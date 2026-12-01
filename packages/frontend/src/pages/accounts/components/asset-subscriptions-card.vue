<template>
  <Card>
    <CardHeader class="pb-3">
      <div class="text-base font-semibold">{{ $t('pages.propertyDetails.costsAndRent.title') }}</div>
    </CardHeader>
    <CardContent class="space-y-3">
      <p v-if="!attached.length" class="text-muted-foreground text-sm">
        {{ $t('pages.propertyDetails.costsAndRent.empty') }}
      </p>

      <ul v-else class="grid gap-1">
        <li v-for="item in attached" :key="item.id" class="flex items-center justify-between gap-2 text-sm">
          <router-link
            :to="{ name: ROUTES_NAMES.plannedSubscriptionDetails, params: { id: item.id } }"
            class="min-w-0 truncate font-medium hover:underline"
          >
            {{ item.name }}
          </router-link>
          <span class="flex items-center gap-1">
            <span
              class="tabular-nums"
              :class="item.transactionType === TRANSACTION_TYPES.income ? 'text-app-income-color' : ''"
            >
              <template v-if="item.expectedAmount !== null && item.expectedCurrencyCode">
                {{ item.transactionType === TRANSACTION_TYPES.income ? '+' : ''
                }}{{
                  formatAmountByCurrencyCode({ amount: item.expectedAmount, currencyCode: item.expectedCurrencyCode })
                }}
              </template>
              <span class="text-muted-foreground">
                {{
                  formatFrequency({
                    frequency: item.frequency,
                    intervalUnit: item.intervalUnit,
                    intervalCount: item.intervalCount,
                    t,
                  })
                }}
              </span>
            </span>
            <UiButton
              v-if="isOwner"
              variant="ghost"
              size="icon-sm"
              :aria-label="$t('common.accountLinks.removeLink')"
              :disabled="updateMutation.isPending.value"
              @click="setAsset({ id: item.id, assetAccountId: null })"
            >
              <XIcon class="size-4" />
            </UiButton>
          </span>
        </li>
      </ul>

      <Select.Select
        v-if="isOwner && candidates.length"
        :model-value="''"
        @update:model-value="setAsset({ id: $event as string, assetAccountId: assetAccountId as RecordId })"
      >
        <Select.SelectTrigger>
          <Select.SelectValue :placeholder="$t('pages.propertyDetails.costsAndRent.linkPlaceholder')" />
        </Select.SelectTrigger>
        <Select.SelectContent>
          <Select.SelectItem v-for="item in candidates" :key="item.id" :value="item.id">
            {{ item.name }}
          </Select.SelectItem>
        </Select.SelectContent>
      </Select.Select>
    </CardContent>
  </Card>
</template>

<script setup lang="ts">
import { updateSubscription } from '@/api/subscriptions';
import UiButton from '@/components/lib/ui/button/Button.vue';
import { Card, CardContent, CardHeader } from '@/components/lib/ui/card';
import * as Select from '@/components/lib/ui/select';
import { NotificationType, useNotificationCenter } from '@/components/notification-center';
import { useFormatCurrency } from '@/composable';
import { useInvalidateSubscriptionQueries, useSubscriptionsList } from '@/composable/data-queries/subscriptions';
import { captureException } from '@/lib/sentry';
import { formatFrequency } from '@/pages/planned/subscriptions/utils';
import { ROUTES_NAMES } from '@/routes/constants';
import { type RecordId, TRANSACTION_TYPES } from '@bt/shared/types';
import { XIcon } from '@lucide/vue';
import { useMutation } from '@tanstack/vue-query';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

const props = defineProps<{ assetAccountId: string; isOwner: boolean }>();

const { t } = useI18n();
const { addNotification } = useNotificationCenter();
const { formatAmountByCurrencyCode } = useFormatCurrency();
const invalidateSubscriptions = useInvalidateSubscriptionQueries();

const { list } = useSubscriptionsList();

const attached = computed(() => list.value.filter((item) => item.assetAccountId === props.assetAccountId));
// Only a subscription with no asset yet is offered; moving one between assets is done by removing it first.
const candidates = computed(() => list.value.filter((item) => item.assetAccountId === null));

const updateMutation = useMutation({ mutationFn: updateSubscription });

const setAsset = async ({ id, assetAccountId }: { id: string; assetAccountId: RecordId | null }) => {
  if (!id) return;
  try {
    await updateMutation.mutateAsync({ id, payload: { assetAccountId } });
    invalidateSubscriptions();
  } catch (error) {
    addNotification({
      text: t(assetAccountId ? 'common.accountLinks.linkFailed' : 'common.accountLinks.unlinkFailed'),
      type: NotificationType.error,
    });
    captureException({ error, context: { source: 'assetSubscriptionLink', subscriptionId: id } });
  }
};
</script>
