import { useCloseOnBack } from '@/composable/use-close-on-back';
import { defineComponent } from 'vue';

// Rendered inside an overlay's content slot, which Reka and vaul mount only while the overlay is
// open, so the back-button handling follows the overlay's lifetime.
export const OverlayBackGuard = defineComponent({
  name: 'OverlayBackGuard',
  setup() {
    useCloseOnBack();
    return () => null;
  },
});
