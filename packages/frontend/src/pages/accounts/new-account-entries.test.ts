import { ACCOUNT_KINDS, ACCOUNT_KIND_REGISTRY } from '@bt/shared/types';

import { NEW_ACCOUNT_ENTRIES } from './new-account-entries';

// The dialogs pull in forms and stores; only their identity matters here.
vi.mock('@/components/dialogs/create-account-dialog.vue', () => ({ default: { name: 'CreateAccountDialog' } }));
vi.mock('@/components/dialogs/create-vehicle-dialog.vue', () => ({ default: { name: 'CreateVehicleDialog' } }));
vi.mock('@/pages/loans/components/create-loan-dialog.vue', () => ({ default: { name: 'CreateLoanDialog' } }));

describe('NEW_ACCOUNT_ENTRIES', () => {
  it('offers the plain account first, then one flow for every kind with its own detail', () => {
    const detailTypes = ACCOUNT_KINDS.flatMap((kind) => {
      const detail = ACCOUNT_KIND_REGISTRY[kind].detail;
      return detail ? [detail] : [];
    });

    expect(NEW_ACCOUNT_ENTRIES.map((entry) => entry.key)).toEqual(['account', ...detailTypes]);
    expect(NEW_ACCOUNT_ENTRIES.map((entry) => (entry.creator as { name: string }).name)).toEqual([
      'CreateAccountDialog',
      'CreateVehicleDialog',
      'CreateLoanDialog',
    ]);
  });
});
