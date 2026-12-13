import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';
import { router } from '@/router';
import { useBoardStore } from '@/stores/board';
import TaskCard from './TaskCard.vue';

const base = {
  id: 't1',
  projectId: 'p1',
  columnId: 'c1',
  title: 'Fix login',
  position: 0,
  priority: 'HIGH' as const,
  dueDate: '2020-01-05T00:00:00Z',
  isOverdue: true,
  completedAt: null,
  assignee: { id: 'u1', name: 'Max Member' },
  labelIds: ['l1'],
  commentCount: 2,
  version: 1,
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('TaskCard', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useBoardStore().labels = [{ id: 'l1', name: 'bug', color: '#ef4444' }];
  });

  it('renders title, label, priority, assignee initials and highlights overdue tasks', () => {
    const w = mount(TaskCard, {
      props: { task: base, projectId: 'p1' },
      global: { plugins: [router] },
    });
    expect(w.text()).toContain('Fix login');
    expect(w.find('.label-chip').text()).toBe('bug');
    expect(w.find('.prio--high').exists()).toBe(true);
    expect(w.find('.task-card__assignee').text()).toBe('MM');
    expect(w.classes()).toContain('task-card--overdue');
    expect(w.attributes('aria-label')).toContain('overdue');
    expect(w.attributes('href')).toBe('/projects/p1/tasks/t1');
  });

  it('does not mark tasks without due date as overdue', () => {
    const w = mount(TaskCard, {
      props: { task: { ...base, dueDate: null, isOverdue: false }, projectId: 'p1' },
      global: { plugins: [router] },
    });
    expect(w.classes()).not.toContain('task-card--overdue');
    expect(w.find('.due').exists()).toBe(false);
  });
});
