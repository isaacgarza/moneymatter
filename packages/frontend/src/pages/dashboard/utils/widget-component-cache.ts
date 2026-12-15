import { type Component, defineAsyncComponent } from 'vue';

// One async component per widget id. A slot that rebuilds its component whenever its props change
// would remount the widget and show its loading placeholder again for code that is already loaded.
const cache = new Map<string, Component>();

export const getWidgetComponent = ({
  widgetId,
  loader,
  loadingComponent,
}: {
  widgetId: string;
  loader: () => Promise<{ default: Component }>;
  loadingComponent: Component;
}): Component => {
  const cached = cache.get(widgetId);
  if (cached) return cached;

  const component = defineAsyncComponent({
    // A failed import is evicted so the next render retries it instead of replaying the failure.
    loader: () =>
      loader().catch((error: unknown) => {
        cache.delete(widgetId);
        throw error;
      }),
    loadingComponent,
  });
  cache.set(widgetId, component);
  return component;
};
