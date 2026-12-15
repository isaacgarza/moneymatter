<script setup lang="ts">
import { type AttachLoanPayload, type CreateLoanPayload, type LoanApi, type UpdateLoanPayload } from '@/api/loans';
import HintIcon from '@/components/common/hint-icon.vue';
import DateField from '@/components/fields/date-field.vue';
import FormattedAmountField from '@/components/fields/formatted-amount-field.vue';
import InputField from '@/components/fields/input-field.vue';
import SelectField from '@/components/fields/select-field.vue';
import UiButton from '@/components/lib/ui/button/Button.vue';
import { DesktopOnlyTooltip } from '@/components/lib/ui/tooltip';
import { useCurrencyName, useFormatCurrency } from '@/composable';
import { useLoanSuggestions } from '@/composable/data-queries/loans';
import { useFormValidation } from '@/composable/form-validator';
import { useCurrencyDecimalRule } from '@/composable/use-currency-decimal-rule';
import { getCurrencyDecimals, roundToDecimals } from '@/js/helpers/currency-decimals';
import { useCurrenciesStore } from '@/stores';
import {
  type AccountModel,
  type CurrencyModel,
  LOAN_BALANCE_SOURCE,
  LOAN_PAYMENT_FREQUENCY,
  LOAN_TYPE,
  SUPPORTED_LOAN_TYPES,
  monthlyToPayment,
} from '@bt/shared/types';
import { InfoIcon } from '@lucide/vue';
import { between, helpers, integer, maxLength, required } from '@vuelidate/validators';
import { differenceInCalendarMonths, format, isValid, parseISO } from 'date-fns';
import { storeToRefs } from 'pinia';
import { computed, reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import TermMonthsField from './term-months-field.vue';

const MIN_INTEREST_RATE = 0;
// Backend caps at 99.9999; mirrored so server validation only fires for malicious requests.
const MAX_INTEREST_RATE = 99.9999;
const MIN_TERM_MONTHS = 1;
const MAX_TERM_MONTHS = 1200;

const props = withDefaults(
  defineProps<{
    /** `attach` adds loan details to the bank-synced `account`, which keeps its name, currency and balance. */
    mode?: 'create' | 'edit' | 'attach';
    initialLoan?: LoanApi | null;
    account?: AccountModel | null;
    submitting?: boolean;
    /** Required when the submit button lives outside the <form> (e.g. in a dialog footer slot). */
    formId?: string;
  }>(),
  { mode: 'create', initialLoan: null, account: null, submitting: false, formId: undefined },
);

const emit = defineEmits<{
  submit: [payload: CreateLoanPayload | UpdateLoanPayload | AttachLoanPayload];
}>();

const isEdit = computed(() => props.mode === 'edit');
const isAttach = computed(() => props.mode === 'attach');
// Only the loan engine owns a balance the form can correct: a bank reports a synced loan's, and the user keeps
// a manual one on the account, so the form has no balance to ask for or correct.
const hasExternalBalance = computed(
  () =>
    isAttach.value ||
    (!!props.initialLoan && props.initialLoan.loanDetails.balanceSource !== LOAN_BALANCE_SOURCE.engine),
);

const { t } = useI18n();
const currenciesStore = useCurrenciesStore();
const { formatCurrencyLabel } = useCurrencyName();
const { formatAmountByCurrencyCode } = useFormatCurrency();
const { baseCurrency, isoCurrenciesVerbose } = storeToRefs(currenciesStore);

const defaultCurrency = computed(
  () =>
    isoCurrenciesVerbose.value.linked.find((i) => i.code === baseCurrency.value?.currencyCode)?.code ??
    isoCurrenciesVerbose.value.linked[0]?.code ??
    '',
);

interface FormState {
  name: string;
  currencyCode: string;
  /** Create: initialBalance (outstanding at creation). Edit: currentBalance. Always a positive decimal – service flips the sign. */
  balance: number | null;
  /** 'yyyy-MM-dd' date the balance correction is "as of". Edit mode only; defaults to today. */
  balanceAsOf: string;
  loanType: LOAN_TYPE;
  originalPrincipal: number | null;
  interestRate: number | null;
  termMonths: number | null;
  startDate: Date;
  minPayment: number | null;
  plannedPayment: number | null;
  paymentFrequency: LOAN_PAYMENT_FREQUENCY;
  paymentDayOfMonth: number | null;
  lenderName: string;
  accountNumber: string;
}

const buildInitialState = (): FormState => {
  if (props.initialLoan) {
    const loan = props.initialLoan;
    return {
      name: loan.name,
      currencyCode: loan.currencyCode,
      balance: Math.abs(loan.currentBalance),
      balanceAsOf: format(new Date(), 'yyyy-MM-dd'),
      loanType: loan.loanDetails.loanType,
      originalPrincipal: loan.loanDetails.originalPrincipal,
      interestRate: loan.loanDetails.interestRate,
      termMonths: loan.loanDetails.termMonths,
      startDate: parseISO(loan.loanDetails.startDate),
      minPayment: loan.loanDetails.minPayment,
      plannedPayment: loan.loanDetails.plannedPayment,
      paymentFrequency: loan.loanDetails.paymentFrequency,
      paymentDayOfMonth: loan.loanDetails.paymentDayOfMonth,
      lenderName: loan.loanDetails.lenderName ?? '',
      accountNumber: loan.loanDetails.accountNumber ?? '',
    };
  }
  return {
    name: '',
    currencyCode: props.account?.currencyCode ?? String(defaultCurrency.value),
    balance: null,
    balanceAsOf: format(new Date(), 'yyyy-MM-dd'),
    loanType: LOAN_TYPE.personal,
    originalPrincipal: null,
    interestRate: null,
    termMonths: null,
    startDate: new Date(),
    minPayment: null,
    plannedPayment: null,
    paymentFrequency: LOAN_PAYMENT_FREQUENCY.monthly,
    paymentDayOfMonth: null,
    lenderName: '',
    accountNumber: '',
  };
};

const form = reactive<FormState>(buildInitialState());

const loanTypeOptions = computed(() =>
  SUPPORTED_LOAN_TYPES.map((value) => ({
    label: t(`loans.types.${value}`),
    value,
  })),
);

const frequencyOptions = computed(() =>
  Object.values(LOAN_PAYMENT_FREQUENCY).map((value) => ({ label: t(`forms.loan.frequency.${value}`), value })),
);
const selectedFrequency = computed(() => frequencyOptions.value.find((o) => o.value === form.paymentFrequency) ?? null);
// A day of the month only describes a monthly payment; the other cadences repeat by the calendar.
const showPaymentDay = computed(() => form.paymentFrequency === LOAN_PAYMENT_FREQUENCY.monthly);

const selectedLoanType = computed(() => loanTypeOptions.value.find((o) => o.value === form.loanType) ?? null);

const amountDecimals = computed(() => getCurrencyDecimals({ code: form.currencyCode }));
const currencyDecimal = useCurrencyDecimalRule({ decimals: amountDecimals });
const selectedCurrency = computed(
  () => isoCurrenciesVerbose.value.linked.find((item) => item.code === form.currencyCode) ?? null,
);

const currencyLabel = (item: CurrencyModel): string =>
  formatCurrencyLabel({ code: item.code, fallbackName: item.currency });

// Amortization over what's left: M = B·r·(1+r)^m / ((1+r)^m − 1), where B is the outstanding
// balance and m the months remaining in the term. Interest accrues on the current balance, so for
// an off-schedule loan (extra payments, missed payments, mid-life creation) this yields the payment
// that actually reaches zero by the end of the term — the abolished alternative, original principal
// over the full term, quotes the contractual payment but not "what do I need from here".
// Zero-interest degenerates to B/m. Returns null on missing/non-positive input so the caller can
// hide the hint. On an on-schedule loan both bases produce the same number.
const estimatedMinPayment = computed<number | null>(() => {
  // A synced account already holds what is outstanding, so attaching estimates from that balance.
  const accountBalance = isAttach.value && props.account ? Math.abs(props.account.currentBalance) : null;
  const balance = form.balance ?? accountBalance ?? form.originalPrincipal;
  const annualRate = form.interestRate;
  const months = form.termMonths;
  if (!balance || balance <= 0) return null;
  if (annualRate == null || annualRate < 0) return null;
  if (!months || months <= 0) return null;

  const elapsedMonths = Math.max(differenceInCalendarMonths(new Date(), form.startDate), 0);
  const remainingMonths = Math.max(months - elapsedMonths, 1);

  if (annualRate === 0) return balance / remainingMonths;

  const r = annualRate / 12 / 100;
  const compound = Math.pow(1 + r, remainingMonths);
  const payment = (balance * r * compound) / (compound - 1);
  if (!Number.isFinite(payment) || payment <= 0) return null;
  return payment;
});

const estimatedMinPaymentLabel = computed(() => {
  if (estimatedMinPayment.value === null) return null;
  return formatAmountByCurrencyCode({ amount: estimatedMinPayment.value, currencyCode: form.currencyCode || 'USD' });
});

const applyEstimatedMinPayment = () => {
  if (estimatedMinPayment.value === null) return;
  // Rounded to the currency's decimals – the field holds a quoted amount, not the raw long-division result.
  // The estimate is a monthly payment; the field holds one payment at the chosen frequency.
  form.minPayment = roundToDecimals({
    value: monthlyToPayment({ monthlyAmount: estimatedMinPayment.value, frequency: form.paymentFrequency }),
    decimals: amountDecimals.value,
  });
};

// Balance above principal is legitimate (negative amortization, capitalized interest) — soft heads-up,
// not a validation error. On edit the principal isn't editable, so compare against the stored value.
const referencePrincipal = computed<number | null>(() =>
  isEdit.value ? (props.initialLoan?.loanDetails.originalPrincipal ?? null) : form.originalPrincipal,
);
const balanceExceedsPrincipal = computed(
  () =>
    !hasExternalBalance.value &&
    referencePrincipal.value !== null &&
    form.balance !== null &&
    Number(form.balance) > Number(referencePrincipal.value),
);

// Show the "as of" picker only when the balance actually changed – the server skips the
// correction event entirely for unchanged values, so the field is irrelevant otherwise.
const isBalanceChanged = computed(
  () =>
    isEdit.value && props.initialLoan !== null && Math.abs(props.initialLoan.currentBalance) !== Number(form.balance),
);

// Bridges DateField's Date object and form.balanceAsOf's yyyy-MM-dd string without a separate Date field.
const balanceAsOfDate = computed({
  get: () => parseISO(form.balanceAsOf),
  set: (date: Date) => {
    form.balanceAsOf = format(date, 'yyyy-MM-dd');
  },
});

// Offered only when attaching to an account that already has payments; nothing is filled until the user accepts.
const { data: suggestions } = useLoanSuggestions({
  accountId: computed(() => (isAttach.value ? (props.account?.id ?? null) : null)),
});
const hasSuggestions = computed(
  () =>
    !!suggestions.value &&
    (suggestions.value.paymentFrequency !== null ||
      suggestions.value.plannedPayment !== null ||
      suggestions.value.lenderName !== null),
);
const suggestionSummary = computed(() => {
  const found = suggestions.value;
  if (!found) return '';
  return [
    found.paymentFrequency ? t(`forms.loan.frequency.${found.paymentFrequency}`) : null,
    found.plannedPayment !== null
      ? formatAmountByCurrencyCode({ amount: found.plannedPayment, currencyCode: form.currencyCode || 'USD' })
      : null,
    found.paymentDayOfMonth !== null ? t('forms.loan.suggestionDay', { day: found.paymentDayOfMonth }) : null,
    found.lenderName,
  ]
    .filter(Boolean)
    .join(' · ');
});
// Fills in what the history suggests as soon as it arrives, leaving any field the user has already
// filled in alone. The banner stays as the notice that these values were derived, not entered.
watch(
  suggestions,
  (found) => {
    if (!found) return;
    const defaults = buildInitialState();
    if (found.loanType && form.loanType === defaults.loanType) form.loanType = found.loanType;
    if (found.paymentFrequency && form.paymentFrequency === defaults.paymentFrequency) {
      form.paymentFrequency = found.paymentFrequency;
    }
    if (found.plannedPayment !== null && form.plannedPayment === null) form.plannedPayment = found.plannedPayment;
    if (found.paymentDayOfMonth !== null && form.paymentDayOfMonth === null) {
      form.paymentDayOfMonth = found.paymentDayOfMonth;
    }
    if (found.lenderName && !form.lenderName) form.lenderName = found.lenderName;
  },
  { immediate: true },
);

const positiveMoney = helpers.withMessage(
  () => t('forms.loan.errors.mustBePositive'),
  (v: unknown) => v !== null && v !== undefined && Number(v) > 0,
);

const nonNegativeMoney = helpers.withMessage(
  () => t('forms.loan.errors.mustBeNonNegative'),
  (v: unknown) => v === null || v === undefined || Number(v) >= 0,
);

// Validated against the browser's local date for instant, timezone-correct feedback; the backend
// re-checks with a one-day grace as a clock-skew backstop.
const notInFuture = helpers.withMessage(
  () => t('forms.loan.errors.asOfInFuture'),
  (v: unknown) => typeof v !== 'string' || v <= format(new Date(), 'yyyy-MM-dd'),
);

const startDateNotInFuture = helpers.withMessage(
  () => t('forms.loan.errors.startDateInFuture'),
  (v: unknown) => !(v instanceof Date) || !isValid(v) || format(v, 'yyyy-MM-dd') <= format(new Date(), 'yyyy-MM-dd'),
);

const currencyDecimalRule = helpers.withMessage(() => currencyDecimal.message.value, currencyDecimal.rule.value);

const validationRules = {
  name: {
    required: helpers.withMessage(() => t('forms.loan.errors.required'), isAttach.value ? () => true : required),
    maxLength: maxLength(200),
  },
  currencyCode: { required: helpers.withMessage(() => t('forms.loan.errors.required'), required) },
  balance: {
    required: helpers.withMessage(
      () => t('forms.loan.errors.required'),
      hasExternalBalance.value ? () => true : required,
    ),
    nonNegative: nonNegativeMoney,
    currencyDecimal: currencyDecimalRule,
  },
  balanceAsOf: { notInFuture },
  startDate: { notInFuture: startDateNotInFuture },
  originalPrincipal: {
    required: helpers.withMessage(() => t('forms.loan.errors.required'), required),
    positive: positiveMoney,
    currencyDecimal: currencyDecimalRule,
  },
  interestRate: {
    required: helpers.withMessage(() => t('forms.loan.errors.required'), required),
    between: helpers.withMessage(
      () => t('forms.loan.errors.interestRateRange'),
      between(MIN_INTEREST_RATE, MAX_INTEREST_RATE),
    ),
  },
  termMonths: {
    integer,
    between: helpers.withMessage(
      () => t('forms.loan.errors.termRange'),
      (v: unknown) => v === null || v === undefined || (Number(v) >= MIN_TERM_MONTHS && Number(v) <= MAX_TERM_MONTHS),
    ),
  },
  minPayment: { nonNegative: nonNegativeMoney, currencyDecimal: currencyDecimalRule },
  plannedPayment: { nonNegative: nonNegativeMoney, currencyDecimal: currencyDecimalRule },
  paymentDayOfMonth: {
    integer,
    range: helpers.withMessage(
      () => t('forms.loan.errors.paymentDayRange'),
      (v: unknown) => v === null || v === undefined || (Number(v) >= 1 && Number(v) <= 31),
    ),
  },
  lenderName: { maxLength: maxLength(200) },
  accountNumber: { maxLength: maxLength(100) },
};

const { isFormValid, getFieldErrorMessage, touchField } = useFormValidation({ form }, { form: validationRules });

const submit = () => {
  if (props.submitting) return;
  if (!isFormValid()) return;

  const commonFields = {
    interestRate: Number(form.interestRate),
    termMonths: form.termMonths === null ? null : Number(form.termMonths),
    startDate: format(form.startDate, 'yyyy-MM-dd'),
    minPayment: form.minPayment === null ? null : Number(form.minPayment),
    plannedPayment: form.plannedPayment === null ? null : Number(form.plannedPayment),
    paymentFrequency: form.paymentFrequency,
    paymentDayOfMonth: !showPaymentDay.value || form.paymentDayOfMonth === null ? null : Number(form.paymentDayOfMonth),
    lenderName: form.lenderName.trim() || null,
    accountNumber: form.accountNumber.trim() || null,
  };

  if (isAttach.value) {
    // An attach without its account has nothing to attach to; never fall through to a create payload.
    if (!props.account) return;
    emit('submit', {
      ...commonFields,
      accountId: props.account.id,
      loanType: form.loanType,
      originalPrincipal: Number(form.originalPrincipal),
    });
    return;
  }

  if (isEdit.value) {
    const payload: UpdateLoanPayload = { ...commonFields, name: form.name.trim() };
    // `currentBalance` triggers a manual balance correction (appends a timeline event server-side) –
    // only send it when actually changed. `currentBalanceAsOf` travels with it. A bank-owned balance
    // is never sent: the backend refuses it.
    const balance = Number(form.balance);
    if (!hasExternalBalance.value && (!props.initialLoan || Math.abs(props.initialLoan.currentBalance) !== balance)) {
      payload.currentBalance = balance;
      payload.currentBalanceAsOf = form.balanceAsOf;
    }
    emit('submit', payload);
    return;
  }

  const payload: CreateLoanPayload = {
    ...commonFields,
    name: form.name.trim(),
    currencyCode: form.currencyCode,
    initialBalance: Number(form.balance),
    loanType: form.loanType,
    originalPrincipal: Number(form.originalPrincipal),
  };

  emit('submit', payload);
};
</script>

<template>
  <form :id="formId" class="@container/loan-form grid gap-6" @submit.prevent="submit">
    <InputField
      v-if="!isAttach"
      v-model="form.name"
      :label="$t('forms.loan.nameLabel')"
      :placeholder="$t('forms.loan.namePlaceholder')"
      :error-message="getFieldErrorMessage('form.name')"
      @blur="touchField('form.name')"
    />

    <SelectField
      v-if="!isEdit"
      :model-value="selectedLoanType"
      :values="loanTypeOptions"
      label-key="label"
      value-key="value"
      :label="$t('forms.loan.loanTypeLabel')"
      :placeholder="$t('forms.loan.loanTypePlaceholder')"
      @update:model-value="(v) => v && (form.loanType = v.value)"
    />

    <SelectField
      v-if="!isEdit && !isAttach"
      :model-value="selectedCurrency"
      :values="isoCurrenciesVerbose.linked"
      :label-key="currencyLabel"
      value-key="code"
      :label="$t('forms.loan.currencyLabel')"
      :placeholder="$t('forms.loan.currencyPlaceholder')"
      @update:model-value="(v) => v && (form.currencyCode = v.code)"
    />

    <div class="grid grid-cols-1 items-end gap-4 @sm/loan-form:grid-cols-2">
      <FormattedAmountField
        v-if="!isEdit"
        v-model="form.originalPrincipal"
        :decimals="amountDecimals"
        :label="$t('forms.loan.originalPrincipalLabel')"
        :placeholder="$t('forms.loan.originalPrincipalPlaceholder')"
        :error-message="getFieldErrorMessage('form.originalPrincipal')"
        @blur="touchField('form.originalPrincipal')"
      />
      <FormattedAmountField
        v-if="!hasExternalBalance"
        v-model="form.balance"
        :decimals="amountDecimals"
        :label="isEdit ? $t('forms.loan.currentBalanceLabel') : $t('forms.loan.initialBalanceLabel')"
        :placeholder="$t('forms.loan.initialBalancePlaceholder')"
        :error-message="getFieldErrorMessage('form.balance')"
        @blur="touchField('form.balance')"
      />
      <p v-if="balanceExceedsPrincipal" class="text-warning-text -mt-2 text-xs @sm/loan-form:col-span-2">
        {{ $t('forms.loan.balanceExceedsPrincipalWarning') }}
      </p>
    </div>

    <DateField
      mode="date"
      v-if="isBalanceChanged"
      v-model="balanceAsOfDate"
      :label="$t('forms.loan.balanceAsOfLabel')"
      :placeholder="$t('forms.loan.balanceAsOfPlaceholder')"
      :calendar-options="{ minDate: form.startDate, maxDate: new Date() }"
      :error-message="getFieldErrorMessage('form.balanceAsOf')"
    />

    <div class="grid grid-cols-1 items-end gap-4 @sm/loan-form:grid-cols-2">
      <InputField
        v-model="form.interestRate"
        type="number"
        :label="$t('forms.loan.interestRateLabel')"
        :placeholder="$t('forms.loan.interestRatePlaceholder')"
        :error-message="getFieldErrorMessage('form.interestRate')"
        @blur="touchField('form.interestRate')"
      />
      <TermMonthsField
        v-model="form.termMonths"
        :label="$t('forms.loan.termMonthsLabel')"
        :placeholder="$t('forms.loan.termMonthsPlaceholder')"
        :error-message="getFieldErrorMessage('form.termMonths')"
        @blur="touchField('form.termMonths')"
      />
    </div>

    <DateField
      mode="date"
      v-model="form.startDate"
      :label="$t('forms.loan.startDateLabel')"
      :placeholder="$t('forms.loan.startDatePlaceholder')"
      :calendar-options="{ maxDate: new Date() }"
      :error-message="getFieldErrorMessage('form.startDate')"
    >
      <template #label-after>
        <HintIcon :content="$t('forms.loan.startDateTooltip')" />
      </template>
    </DateField>

    <div
      v-if="hasSuggestions"
      class="bg-muted/50 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
    >
      <div>
        <div class="text-muted-foreground text-xs">
          {{ $t('forms.loan.suggestionTitle', { count: suggestions?.paymentsConsidered ?? 0 }) }}
        </div>
        <div class="font-medium">{{ suggestionSummary }}</div>
      </div>
    </div>

    <SelectField
      :model-value="selectedFrequency"
      :values="frequencyOptions"
      label-key="label"
      value-key="value"
      :label="$t('forms.loan.frequencyLabel')"
      @update:model-value="(v) => v && (form.paymentFrequency = v.value)"
    />

    <div class="grid grid-cols-1 items-end gap-4 @sm/loan-form:grid-cols-2">
      <InputField
        v-model="form.plannedPayment"
        type="number"
        :decimals="amountDecimals"
        :label="$t('forms.loan.plannedPaymentLabel')"
        :placeholder="$t('forms.loan.plannedPaymentPlaceholder')"
        :error-message="getFieldErrorMessage('form.plannedPayment')"
        @blur="touchField('form.plannedPayment')"
      />
      <InputField
        v-model="form.minPayment"
        type="number"
        :decimals="amountDecimals"
        :label="$t('forms.loan.minPaymentLabel')"
        :placeholder="$t('forms.loan.minPaymentPlaceholder')"
        :error-message="getFieldErrorMessage('form.minPayment')"
        @blur="touchField('form.minPayment')"
      >
        <template v-if="estimatedMinPaymentLabel" #label-right>
          <DesktopOnlyTooltip :content="$t('forms.loan.minPaymentEstimateTooltip')" side="top">
            <UiButton
              type="button"
              variant="link"
              size="sm"
              class="text-muted-foreground inline-flex h-auto max-w-full items-center gap-1 p-0 text-xs font-normal whitespace-nowrap no-underline"
              :aria-label="$t('forms.loan.minPaymentApplyEstimateAriaLabel')"
              @click="applyEstimatedMinPayment"
            >
              <InfoIcon class="size-3 shrink-0" />
              <span class="truncate hover:underline">{{ estimatedMinPaymentLabel }}</span>
            </UiButton>
          </DesktopOnlyTooltip>
        </template>
      </InputField>
    </div>

    <InputField
      v-if="showPaymentDay"
      v-model="form.paymentDayOfMonth"
      type="number"
      :label="$t('forms.loan.paymentDayLabel')"
      :placeholder="$t('forms.loan.paymentDayPlaceholder')"
      :error-message="getFieldErrorMessage('form.paymentDayOfMonth')"
      @blur="touchField('form.paymentDayOfMonth')"
    />

    <div class="grid grid-cols-1 items-end gap-4 @sm/loan-form:grid-cols-2">
      <InputField
        v-model="form.lenderName"
        :label="$t('forms.loan.lenderNameLabel')"
        :placeholder="$t('forms.loan.lenderNamePlaceholder')"
        :error-message="getFieldErrorMessage('form.lenderName')"
        @blur="touchField('form.lenderName')"
      />
      <InputField
        v-model="form.accountNumber"
        :label="$t('forms.loan.accountNumberLabel')"
        :placeholder="$t('forms.loan.accountNumberPlaceholder')"
        :error-message="getFieldErrorMessage('form.accountNumber')"
        @blur="touchField('form.accountNumber')"
      />
    </div>
  </form>
</template>
