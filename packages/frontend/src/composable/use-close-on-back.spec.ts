import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';

import { isTopOverlay, readOverlayIds, useCloseOnBack, withOverlayId } from './use-close-on-back';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const Overlay = defineComponent({
  setup() {
    useCloseOnBack();
    return () => h('div', 'overlay');
  },
});

const setup = async () => {
  const router = createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/', component: { render: () => h('div') } },
      { path: '/other', component: { render: () => h('div') } },
    ],
  });
  await router.push('/');
  await router.isReady();

  const isOpen = ref(false);
  const wrapper = mount(defineComponent({ setup: () => () => (isOpen.value ? h(Overlay) : h('div')) }), {
    global: { plugins: [router] },
  });

  return { router, isOpen, wrapper };
};

describe('overlay history state helpers', () => {
  it('reads only string ids from the history state', () => {
    expect(readOverlayIds({ overlayIds: ['a', 1, 'b'] })).toEqual(['a', 'b']);
    expect(readOverlayIds(null)).toEqual([]);
    expect(readOverlayIds({ overlayIds: 'a' })).toEqual([]);
  });

  it('appends the new id and finds the top one', () => {
    const state = withOverlayId({ state: withOverlayId({ state: null, id: 'a' }), id: 'b' });

    expect(readOverlayIds(state)).toEqual(['a', 'b']);
    expect(isTopOverlay({ state, id: 'b' })).toBe(true);
    expect(isTopOverlay({ state, id: 'a' })).toBe(false);
  });
});

describe('useCloseOnBack', () => {
  const escapes = vi.fn();
  const onKeydown = (event: KeyboardEvent) => event.key === 'Escape' && escapes();

  beforeEach(() => {
    escapes.mockClear();
    document.addEventListener('keydown', onKeydown);
  });

  afterEach(() => {
    document.removeEventListener('keydown', onKeydown);
  });

  it('adds one history entry on the same URL while the overlay is open', async () => {
    const { isOpen, wrapper } = await setup();
    const lengthBefore = window.history.length;

    isOpen.value = true;
    await flushPromises();

    expect(window.history.length).toBe(lengthBefore + 1);
    expect(window.location.pathname).toBe('/');
    expect(readOverlayIds(window.history.state)).toHaveLength(1);
    wrapper.unmount();
  });

  it('dismisses the overlay when back removes its entry', async () => {
    const { isOpen, wrapper } = await setup();
    isOpen.value = true;
    await flushPromises();

    window.history.back();
    await sleep(20);

    expect(escapes).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('pops its own entry when closed by other means', async () => {
    const { isOpen, wrapper } = await setup();
    const idsBefore = readOverlayIds(window.history.state);
    isOpen.value = true;
    await flushPromises();
    expect(readOverlayIds(window.history.state)).toHaveLength(idsBefore.length + 1);

    isOpen.value = false;
    await sleep(50);

    expect(readOverlayIds(window.history.state)).toEqual(idsBefore);
    expect(escapes).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('does not undo a navigation that happens as the overlay closes', async () => {
    const { router, isOpen, wrapper } = await setup();
    isOpen.value = true;
    await flushPromises();

    isOpen.value = false;
    await router.push('/other');
    await sleep(20);

    expect(window.location.pathname).toBe('/other');
    wrapper.unmount();
  });
});
