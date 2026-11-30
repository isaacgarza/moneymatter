import { NET_WORTH_FILTER_DEFAULTS, type NetWorthFilter, type StoredNetWorthFilter } from '@bt/shared/types';
import { computed } from 'vue';

import { useUserSettings } from './data-queries/user-settings';

/** A saved value that is not a boolean, or no saved value, falls back to the default: included. */
export const resolveNetWorthFilter = ({
  stored,
}: {
  stored: StoredNetWorthFilter | null | undefined;
}): NetWorthFilter => {
  const read = ({ key }: { key: keyof NetWorthFilter }) => {
    const value = stored?.[key];
    return typeof value === 'boolean' ? value : NET_WORTH_FILTER_DEFAULTS[key];
  };

  return {
    includeVentures: read({ key: 'includeVentures' }),
    includeVehicles: read({ key: 'includeVehicles' }),
    includeLoans: read({ key: 'includeLoans' }),
  };
};

/**
 * The one net worth filter: which optional components (ventures, vehicles, loans) count toward
 * net worth. Every surface that shows a net worth reads it here and writes it through `update`,
 * so the widgets, the Accounts overview and the sidebar cannot disagree.
 */
export const useNetWorthFilter = () => {
  const { data: userSettings, patch: patchSettings, isPatching } = useUserSettings();

  const filter = computed(() => resolveNetWorthFilter({ stored: userSettings.value?.netWorth }));

  // A failed save is reported and the settings refetched by the settings patch mutation itself.
  const update = ({ patch }: { patch: StoredNetWorthFilter }) => patchSettings({ netWorth: patch });

  return { filter, update, isUpdating: isPatching };
};
