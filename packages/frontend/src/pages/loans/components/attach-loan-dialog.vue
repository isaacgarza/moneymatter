<script setup lang="ts">
import { type AttachLoanPayload, type CreateLoanPayload, type UpdateLoanPayload } from '@/api/loans';
import ResponsiveDialog from '@/components/common/responsive-dialog.vue';
import UiButton from '@/components/lib/ui/button/Button.vue';
import { NotificationType, useNotificationCenter } from '@/components/notification-center';
import { useAttachLoan } from '@/composable/data-queries/loans';
import { isApiErrorWithCode } from '@/js/errors';
import { captureException } from '@/lib/sentry';
import { ROUTES_NAMES } from '@/routes';
import { API_ERROR_CODES, type AccountModel } from '@bt/shared/types';
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';

import LoanForm from './loan-form.vue';

const FORM_ID = 'attach-loan-form';

defineProps<{ account: AccountModel }>();

const router = useRouter();
const { t } = useI18n();
const { addNotification } = useNotificationCenter();
const attachLoanMutation = useAttachLoan();

const isOpen = ref(false);

const handleSubmit = async (payload: CreateLoanPayload | UpdateLoanPayload | AttachLoanPayload) => {
  try {
    const loan = await attachLoanMutation.mutateAsync(payload as AttachLoanPayload);
    // Navigating out closes the dialog.
    await router.push({ name: ROUTES_NAMES.loanDetail, params: { id: loan.id } });
    addNotification({ text: t('forms.loan.notifications.success'), type: NotificationType.success });
  } catch (error) {
    // The backend's own refusal (already a loan, category not allowed) is localised and says why.
    if (isApiErrorWithCode(error, API_ERROR_CODES.validationError) && error.data?.message) {
      addNotification({ text: error.data.message, type: NotificationType.error });
      return;
    }
    addNotification({ text: t('forms.loan.notifications.error'), type: NotificationType.error });
    captureException({ error, context: { source: 'attachLoanDialog' } });
  }
};
</script>

<template>
  <ResponsiveDialog v-model:open="isOpen" dialog-content-class="sm:max-w-2xl">
    <template #trigger>
      <slot />
    </template>

    <template #title>{{ $t('loans.dialog.attachTitle') }}</template>
    <template #description>{{ $t('loans.dialog.attachDescription', { name: account.name }) }}</template>

    <LoanForm
      mode="attach"
      :account="account"
      :form-id="FORM_ID"
      :submitting="attachLoanMutation.isPending.value"
      @submit="handleSubmit"
    />

    <template #footer>
      <div class="flex justify-end gap-2">
        <UiButton type="button" variant="ghost" :disabled="attachLoanMutation.isPending.value" @click="isOpen = false">
          {{ $t('forms.loan.cancelButton') }}
        </UiButton>
        <UiButton type="submit" :form="FORM_ID" class="min-w-30" :disabled="attachLoanMutation.isPending.value">
          {{
            attachLoanMutation.isPending.value ? $t('forms.loan.submitButtonLoading') : $t('forms.loan.submitButton')
          }}
        </UiButton>
      </div>
    </template>
  </ResponsiveDialog>
</template>
