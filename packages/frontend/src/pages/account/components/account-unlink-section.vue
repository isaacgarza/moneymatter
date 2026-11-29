<script setup lang="ts">
import AlertDialog from '@/components/common/alert-dialog.vue';
import ClickToCopy from '@/components/common/click-to-copy.vue';
import InputField from '@/components/fields/input-field.vue';
import { Button } from '@/components/lib/ui/button';
import { Label } from '@/components/lib/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/lib/ui/radio-group';
import { useNotificationCenter } from '@/components/notification-center';
import { extractApiErrorMessage } from '@/js/errors';
import { captureException } from '@/lib/sentry';
import { ROUTES_NAMES } from '@/routes';
import { useAccountsStore } from '@/stores';
import { ACCOUNT_CATEGORIES, ACCOUNT_STATUSES, AccountModel } from '@bt/shared/types';
import { Unlink } from '@lucide/vue';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';

const props = defineProps<{
  account: AccountModel;
}>();

const router = useRouter();

const { addSuccessNotification, addErrorNotification } = useNotificationCenter();
const accountsStore = useAccountsStore();
const { t } = useI18n();
const confirmAccountName = ref('');
const isAccountUnlinking = ref(false);

const isAccountLinkedToBank = computed(() => !!props.account.bankDataProviderConnectionId);

type LoanOutcome = 'keep' | 'archive' | 'delete';

// A synced loan's balance is the bank's. Once unlinked nothing refreshes it, so the user picks what
// happens to it instead of leaving a frozen figure inside net worth.
const LOAN_OUTCOMES: Array<{ value: LoanOutcome; labelKey: string; descriptionKey: string }> = [
  {
    value: 'keep',
    labelKey: 'pages.account.unlink.loanOutcome.keepLabel',
    descriptionKey: 'pages.account.unlink.loanOutcome.keepDescription',
  },
  {
    value: 'archive',
    labelKey: 'pages.account.unlink.loanOutcome.archiveLabel',
    descriptionKey: 'pages.account.unlink.loanOutcome.archiveDescription',
  },
  {
    value: 'delete',
    labelKey: 'pages.account.unlink.loanOutcome.deleteLabel',
    descriptionKey: 'pages.account.unlink.loanOutcome.deleteDescription',
  },
];

const isLoan = computed(() => props.account.accountCategory === ACCOUNT_CATEGORIES.loan);
const selectedLoanOutcome = ref<LoanOutcome>('keep');
const outcome = computed<LoanOutcome>(() => (isLoan.value ? selectedLoanOutcome.value : 'keep'));

const unlinkAccount = async () => {
  const accountName = props.account.name;

  if (confirmAccountName.value !== accountName) return;

  isAccountUnlinking.value = true;

  // Set once the unlink has gone through, so a failed archive afterwards reports that the account is already unlinked.
  let isUnlinked = false;

  try {
    if (outcome.value === 'delete') {
      await accountsStore.deleteAccount({ id: props.account.id, removePortfolioTransfers: true });
      addSuccessNotification(t('pages.account.deletion.success', { accountName }));
      await router.push({ name: ROUTES_NAMES.accounts });
      return;
    }

    await accountsStore.unlinkAccountFromBankConnection({ id: props.account.id });
    isUnlinked = true;

    if (outcome.value === 'archive') {
      await accountsStore.editAccount({
        id: props.account.id,
        status: ACCOUNT_STATUSES.archived,
        excludeFromStats: true,
      });
      addSuccessNotification(t('pages.account.unlink.successArchived', { accountName }));
    } else {
      addSuccessNotification(t('pages.account.unlink.success', { accountName }));
    }
    confirmAccountName.value = '';
  } catch (error) {
    const apiMessage = extractApiErrorMessage(error);
    if (!apiMessage) captureException({ error, context: { source: 'unlinkAccount', accountId: props.account.id } });
    const fallbackKey = isUnlinked
      ? 'pages.account.unlink.archiveError'
      : outcome.value === 'delete'
        ? 'pages.account.deletion.error'
        : 'pages.account.unlink.error';
    addErrorNotification(apiMessage || t(fallbackKey));
    isAccountUnlinking.value = false;
  }
};
</script>

<template>
  <div
    v-if="isAccountLinkedToBank"
    class="flex flex-col justify-between gap-2 @[400px]/danger-zone:flex-row @[400px]/danger-zone:items-center"
  >
    <div>
      <p class="mb-1 font-bold">{{ t('pages.account.unlink.title') }}</p>
      <p class="text-xs">{{ t('pages.account.unlink.collapsedDescription') }}</p>
      <p class="text-muted-foreground mt-0.5 text-xs">{{ t('pages.account.unlink.collapsedNote') }}</p>
    </div>

    <AlertDialog
      :title="t('pages.account.unlink.confirmTitle')"
      :accept-disabled="confirmAccountName !== account.name"
      accept-variant="destructive"
      @accept="unlinkAccount"
    >
      <template #trigger>
        <Button variant="destructive" :disabled="isAccountUnlinking">
          <Unlink class="size-4" />
          <template v-if="isAccountUnlinking"> {{ t('pages.account.unlink.unlinkingButton') }} </template>
          <template v-else> {{ t('pages.account.unlink.unlinkButton') }} </template>
        </Button>
      </template>
      <template #description>
        <p class="mb-2">
          {{ t('pages.account.unlink.dialogDescription') }}
        </p>
        <p class="mb-2">
          <strong>{{ t('pages.account.unlink.whatWillHappen') }}</strong>
        </p>
        <ul class="mb-3 ml-4 list-disc text-sm">
          <li>{{ t('pages.account.unlink.willBecomeSystemType') }}</li>
          <li>{{ t('pages.account.unlink.transactionsPreserved') }}</li>
          <li>{{ t('pages.account.unlink.syncWillStop') }}</li>
          <li>{{ t('pages.account.unlink.connectionHistorySaved') }}</li>
        </ul>
        <p class="text-sm text-green-600">
          <strong>{{ t('pages.account.unlink.note') }}</strong> {{ t('pages.account.unlink.reconnectionInfo') }}
        </p>
      </template>
      <template #content>
        <div class="mb-3">
          <p class="text-muted-foreground mb-1 text-xs">{{ t('pages.account.deletion.accountNameLabel') }}</p>
          <ClickToCopy :value="account.name" />
        </div>

        <div v-if="isLoan" class="mb-3 space-y-2">
          <p class="text-sm font-semibold">{{ t('pages.account.unlink.loanOutcome.title') }}</p>
          <RadioGroup v-model="selectedLoanOutcome" class="gap-3">
            <div v-for="option in LOAN_OUTCOMES" :key="option.value" class="flex items-start gap-2">
              <RadioGroupItem :id="`loan-outcome-${option.value}`" :value="option.value" class="mt-0.5" />
              <Label :for="`loan-outcome-${option.value}`" class="cursor-pointer">
                {{ t(option.labelKey) }}
                <span class="text-muted-foreground mt-0.5 block text-xs font-normal">
                  {{ t(option.descriptionKey) }}
                </span>
              </Label>
            </div>
          </RadioGroup>
        </div>

        <p class="mb-2 text-sm">{{ t('pages.account.unlink.confirmAccountName') }}</p>
        <InputField
          v-model="confirmAccountName"
          :placeholder="$t('pages.account.unlink.confirmPlaceholder')"
          class="border-destructive focus-visible:outline-destructive"
        />
      </template>
    </AlertDialog>
  </div>
</template>
