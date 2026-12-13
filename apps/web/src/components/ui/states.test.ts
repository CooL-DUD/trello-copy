import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import EmptyState from './EmptyState.vue';
import ErrorState from './ErrorState.vue';
import LoadingState from './LoadingState.vue';

describe('UI state components', () => {
  it('LoadingState is announced as status', () => {
    const w = mount(LoadingState, { props: { label: 'Loading board…' } });
    expect(w.attributes('role')).toBe('status');
    expect(w.text()).toContain('Loading board…');
  });

  it('ErrorState is an alert and emits retry', async () => {
    const w = mount(ErrorState, { props: { message: 'Boom' } });
    expect(w.attributes('role')).toBe('alert');
    await w.find('button').trigger('click');
    expect(w.emitted('retry')).toHaveLength(1);
  });

  it('EmptyState renders title, description and slot', () => {
    const w = mount(EmptyState, {
      props: { title: 'No projects', description: 'Create one' },
      slots: { default: '<button>New</button>' },
    });
    expect(w.text()).toContain('No projects');
    expect(w.text()).toContain('Create one');
    expect(w.find('button').text()).toBe('New');
  });
});
