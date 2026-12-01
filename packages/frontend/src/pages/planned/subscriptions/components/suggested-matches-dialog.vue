<template>
  <ResponsiveDialog v-model:open="open" dialog-content-class="max-w-2xl max-h-[80vh]">
    <template #title>{{ $t('planned.subscriptions.suggestMatchesTitle') }}</template>
    <template #description>{{ $t('planned.subscriptions.suggestMatchesDescription') }}</template>

    <div v-if="isLoading" class="bg-muted h-24 animate-pulse rounded-lg" />

    <div v-else-if="suggestedMatches.length" class="max-h-[50vh] overflow-y-auto">
      <div class="divide-border divide-y">
        <TransactionRecord
          v-for="(tx, i) in suggestedMatches"
          :key="tx.id"
          :tx="tx"
          :as-button="false"
          show-checkbox
          :is-selected="selectedIds.has(tx.id)"
          :index="i"
          @selection-change="({ id }) => toggleSelection({ transactionId: id })"
          @record-click="() => toggleSelection({ transactionId: tx.id })"
        />
      </div>
    </div>

    <div v-else class="py-8 text-center">
      <p class="text-muted-foreground text-sm">{{ $t('planned.subscriptions.noSuggestedMatches') }}</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        class="mt-3"
        @click="
          open = false;
          emit('open-automation');
        "
      >
        <SettingsIcon class="size-4" />
        {{
          hasMatchingRules
            ? $t('planned.subscriptions.updateMatchingRules')
            : $t('planned.subscriptions.addMatchingRules')
        }}
      </Button>
    </div>

    <template #footer>
      <div class="flex justify-end gap-2">
        <Button variant="outline" @click="open = false">
          {{ $t('planned.subscriptions.cancel') }}
        </Button>
        <Button :disabled="selectedIds.size === 0" @click="handleLinkSelected">
          <LinkIcon class="size-4" />
          {{ $t('planned.subscriptions.linkSelected', { count: selectedIds.size }) }}
        </Button>
      </div>
    </template>
  </ResponsiveDialog>
</template>

<script setup lang="ts">
import { linkTransactionsToSubscription, loadSuggestedMatches } from '@/api/subscriptions';
import { VUE_QUERY_GLOBAL_PREFIXES } from '@/common/const';
import ResponsiveDialog from '@/components/common/responsive-dialog.vue';
import Button from '@/components/lib/ui/button/Button.vue';
import { useNotificationCenter } from '@/components/notification-center';
import TransactionRecord from '@/components/transactions-list/transaction-record.vue';
import { useInvalidateSubscriptionQueries } from '@/composable/data-queries/subscriptions';
import type { TransactionModel } from '@bt/shared/types';
import { LinkIcon, SettingsIcon } from '@lucide/vue';
import { useQueryClient } from '@tanstack/vue-query';
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

const props = defineProps<{ subscriptionId: string; hasMatchingRules: boolean }>();

const emit = defineEmits<{ 'open-automation': [] }>();

const open = defineModel<boolean>('open', { required: true });

const { t } = useI18n();
const queryClient = useQueryClient();
const invalidateSubscriptionQueries = useInvalidateSubscriptionQueries();
const { addSuccessNotification, addErrorNotification } = useNotificationCenter();

const suggestedMatches = ref<TransactionModel[]>([]);
const selectedIds = ref<Set<string>>(new Set());
const isLoading = ref(false);

// The candidates are read each time the dialog opens, so a link made elsewhere never shows as a stale suggestion.
// Immediate: a parent that mounts the dialog already open (the property page) gets its load too.
watch(
  open,
  async (isOpen) => {
    if (!isOpen) return;
    selectedIds.value = new Set();
    suggestedMatches.value = [];
    isLoading.value = true;
    try {
      suggestedMatches.value = await loadSuggestedMatches({ id: props.subscriptionId });
    } catch {
      open.value = false;
      addErrorNotification(t('planned.subscriptions.suggestError'));
    } finally {
      isLoading.value = false;
    }
  },
  { immediate: true },
);

const toggleSelection = ({ transactionId }: { transactionId: string }) => {
  const next = new Set(selectedIds.value);
  if (next.has(transactionId)) next.delete(transactionId);
  else next.add(transactionId);
  selectedIds.value = next;
};

const handleLinkSelected = async () => {
  if (selectedIds.value.size === 0) return;
  try {
    await linkTransactionsToSubscription({
      id: props.subscriptionId,
      transactionIds: Array.from(selectedIds.value),
    });
    // Linking changes what the transaction views and every subscription summary show.
    invalidateSubscriptionQueries();
    queryClient.invalidateQueries({ queryKey: [VUE_QUERY_GLOBAL_PREFIXES.transactionChange] });
    open.value = false;
    addSuccessNotification(t('planned.subscriptions.linkSuccess'));
  } catch {
    addErrorNotification(t('planned.subscriptions.linkError'));
  }
};
</script>
