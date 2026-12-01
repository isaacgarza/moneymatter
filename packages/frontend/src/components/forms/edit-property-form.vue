<script setup lang="ts">
import { type AssetModel, updateAsset } from '@/api/assets';
import { VUE_QUERY_GLOBAL_PREFIXES } from '@/common/const';
import InputField from '@/components/fields/input-field.vue';
import UiButton from '@/components/lib/ui/button/Button.vue';
import { NotificationType, useNotificationCenter } from '@/components/notification-center';
import { useFormValidation } from '@/composable/form-validator';
import { getCurrencyDecimals } from '@/js/helpers/currency-decimals';
import { captureException } from '@/lib/sentry';
import { ASSET_CATEGORY_RULES } from '@bt/shared/types';
import { useMutation, useQueryClient } from '@tanstack/vue-query';
import { required } from '@vuelidate/validators';
import { computed, reactive } from 'vue';
import { useI18n } from 'vue-i18n';

const props = defineProps<{ asset: AssetModel }>();
const emit = defineEmits<{ updated: [] }>();

const { t } = useI18n();
const queryClient = useQueryClient();
const { addNotification } = useNotificationCenter();

const form = reactive({
  name: props.asset.account?.name ?? '',
  address: props.asset.address ?? '',
  costBasis: props.asset.costBasis,
});

const currencyCode = computed(() => props.asset.account?.currencyCode ?? '');

// What the category carries comes from the account category registry, not from this form.
const categoryFields = computed(() => ASSET_CATEGORY_RULES[props.asset.category].fields as Record<string, string>);

const { isFormValid, getFieldErrorMessage, touchField } = useFormValidation({ form }, { form: { name: { required } } });

const updateMutation = useMutation({ mutationFn: updateAsset });

const submit = async () => {
  if (updateMutation.isPending.value) return;

  if (!isFormValid()) return;

  try {
    await updateMutation.mutateAsync({
      accountId: props.asset.accountId,
      payload: {
        name: form.name,
        ...(categoryFields.value.address ? { address: form.address.trim() || null } : {}),
        costBasis: form.costBasis,
      },
    });

    addNotification({
      text: t('forms.editProperty.notifications.success'),
      type: NotificationType.success,
    });

    // The details, the accounts list and the account store all sit under the `transactionChange` prefix.
    queryClient.invalidateQueries({
      predicate: (q) => (q.queryKey as string[]).includes(VUE_QUERY_GLOBAL_PREFIXES.transactionChange),
    });

    emit('updated');
  } catch (error) {
    addNotification({
      text: t('forms.editProperty.notifications.error'),
      type: NotificationType.error,
    });
    captureException({ error, context: { source: 'editPropertyForm', accountId: props.asset.accountId } });
  }
};
</script>

<template>
  <form class="grid gap-6" @submit.prevent="submit">
    <input-field
      v-model="form.name"
      :label="$t('forms.createProperty.nameLabel')"
      :error-message="getFieldErrorMessage('form.name')"
      @blur="touchField('form.name')"
    />

    <input-field
      v-if="categoryFields.address"
      v-model="form.address"
      :label="$t('forms.createProperty.addressLabel')"
      :placeholder="$t('forms.createProperty.addressPlaceholder')"
    />

    <input-field
      v-model="form.costBasis"
      type="number"
      :decimals="getCurrencyDecimals({ code: currencyCode })"
      :label="$t('forms.editProperty.costBasisLabel')"
      :placeholder="$t('forms.editProperty.costBasisPlaceholder')"
    />

    <div class="flex">
      <ui-button type="submit" class="ml-auto min-w-30" :disabled="updateMutation.isPending.value">
        {{
          updateMutation.isPending.value
            ? $t('forms.editProperty.submitButtonLoading')
            : $t('forms.editProperty.submitButton')
        }}
      </ui-button>
    </div>
  </form>
</template>
