import CreateAccountDialog from '@/components/dialogs/create-account-dialog.vue';
import CreateVehicleDialog from '@/components/dialogs/create-vehicle-dialog.vue';
import CreateLoanDialog from '@/pages/loans/components/create-loan-dialog.vue';
import { ACCOUNT_CATEGORIES, ACCOUNT_KINDS, ACCOUNT_KIND_REGISTRY, type AccountDetailType } from '@bt/shared/types';
import type { Component } from 'vue';

import { getAccountTypeIcon } from './account-type-presentation';

export interface NewAccountEntry {
  key: string;
  labelKey: string;
  icon: Component;
  creator: Component;
}

// A kind that owns a detail row has its own creation form; the other kinds are plain accounts made
// with the generic dialog. Keyed by detail type, so a new detail type fails to compile here until
// it has a creator, rather than silently missing from the menu.
const DETAIL_ENTRIES: Record<AccountDetailType, Omit<NewAccountEntry, 'key'>> = {
  loan: {
    labelKey: 'accounts.createLoan',
    icon: getAccountTypeIcon({ category: ACCOUNT_CATEGORIES.loan }),
    creator: CreateLoanDialog,
  },
  asset: {
    labelKey: 'accounts.createVehicle',
    icon: getAccountTypeIcon({ category: ACCOUNT_CATEGORIES.vehicle }),
    creator: CreateVehicleDialog,
  },
};

const ACCOUNT_ENTRY: NewAccountEntry = {
  key: 'account',
  labelKey: 'accounts.createAccount',
  icon: getAccountTypeIcon({ category: ACCOUNT_CATEGORIES.general }),
  creator: CreateAccountDialog,
};

/** The generic account first, then one entry for every kind that owns a creation flow of its own. */
export const NEW_ACCOUNT_ENTRIES: NewAccountEntry[] = [
  ACCOUNT_ENTRY,
  ...ACCOUNT_KINDS.flatMap((kind) => {
    const detail = ACCOUNT_KIND_REGISTRY[kind].detail;
    return detail ? [{ key: detail, ...DETAIL_ENTRIES[detail] }] : [];
  }),
];
