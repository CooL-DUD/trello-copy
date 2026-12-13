import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from '@/router';
import { project } from '@/test/fixtures';
import { mockFetch } from '@/test/fetch-mock';
import ProjectsView from './ProjectsView.vue';

const mountView = () =>
  mount(ProjectsView, { global: { plugins: [router] }, attachTo: document.body });

describe('ProjectsView', () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('shows a loading state, then project cards', async () => {
    mockFetch(() => ({
      status: 200,
      body: { projects: [project(), project({ id: 'p2', name: 'Gemini', myRole: 'VIEWER' })] },
    }));
    const wrapper = mountView();
    expect(wrapper.find('[role=status]').exists()).toBe(true);
    await flushPromises();
    const names = wrapper.findAll('.project-card__name').map((n) => n.text());
    expect(names).toEqual(['Apollo', 'Gemini']);
    expect(wrapper.text()).toContain('viewer');
  });

  it('shows the empty state when there are no projects', async () => {
    mockFetch(() => ({ status: 200, body: { projects: [] } }));
    const wrapper = mountView();
    await flushPromises();
    expect(wrapper.text()).toContain('No projects yet');
  });

  it('shows an error state with retry', async () => {
    let fail = true;
    mockFetch(() =>
      fail
        ? { status: 500, body: { error: { code: 'INTERNAL_ERROR', message: 'Server down' } } }
        : { status: 200, body: { projects: [project()] } },
    );
    const wrapper = mountView();
    await flushPromises();
    expect(wrapper.find('[role=alert]').text()).toContain('Server down');
    fail = false;
    await wrapper.find('[role=alert] button').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('.project-card')).toHaveLength(1);
  });

  it('requests archived projects when the toggle is switched', async () => {
    const spy = mockFetch(() => ({ status: 200, body: { projects: [] } }));
    const wrapper = mountView();
    await flushPromises();
    await wrapper.find('input[type=checkbox]').setValue(true);
    await flushPromises();
    expect(String(spy.mock.calls.at(-1)?.[0])).toContain('archived=true');
    expect(wrapper.text()).toContain('No archived projects');
  });
});
