import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from '@/router';
import { mockFetch } from '@/test/fetch-mock';
import LoginView from './LoginView.vue';

describe('LoginView', () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => vi.unstubAllGlobals());

  it('shows the API error message for wrong credentials', async () => {
    mockFetch(() => ({
      status: 401,
      body: { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } },
    }));
    const wrapper = mount(LoginView, { global: { plugins: [router] } });
    await wrapper.find('input[type=email]').setValue('a@b.co');
    await wrapper.find('input[type=password]').setValue('wrong');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(wrapper.find('[role=alert]').text()).toBe('Invalid email or password');
  });

  it('has labelled inputs (accessibility)', () => {
    const wrapper = mount(LoginView, { global: { plugins: [router] } });
    const labels = wrapper.findAll('label').map((l) => l.text());
    expect(labels).toEqual(expect.arrayContaining(['Email', 'Password']));
  });
});
