import { isMobileSheetOpen } from '@/composable/global-state/mobile-sheet';
import { watch } from 'vue';
import { useRoute } from 'vue-router';

export const useCloseMobileSheetOnNavigation = () => {
  const route = useRoute();

  // Watch the location, not the route object: the sheet pushes a same-URL history entry when it
  // opens (`useCloseOnBack`), which replaces the route object without moving the user anywhere.
  watch(
    () => route.fullPath,
    () => {
      isMobileSheetOpen.value = false;
    },
  );
};
