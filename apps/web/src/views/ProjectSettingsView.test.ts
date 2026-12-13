import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from '@/router';
import { invitation, member, project } from '@/test/fixtures';
import { mockFetch } from '@/test/fetch-mock';
import ProjectSettingsView from './ProjectSettingsView.vue';

function api(role: 'OWNER' | 'VIEWER') {
  return mockFetch((url, init) => {
    if (url.includes('/invitations') && init.method === 'POST') {
      return {
        status: 404,
        body: { error: { code: 'NOT_FOUND', message: 'No registered user with this email' } },
      };
    }
    if (url.includes('/invitations')) return { status: 200, body: { invitations: [invitation()] } };
    if (url.includes('/members'))
      return {
        status: 200,
        body: { members: [member(), member({ userId: 'u2', name: 'Bob', role: 'MEMBER' })] },
      };
    return { status: 200, body: { project: project({ myRole: role }) } };
  });
}

const mountView = () =>
  mount(ProjectSettingsView, {
    props: { projectId: project().id },
    global: { plugins: [router] },
    attachTo: document.body,
  });

describe('ProjectSettingsView', () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('owner sees settings, role selectors, invite form and pending invitations', async () => {
    api('OWNER');
    const wrapper = mountView();
    await flushPromises();
    expect(wrapper.text()).toContain('General');
    expect(wrapper.findAll('select[aria-label^="Role of"]')).toHaveLength(2);
    expect(wrapper.text()).toContain('Pending invitations');
    expect(wrapper.text()).toContain('bob@test.dev');
  });

  it('viewer sees members read-only, without settings or invitations', async () => {
    api('VIEWER');
    const wrapper = mountView();
    await flushPromises();
    expect(wrapper.text()).not.toContain('General');
    expect(wrapper.text()).not.toContain('Invite people');
    expect(wrapper.findAll('select[aria-label^="Role of"]')).toHaveLength(0);
    expect(wrapper.text()).toContain('Bob');
  });

  it('shows a clear message when inviting an unknown email', async () => {
    api('OWNER');
    const wrapper = mountView();
    await flushPromises();
    await wrapper.find('input[type=email]').setValue('ghost@test.dev');
    await wrapper.find('form.form--inline').trigger('submit');
    await flushPromises();
    expect(wrapper.text()).toContain('No registered user with this email');
  });
});
