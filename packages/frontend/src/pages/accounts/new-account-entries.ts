import CreateAccountDialog from '@/components/dialogs/create-account-dialog.vue';
import CreatePropertyDialog from '@/components/dialogs/create-property-dialog.vue';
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

// A kind that owns a detail row has its own creation forms; the other kinds are plain accounts made
// with the generic dialog. Keyed by detail type, so a new detail type fails to compile here until
// it has a creator, rather than silently missing from the menu. A detail type can have several flows
// (the asset kind has one for vehicles and one for property).
const DETAIL_ENTRIES: Record<AccountDetailType, NewAccountEntry[]> = {
  loan: [
    {
      key: 'loan',
      labelKey: 'accounts.createLoan',
      icon: getAccountTypeIcon({ category: ACCOUNT_CATEGORIES.loan }),
      creator: CreateLoanDialog,
    },
  ],
  asset: [
    {
      key: 'vehicle',
      labelKey: 'accounts.createVehicle',
      icon: getAccountTypeIcon({ category: ACCOUNT_CATEGORIES.vehicle }),
      creator: CreateVehicleDialog,
    },
    {
      key: 'property',
      labelKey: 'accounts.createProperty',
      icon: getAccountTypeIcon({ category: ACCOUNT_CATEGORIES.house }),
      creator: CreatePropertyDialog,
    },
  ],
  // Portfolios are created from the Investing pages, which also create the account.
  portfolio: [],
};

const ACCOUNT_ENTRY: NewAccountEntry = {
  key: 'account',
  labelKey: 'accounts.createAccount',
  icon: getAccountTypeIcon({ category: ACCOUNT_CATEGORIES.general }),
  creator: CreateAccountDialog,
};

/** The generic account first, then the flows of every kind that owns a creation flow of its own. */
export const NEW_ACCOUNT_ENTRIES: NewAccountEntry[] = [
  ACCOUNT_ENTRY,
  ...ACCOUNT_KINDS.flatMap((kind) => {
    const detail = ACCOUNT_KIND_REGISTRY[kind].detail;
    return detail ? DETAIL_ENTRIES[detail] : [];
  }),
];
