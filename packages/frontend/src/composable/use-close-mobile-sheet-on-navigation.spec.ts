import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';

import { isMobileSheetOpen } from './global-state/mobile-sheet';
import { useCloseMobileSheetOnNavigation } from './use-close-mobile-sheet-on-navigation';
import { useCloseOnBack } from './use-close-on-back';

// Stands in for SheetContent, which registers back-button handling while it is open.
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

  const isOverlayMounted = ref(false);
  const wrapper = mount(
    defineComponent({
      setup() {
        useCloseMobileSheetOnNavigation();
        return () => (isOverlayMounted.value ? h(Overlay) : h('div'));
      },
    }),
    { global: { plugins: [router] } },
  );

  return { router, isOverlayMounted, wrapper };
};

describe('useCloseMobileSheetOnNavigation', () => {
  beforeEach(() => {
    isMobileSheetOpen.value = false;
  });

  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('keeps the sheet open while the sheet pushes its own history entry', async () => {
    const { isOverlayMounted, wrapper } = await setup();

    isMobileSheetOpen.value = true;
    isOverlayMounted.value = true;
    await flushPromises();

    expect(isMobileSheetOpen.value).toBe(true);
    wrapper.unmount();
  });

  it('closes the sheet when the user navigates to another page', async () => {
    const { router, wrapper } = await setup();

    isMobileSheetOpen.value = true;
    await router.push('/other');
    await flushPromises();

    expect(isMobileSheetOpen.value).toBe(false);
    wrapper.unmount();
  });
});
