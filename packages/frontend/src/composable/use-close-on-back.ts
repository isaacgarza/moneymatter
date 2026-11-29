import { inject, onBeforeUnmount, onMounted } from 'vue';
import { routerKey } from 'vue-router';

const STATE_KEY = 'overlayIds';

let nextOverlayId = 0;

export const readOverlayIds = (state: unknown): string[] => {
  const ids = (state as Record<string, unknown> | null)?.[STATE_KEY];
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
};

export const withOverlayId = ({ state, id }: { state: unknown; id: string }) => ({
  [STATE_KEY]: [...readOverlayIds(state), id],
});

export const isTopOverlay = ({ state, id }: { state: unknown; id: string }) => readOverlayIds(state).at(-1) === id;

// Reka and vaul close their top layer on Escape for controlled and uncontrolled roots alike, and
// honour a content's own `escape-key-down` guard, so back reuses that path instead of driving
// each root's open state.
const dismissTopLayer = () =>
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

/**
 * Makes the phone or browser back button close the overlay that owns this call. Call it in the
 * setup of an overlay's content component, which exists exactly while the overlay is open.
 *
 * Opening pushes a history entry on the current URL, tagged with this overlay's id. Back pops it
 * and the overlay is dismissed. Closing any other way pops the entry itself unless navigation has
 * already moved on, so overlays leave no trail in the history. Overlays stack: each back press
 * dismisses only the top one.
 */
export const useCloseOnBack = () => {
  const router = inject(routerKey, null);
  if (!router) return;

  nextOverlayId += 1;
  const id = `overlay-${nextOverlayId}`;

  const onPopState = () => {
    if (!readOverlayIds(window.history.state).includes(id)) dismissTopLayer();
  };

  onMounted(() => {
    const { path, query, hash } = router.currentRoute.value;
    router.push({ path, query, hash, state: withOverlayId({ state: window.history.state, id }), force: true });
    window.addEventListener('popstate', onPopState);
  });

  onBeforeUnmount(() => {
    window.removeEventListener('popstate', onPopState);

    // Wait a tick so a navigation started in the same task as the close lands first: then the entry
    // on top is no longer ours, and popping would undo the user's navigation.
    setTimeout(() => {
      if (isTopOverlay({ state: window.history.state, id })) router.back();
    }, 0);
  });
};
