import { NEW_ACCOUNT_ENTRIES } from './new-account-entries';

// The dialogs pull in forms and stores; only their identity matters here.
vi.mock('@/components/dialogs/create-account-dialog.vue', () => ({ default: { name: 'CreateAccountDialog' } }));
vi.mock('@/components/dialogs/create-vehicle-dialog.vue', () => ({ default: { name: 'CreateVehicleDialog' } }));
vi.mock('@/components/dialogs/create-property-dialog.vue', () => ({ default: { name: 'CreatePropertyDialog' } }));
vi.mock('@/pages/loans/components/create-loan-dialog.vue', () => ({ default: { name: 'CreateLoanDialog' } }));

describe('NEW_ACCOUNT_ENTRIES', () => {
  // A detail type with no creator fails to compile, so the order and the flows are what is left to pin.
  it('offers the plain account first, then every flow of each kind with its own detail, in kind order', () => {
    expect(NEW_ACCOUNT_ENTRIES.map((entry) => entry.key)).toEqual(['account', 'vehicle', 'property', 'loan']);
    expect(NEW_ACCOUNT_ENTRIES.map((entry) => (entry.creator as { name: string }).name)).toEqual([
      'CreateAccountDialog',
      'CreateVehicleDialog',
      'CreatePropertyDialog',
      'CreateLoanDialog',
    ]);
  });
});
