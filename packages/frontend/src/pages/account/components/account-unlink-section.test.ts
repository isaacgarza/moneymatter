import { ApiErrorResponseError } from '@/js/errors';
import { ACCOUNT_CATEGORIES, ACCOUNT_STATUSES, API_ERROR_CODES, type AccountModel } from '@bt/shared/types';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';

const {
  unlinkAccountFromBankConnection,
  deleteAccount,
  editAccount,
  routerPush,
  addErrorNotification,
  addSuccessNotification,
  captureException,
} = vi.hoisted(() => ({
  unlinkAccountFromBankConnection: vi.fn(),
  deleteAccount: vi.fn(),
  editAccount: vi.fn(),
  routerPush: vi.fn(),
  addErrorNotification: vi.fn(),
  addSuccessNotification: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock('@/stores', () => ({
  useAccountsStore: () => ({ unlinkAccountFromBankConnection, deleteAccount, editAccount }),
}));
vi.mock('@/routes', () => ({ ROUTES_NAMES: { accounts: 'accounts' } }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: routerPush }) }));
vi.mock('@/components/notification-center', () => ({
  useNotificationCenter: () => ({ addErrorNotification, addSuccessNotification }),
}));
vi.mock('@/lib/sentry', () => ({ captureException }));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
vi.mock('@/components/common/alert-dialog.vue', () => ({
  default: defineComponent({
    emits: ['accept'],
    setup(_, { emit, slots }) {
      return () => h('div', [slots.content?.(), h('button', { 'data-test': 'accept', onClick: () => emit('accept') })]);
    },
  }),
}));

import AccountUnlinkSection from './account-unlink-section.vue';

const account = { id: 'acc-1', name: 'Seam Bank', bankDataProviderConnectionId: 'conn-1' } as unknown as AccountModel;

const loanAccount = { ...account, accountCategory: ACCOUNT_CATEGORIES.loan } as unknown as AccountModel;

type LoanOutcome = 'keep' | 'archive' | 'delete';

const confirmUnlink = async ({ target = account, outcome }: { target?: AccountModel; outcome?: LoanOutcome } = {}) => {
  const wrapper = mount(AccountUnlinkSection, {
    props: { account: target },
    global: { stubs: { ClickToCopy: true }, mocks: { $t: (key: string) => key } },
  });
  if (outcome) (wrapper.vm as unknown as { selectedLoanOutcome: LoanOutcome }).selectedLoanOutcome = outcome;
  await wrapper.find('input').setValue(target.name);
  await wrapper.find('[data-test="accept"]').trigger('click');
  await flushPromises();
};

describe('AccountUnlinkSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the API message when the unlink is refused', async () => {
    unlinkAccountFromBankConnection.mockRejectedValue(
      new ApiErrorResponseError('Import still running', {
        code: API_ERROR_CODES.locked,
        message: 'Import still running',
      }),
    );

    await confirmUnlink();

    expect(addErrorNotification).toHaveBeenCalledWith('Import still running');
    expect(captureException).not.toHaveBeenCalled();
  });

  it('falls back to the generic message and reports an unexpected error', async () => {
    const error = new TypeError('boom');
    unlinkAccountFromBankConnection.mockRejectedValue(error);

    await confirmUnlink();

    expect(addErrorNotification).toHaveBeenCalledWith('pages.account.unlink.error');
    expect(captureException).toHaveBeenCalledWith(expect.objectContaining({ error }));
  });

  describe('a synced loan', () => {
    it('is only unlinked by default, so it stays a manual loan', async () => {
      unlinkAccountFromBankConnection.mockResolvedValue(undefined);

      await confirmUnlink({ target: loanAccount });

      expect(unlinkAccountFromBankConnection).toHaveBeenCalledWith({ id: 'acc-1' });
      expect(editAccount).not.toHaveBeenCalled();
      expect(deleteAccount).not.toHaveBeenCalled();
    });

    it('is unlinked, then archived and left out of statistics', async () => {
      unlinkAccountFromBankConnection.mockResolvedValue(undefined);
      editAccount.mockResolvedValue(undefined);

      await confirmUnlink({ target: loanAccount, outcome: 'archive' });

      expect(unlinkAccountFromBankConnection).toHaveBeenCalledWith({ id: 'acc-1' });
      expect(editAccount).toHaveBeenCalledWith({
        id: 'acc-1',
        status: ACCOUNT_STATUSES.archived,
        excludeFromStats: true,
      });
      expect(addSuccessNotification).toHaveBeenCalledWith('pages.account.unlink.successArchived');
    });

    it('is deleted without being unlinked first, then leaves the account page', async () => {
      deleteAccount.mockResolvedValue(undefined);

      await confirmUnlink({ target: loanAccount, outcome: 'delete' });

      expect(deleteAccount).toHaveBeenCalledWith({ id: 'acc-1', removePortfolioTransfers: true });
      expect(unlinkAccountFromBankConnection).not.toHaveBeenCalled();
      expect(routerPush).toHaveBeenCalledWith({ name: 'accounts' });
    });

    it('says the account is already unlinked when archiving it fails afterwards', async () => {
      unlinkAccountFromBankConnection.mockResolvedValue(undefined);
      editAccount.mockRejectedValue(new TypeError('boom'));

      await confirmUnlink({ target: loanAccount, outcome: 'archive' });

      expect(addErrorNotification).toHaveBeenCalledWith('pages.account.unlink.archiveError');
    });

    it('shows the delete failure message when the delete fails', async () => {
      deleteAccount.mockRejectedValue(new TypeError('boom'));

      await confirmUnlink({ target: loanAccount, outcome: 'delete' });

      expect(addErrorNotification).toHaveBeenCalledWith('pages.account.deletion.error');
      expect(routerPush).not.toHaveBeenCalled();
    });
  });

  it('only unlinks an account that is not a loan, whatever outcome was selected', async () => {
    unlinkAccountFromBankConnection.mockResolvedValue(undefined);

    await confirmUnlink({ outcome: 'delete' });

    expect(unlinkAccountFromBankConnection).toHaveBeenCalledWith({ id: 'acc-1' });
    expect(deleteAccount).not.toHaveBeenCalled();
  });
});
