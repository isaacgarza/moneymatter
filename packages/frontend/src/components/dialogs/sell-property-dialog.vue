<script setup lang="ts">
import { type AssetModel, sellAsset } from '@/api/assets';
import { VUE_QUERY_GLOBAL_PREFIXES } from '@/common/const';
import { getErrorMessage } from '@/common/utils/error-message';
import ResponsiveDialog from '@/components/common/responsive-dialog.vue';
import DateField from '@/components/fields/date-field.vue';
import InputField from '@/components/fields/input-field.vue';
import UiButton from '@/components/lib/ui/button/Button.vue';
import { NotificationType, useNotificationCenter } from '@/components/notification-center';
import { useFormValidation } from '@/composable/form-validator';
import { getCurrencyDecimals } from '@/js/helpers/currency-decimals';
import { captureException } from '@/lib/sentry';
import { useMutation, useQueryClient } from '@tanstack/vue-query';
import { required } from '@vuelidate/validators';
import { format } from 'date-fns';
import { computed, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

const props = defineProps<{ asset: AssetModel }>();
const emit = defineEmits<{ close: [] }>();

const { t } = useI18n();
const queryClient = useQueryClient();
const { addNotification } = useNotificationCenter();

const isOpen = ref(true);
watch(isOpen, (value) => {
  if (!value) emit('close');
});

const currencyCode = computed(() => props.asset.account?.currencyCode ?? '');
const decimals = computed(() => getCurrencyDecimals({ code: currencyCode.value }));

const form = reactive({
  soldDate: new Date(),
  salePrice: null as number | null,
  sellingCosts: null as number | null,
});

const { isFormValid, getFieldErrorMessage, touchField } = useFormValidation(
  { form },
  { form: { salePrice: { required } } },
);

const sellMutation = useMutation({ mutationFn: sellAsset });

const submit = async () => {
  if (sellMutation.isPending.value || !isFormValid() || form.salePrice === null) return;

  try {
    await sellMutation.mutateAsync({
      accountId: props.asset.accountId,
      payload: {
        soldDate: format(form.soldDate, 'yyyy-MM-dd'),
        salePrice: form.salePrice,
        sellingCosts: form.sellingCosts ?? undefined,
      },
    });

    addNotification({ text: t('forms.sellProperty.notifications.success'), type: NotificationType.success });

    // The details, the accounts list and the account store all sit under the `transactionChange` prefix.
    queryClient.invalidateQueries({
      predicate: (q) => (q.queryKey as string[]).includes(VUE_QUERY_GLOBAL_PREFIXES.transactionChange),
    });

    isOpen.value = false;
  } catch (error) {
    addNotification({
      text: getErrorMessage(error, t('forms.sellProperty.notifications.error')),
      type: NotificationType.error,
    });
    captureException({ error, context: { source: 'sellPropertyDialog', accountId: props.asset.accountId } });
  }
};
</script>

<template>
  <ResponsiveDialog v-model:open="isOpen">
    <template #title>{{ $t('common.dialogs.sellProperty') }}</template>

    <form class="grid gap-6" @submit.prevent="submit">
      <p class="text-muted-foreground text-sm">{{ $t('forms.sellProperty.hint') }}</p>

      <DateField mode="date" v-model="form.soldDate" :label="$t('forms.sellProperty.soldDateLabel')" />

      <InputField
        v-model="form.salePrice"
        type="number"
        :decimals="decimals"
        :label="$t('forms.sellProperty.salePriceLabel')"
        :error-message="getFieldErrorMessage('form.salePrice')"
        @blur="touchField('form.salePrice')"
      />

      <InputField
        v-model="form.sellingCosts"
        type="number"
        :decimals="decimals"
        :label="$t('forms.sellProperty.sellingCostsLabel')"
        :placeholder="$t('forms.sellProperty.sellingCostsPlaceholder')"
      />

      <div class="flex">
        <UiButton type="submit" class="ml-auto min-w-30" :disabled="sellMutation.isPending.value">
          {{
            sellMutation.isPending.value
              ? $t('forms.sellProperty.submitButtonLoading')
              : $t('forms.sellProperty.submitButton')
          }}
        </UiButton>
      </div>
    </form>
  </ResponsiveDialog>
</template>
