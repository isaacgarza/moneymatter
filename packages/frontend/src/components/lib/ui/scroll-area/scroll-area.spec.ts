import { ScrollArea } from '@/components/lib/ui/scroll-area';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';

const mountScrollArea = ({ rootClass }: { rootClass?: string }) =>
  mount(ScrollArea, { props: { class: rootClass }, attachTo: document.body });

describe('ScrollArea root overflow', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  // The dashboard shell relies on this: an overflow-hidden root can still be scrolled by the browser
  // (focus, scrollIntoView), which carries the sticky header off screen; a clipped root cannot.
  it('replaces the default overflow-hidden when the caller passes overflow-clip', () => {
    const wrapper = mountScrollArea({ rootClass: 'min-h-0 min-w-0 flex-1 overflow-clip' });

    expect(wrapper.classes()).toContain('overflow-clip');
    expect(wrapper.classes()).not.toContain('overflow-hidden');
  });

  it('keeps overflow-hidden for every scroll area that does not ask for clip', () => {
    const wrapper = mountScrollArea({ rootClass: 'flex-1' });

    expect(wrapper.classes()).toContain('overflow-hidden');
    expect(wrapper.classes()).not.toContain('overflow-clip');
  });
});
