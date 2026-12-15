<script setup lang="ts">
import { createAsset } from '@/api/assets';
import { VUE_QUERY_GLOBAL_PREFIXES } from '@/common/const';
import { getErrorMessage } from '@/common/utils/error-message';
import FieldLabel from '@/components/fields/components/field-label.vue';
import DateField from '@/components/fields/date-field.vue';
import InputField from '@/components/fields/input-field.vue';
import SelectField from '@/components/fields/select-field.vue';
import UiButton from '@/components/lib/ui/button/Button.vue';
import * as Select from '@/components/lib/ui/select';
import { NotificationType, useNotificationCenter } from '@/components/notification-center';
import { useCurrencyName } from '@/composable';
import { useFormValidation } from '@/composable/form-validator';
import { useCurrencyDecimalRule } from '@/composable/use-currency-decimal-rule';
import { getCurrencyDecimals } from '@/js/helpers/currency-decimals';
import { captureException } from '@/lib/sentry';
import { useCurrenciesStore } from '@/stores';
import { ASSET_CATEGORY_RULES, REAL_ESTATE_CATEGORIES, type RealEstateCategory } from '@bt/shared/types';
import { useMutation, useQueryClient } from '@tanstack/vue-query';
import { helpers, maxValue, required } from '@vuelidate/validators';
import { format } from 'date-fns';
import { storeToRefs } from 'pinia';
import { computed, reactive } from 'vue';
import { useI18n } from 'vue-i18n';

const positiveNumber = helpers.withMessage('Must be greater than 0', (v: unknown) => v != null && Number(v) > 0);

const emit = defineEmits<{ created: [] }>();

const { t } = useI18n();
const queryClient = useQueryClient();
const currenciesStore = useCurrenciesStore();
const { addNotification } = useNotificationCenter();
const { formatCurrencyLabel } = useCurrencyName();
const { baseCurrency, isoCurrenciesVerbose } = storeToRefs(currenciesStore);

const defaultCurrency = computed(
  () =>
    isoCurrenciesVerbose.value.linked.find((i) => i.code === baseCurrency.value?.currencyCode)?.code ??
    isoCurrenciesVerbose.value.linked[0]?.code ??
    '',
);

interface FormState {
  category: RealEstateCategory;
  name: string;
  currencyCode: string;
  purchasePrice: number;
  purchaseDate: Date;
  address: string;
}

const form = reactive<FormState>({
  category: REAL_ESTATE_CATEGORIES[0],
  name: '',
  currencyCode: String(defaultCurrency.value),
  purchasePrice: 0,
  purchaseDate: new Date(),
  address: '',
});

// What the chosen category carries comes from the account category registry, not from this form.
const categoryFields = computed(() => ASSET_CATEGORY_RULES[form.category].fields as Record<string, string>);

const categoryOptions = computed(() =>
  REAL_ESTATE_CATEGORIES.map((value) => ({ label: t(`common.accountCategories.${value}`), value })),
);
const selectedCategory = computed(() => categoryOptions.value.find((option) => option.value === form.category) ?? null);

const currencyDecimal = useCurrencyDecimalRule({ decimals: () => getCurrencyDecimals({ code: form.currencyCode }) });

const validationRules = {
  name: { required },
  purchasePrice: {
    positive: positiveNumber,
    maxValue: maxValue(Number.MAX_SAFE_INTEGER),
    currencyDecimal: helpers.withMessage(() => currencyDecimal.message.value, currencyDecimal.rule.value),
  },
};

const { isFormValid, getFieldErrorMessage, touchField } = useFormValidation({ form }, { form: validationRules });

const createPropertyMutation = useMutation({ mutationFn: createAsset });

const submit = async () => {
  if (createPropertyMutation.isPending.value) return;

  if (!isFormValid()) return;

  try {
    await createPropertyMutation.mutateAsync({
      category: form.category,
      name: form.name,
      currencyCode: form.currencyCode,
      purchasePrice: form.purchasePrice,
      purchaseDate: format(form.purchaseDate, 'yyyy-MM-dd'),
      ...(categoryFields.value.address ? { address: form.address.trim() || null } : {}),
    });

    addNotification({
      text: t('forms.createProperty.notifications.success'),
      type: NotificationType.success,
    });

    // Asset cache keys are prefixed with `transactionChange`, so a single predicate invalidation
    // covers the details too; the accounts list is refetched by the same prefix.
    queryClient.invalidateQueries({
      predicate: (query) => (query.queryKey as string[]).includes(VUE_QUERY_GLOBAL_PREFIXES.transactionChange),
    });

    emit('created');
  } catch (error) {
    addNotification({
      text: getErrorMessage(error, t('forms.createProperty.notifications.error')),
      type: NotificationType.error,
    });
    captureException({ error, context: { source: 'createPropertyForm' } });
  }
};
</script>

<template>
  <form class="grid gap-6" @submit.prevent="submit">
    <SelectField
      :model-value="selectedCategory"
      :values="categoryOptions"
      label-key="label"
      value-key="value"
      :label="$t('forms.createProperty.categoryLabel')"
      @update:model-value="(v) => v && (form.category = v.value)"
    />

    <input-field
      v-model="form.name"
      :label="$t('forms.createProperty.nameLabel')"
      :placeholder="$t('forms.createProperty.namePlaceholder')"
      :error-message="getFieldErrorMessage('form.name')"
      @blur="touchField('form.name')"
    />

    <input-field
      v-if="categoryFields.address"
      v-model="form.address"
      :label="$t('forms.createProperty.addressLabel')"
      :placeholder="$t('forms.createProperty.addressPlaceholder')"
    />

    <div>
      <FieldLabel :label="$t('forms.createProperty.currencyLabel')">
        <Select.Select v-model="form.currencyCode">
          <Select.SelectTrigger>
            <Select.SelectValue />
          </Select.SelectTrigger>
          <Select.SelectContent>
            <template v-for="item of isoCurrenciesVerbose.linked" :key="item.code">
              <Select.SelectItem :value="String(item.code)">
                {{ formatCurrencyLabel({ code: item.code, fallbackName: item.currency }) }}
              </Select.SelectItem>
            </template>
          </Select.SelectContent>
        </Select.Select>
      </FieldLabel>
    </div>

    <input-field
      v-model="form.purchasePrice"
      type="number"
      :decimals="getCurrencyDecimals({ code: form.currencyCode })"
      :label="$t('forms.createProperty.purchasePriceLabel')"
      :error-message="getFieldErrorMessage('form.purchasePrice')"
      @blur="touchField('form.purchasePrice')"
    />

    <DateField mode="date" v-model="form.purchaseDate" :label="$t('forms.createProperty.purchaseDateLabel')" />

    <div class="flex">
      <ui-button type="submit" class="ml-auto min-w-30" :disabled="createPropertyMutation.isPending.value">
        {{
          createPropertyMutation.isPending.value
            ? $t('forms.createProperty.submitButtonLoading')
            : $t('forms.createProperty.submitButton')
        }}
      </ui-button>
    </div>
  </form>
</template>
