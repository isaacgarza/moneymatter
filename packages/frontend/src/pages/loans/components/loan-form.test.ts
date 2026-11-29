import { LOAN_BALANCE_SOURCE, LOAN_TYPE } from '@bt/shared/types';
import { mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';

import LoanForm from './loan-form.vue';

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

const mountForm = (props: Record<string, unknown>) =>
  mount(LoanForm, {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    props: props as any,
    global: { plugins: [i18n], stubs: { HintIcon: true, DesktopOnlyTooltip: true } },
  });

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
    paymentDayOfMonth: null,
    lenderName: null,
    accountNumber: null,
  },
});

describe('LoanForm', () => {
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

  it('keeps the balance field when editing an engine-owned loan', () => {
    const wrapper = mountForm({ mode: 'edit', initialLoan: loanWith({ balanceSource: LOAN_BALANCE_SOURCE.engine }) });

    expect(wrapper.text()).toContain(CURRENT_BALANCE_LABEL);
  });
});
