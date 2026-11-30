import { LOAN_BALANCE_SOURCE, LOAN_PAYMENT_FREQUENCY, LOAN_TYPE, type LoanSuggestions } from '@bt/shared/types';
import { flushPromises, mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';

import LoanForm from './loan-form.vue';

// The suggestions query is replaced by a value the tests set before mounting.
const suggestionsState = vi.hoisted(() => ({ value: null as LoanSuggestions | null }));

vi.mock('@/composable/data-queries/loans', () => ({
  useLoanSuggestions: () => ({ data: suggestionsState }),
}));

vi.mock('@/stores', () => ({
  useCurrenciesStore: () => ({
    baseCurrency: { currencyCode: 'USD' },
    isoCurrenciesVerbose: { linked: [{ code: 'USD', currency: 'US Dollar' }] },
  }),
}));

vi.mock('@/composable', () => ({
  useCurrencyName: () => ({ formatCurrencyLabel: ({ code }: { code: string }) => code }),
  useFormatCurrency: () => ({ formatAmountByCurrencyCode: ({ amount }: { amount: number }) => String(amount) }),
}));

vi.mock('@/js/helpers/currency-decimals', () => ({
  getCurrencyDecimals: () => 2,
  roundToDecimals: ({ value }: { value: number }) => value,
}));

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en: {} }, missingWarn: false, fallbackWarn: false });

// The labels are missing from the stand-in messages, so vue-i18n renders the key itself.
const NAME_LABEL = 'forms.loan.nameLabel';
const CURRENCY_LABEL = 'forms.loan.currencyLabel';
const PRINCIPAL_LABEL = 'forms.loan.originalPrincipalLabel';
const INITIAL_BALANCE_LABEL = 'forms.loan.initialBalanceLabel';
const CURRENT_BALANCE_LABEL = 'forms.loan.currentBalanceLabel';

// The tests pass partial account and loan fixtures; the form reads only the fields they carry.
const mountForm = (props: { mode: 'create' | 'edit' | 'attach'; account?: object; initialLoan?: object }) =>
  mount(LoanForm, {
    props: props as unknown as InstanceType<typeof LoanForm>['$props'],
    global: { plugins: [i18n], stubs: { HintIcon: true, DesktopOnlyTooltip: true } },
  });

type MountedForm = ReturnType<typeof mountForm>;

const setFormValues = ({ wrapper, values }: { wrapper: MountedForm; values: Record<string, unknown> }) => {
  const { form } = wrapper.vm as unknown as { form: Record<string, unknown> };
  Object.assign(form, values);
};

const submitPayload = async ({ wrapper }: { wrapper: MountedForm }) => {
  await wrapper.find('form').trigger('submit');
  await flushPromises();
  return wrapper.emitted('submit')?.[0]?.[0] as Record<string, unknown> | undefined;
};

const loanWith = ({ balanceSource }: { balanceSource: LOAN_BALANCE_SOURCE }) => ({
  id: '7',
  name: 'Mortgage',
  currencyCode: 'USD',
  currentBalance: -1000,
  loanDetails: {
    loanType: LOAN_TYPE.mortgage,
    balanceSource,
    originalPrincipal: 5000,
    interestRate: 4,
    termMonths: 120,
    startDate: '2024-01-01',
    minPayment: null,
    plannedPayment: null,
    paymentFrequency: LOAN_PAYMENT_FREQUENCY.monthly,
    paymentDayOfMonth: null,
    lenderName: null,
    accountNumber: null,
  },
});

