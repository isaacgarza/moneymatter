import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { type Component, defineComponent, h } from 'vue';

import { getWidgetComponent } from './widget-component-cache';

const Loaded = defineComponent({ render: () => h('div', 'loaded') });
const Loading = defineComponent({ render: () => h('div', 'loading') });

// What `import()` resolves to: Vue only unwraps `.default` from a module-shaped object.
const asModule = (component: Component) => ({ __esModule: true, default: component });

const mountWidget = (component: ReturnType<typeof getWidgetComponent>) =>
  mount(defineComponent({ render: () => h(component) }), { global: { config: { errorHandler: () => {} } } });

describe('getWidgetComponent', () => {
  it('returns the same component for the same widget id without calling the loader again', async () => {
    const loader = vi.fn().mockResolvedValue(asModule(Loaded));

    const first = getWidgetComponent({ widgetId: 'cache-hit', loader, loadingComponent: Loading });
    await mountWidget(first);
    await flushPromises();
    const second = getWidgetComponent({ widgetId: 'cache-hit', loader, loadingComponent: Loading });

    expect(second).toBe(first);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('builds a separate component for each widget id', () => {
    const loader = vi.fn().mockResolvedValue(asModule(Loaded));

    const a = getWidgetComponent({ widgetId: 'cache-a', loader, loadingComponent: Loading });
    const b = getWidgetComponent({ widgetId: 'cache-b', loader, loadingComponent: Loading });

    expect(a).not.toBe(b);
  });

  it('evicts a widget whose import failed so the next call builds a fresh component', async () => {
    const failing = vi.fn().mockRejectedValue(new Error('chunk failed'));
    const working = vi.fn().mockResolvedValue(asModule(Loaded));

    const first = getWidgetComponent({ widgetId: 'cache-evict', loader: failing, loadingComponent: Loading });
    mountWidget(first);
    await flushPromises();
    const second = getWidgetComponent({ widgetId: 'cache-evict', loader: working, loadingComponent: Loading });
    const wrapper = mountWidget(second);
    await flushPromises();

    expect(second).not.toBe(first);
    expect(working).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toBe('loaded');
  });
});