describe('LoanForm', () => {
  beforeEach(() => {
    suggestionsState.value = null;
  });

  it('asks only for loan terms when attaching to a synced account', () => {
    const wrapper = mountForm({ mode: 'attach', account: { id: '3', name: 'Bank loan', currencyCode: 'USD' } });
    const text = wrapper.text();

    expect(text).toContain(PRINCIPAL_LABEL);
    expect(text).not.toContain(NAME_LABEL);
    expect(text).not.toContain(CURRENCY_LABEL);
    expect(text).not.toContain(INITIAL_BALANCE_LABEL);
    expect(text).not.toContain(CURRENT_BALANCE_LABEL);
  });

  it('omits the balance field when editing a loan whose balance the bank reports', () => {
    const wrapper = mountForm({ mode: 'edit', initialLoan: loanWith({ balanceSource: LOAN_BALANCE_SOURCE.provider }) });

    expect(wrapper.text()).toContain(NAME_LABEL);
    expect(wrapper.text()).not.toContain(CURRENT_BALANCE_LABEL);
  });

  it('omits the balance field when editing a loan whose balance the user keeps by hand', () => {
    const wrapper = mountForm({ mode: 'edit', initialLoan: loanWith({ balanceSource: LOAN_BALANCE_SOURCE.manual }) });

    expect(wrapper.text()).toContain(NAME_LABEL);
    expect(wrapper.text()).not.toContain(CURRENT_BALANCE_LABEL);
  });

  it('keeps the balance field when editing an engine-owned loan', () => {
    const wrapper = mountForm({ mode: 'edit', initialLoan: loanWith({ balanceSource: LOAN_BALANCE_SOURCE.engine }) });

    expect(wrapper.text()).toContain(CURRENT_BALANCE_LABEL);
  });

  it('submits an attach payload keyed by the account, without name, currency or balance', async () => {
    const wrapper = mountForm({ mode: 'attach', account: { id: '3', name: 'Bank loan', currencyCode: 'USD' } });
    setFormValues({ wrapper, values: { originalPrincipal: 5000, interestRate: 5 } });

    const payload = await submitPayload({ wrapper });

    expect(payload).toMatchObject({ accountId: '3', loanType: LOAN_TYPE.mortgage, originalPrincipal: 5000 });
    expect(payload).not.toHaveProperty('name');
    expect(payload).not.toHaveProperty('currencyCode');
    expect(payload).not.toHaveProperty('initialBalance');
  });

  it('never sends a balance correction for a loan whose balance the bank reports', async () => {
    const wrapper = mountForm({ mode: 'edit', initialLoan: loanWith({ balanceSource: LOAN_BALANCE_SOURCE.provider }) });
    setFormValues({ wrapper, values: { balance: 900 } });

    const payload = await submitPayload({ wrapper });

    expect(payload).toMatchObject({ name: 'Mortgage', interestRate: 4 });
    expect(payload).not.toHaveProperty('currentBalance');
    expect(payload).not.toHaveProperty('currentBalanceAsOf');
  });

  it('sends a balance correction for an engine-owned loan whose balance changed', async () => {
    const wrapper = mountForm({ mode: 'edit', initialLoan: loanWith({ balanceSource: LOAN_BALANCE_SOURCE.engine }) });
    setFormValues({ wrapper, values: { balance: 900 } });

    const payload = await submitPayload({ wrapper });

    expect(payload).toMatchObject({ currentBalance: 900 });
  });

  it('sends the chosen frequency and drops the payment day unless the loan is paid monthly', async () => {
    const wrapper = mountForm({ mode: 'attach', account: { id: '3', name: 'Bank loan', currencyCode: 'USD' } });
    setFormValues({
      wrapper,
      values: {
        originalPrincipal: 5000,
        interestRate: 5,
        paymentDayOfMonth: 15,
        paymentFrequency: LOAN_PAYMENT_FREQUENCY.biweekly,
      },
    });

    const payload = await submitPayload({ wrapper });

    expect(payload).toMatchObject({ paymentFrequency: LOAN_PAYMENT_FREQUENCY.biweekly, paymentDayOfMonth: null });
  });

  it('keeps the payment day for a monthly loan and does not require it', async () => {
    const wrapper = mountForm({ mode: 'attach', account: { id: '3', name: 'Bank loan', currencyCode: 'USD' } });
    setFormValues({ wrapper, values: { originalPrincipal: 5000, interestRate: 5 } });

    const withoutDay = await submitPayload({ wrapper });
    expect(withoutDay).toMatchObject({ paymentFrequency: LOAN_PAYMENT_FREQUENCY.monthly, paymentDayOfMonth: null });
  });

  it('offers what the payment history suggests and fills it in only when accepted', async () => {
    suggestionsState.value = {
      paymentFrequency: LOAN_PAYMENT_FREQUENCY.weekly,
      plannedPayment: 250,
      paymentDayOfMonth: null,
      lenderName: 'Chase',
      paymentsConsidered: 8,
    };
    const wrapper = mountForm({ mode: 'attach', account: { id: '3', name: 'Bank loan', currencyCode: 'USD' } });
    setFormValues({ wrapper, values: { originalPrincipal: 5000, interestRate: 5 } });

    expect(wrapper.text()).toContain('forms.loan.suggestionTitle');
    const untouched = await submitPayload({ wrapper });
    expect(untouched).toMatchObject({
      paymentFrequency: LOAN_PAYMENT_FREQUENCY.monthly,
      plannedPayment: null,
      lenderName: null,
    });

    const apply = wrapper.findAll('button').find((button) => button.text().includes('forms.loan.suggestionApply'));
    await apply!.trigger('click');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    const accepted = wrapper.emitted('submit')?.at(-1)?.[0];
    expect(accepted).toMatchObject({
      paymentFrequency: LOAN_PAYMENT_FREQUENCY.weekly,
      plannedPayment: 250,
      lenderName: 'Chase',
    });
  });
});
