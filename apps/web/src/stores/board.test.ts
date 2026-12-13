import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardColumn, TaskSummary } from '@/api/types';
import { mockFetch } from '@/test/fetch-mock';
import { useBoardStore } from './board';

const task = (id: string, columnId: string, position: number): TaskSummary => ({
  id,
  projectId: 'p',
  columnId,
  title: id,
  position,
  priority: 'MEDIUM',
  dueDate: null,
  isOverdue: false,
  completedAt: null,
  assignee: null,
  labelIds: [],
  commentCount: 0,
  version: 1,
  updatedAt: '2026-01-01T00:00:00Z',
});

function seed() {
  const store = useBoardStore();
  store.projectId = 'p';
  store.columns = [
    {
      id: 'c1',
      title: 'To Do',
      position: 0,
      isDone: false,
      tasks: [task('a', 'c1', 0), task('b', 'c1', 1)],
    },
    { id: 'c2', title: 'Doing', position: 1, isDone: false, tasks: [task('x', 'c2', 0)] },
  ] as BoardColumn[];
  return store;
}

const titles = (store: ReturnType<typeof useBoardStore>) =>
  store.columns.map((c) => c.tasks.map((t) => t.id));

describe('board store (optimistic UI)', () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => vi.unstubAllGlobals());

  it('moves a task immediately and keeps it there when the API succeeds', async () => {
    mockFetch(() => ({ status: 200, body: { task: { ...task('a', 'c2', 0), version: 2 } } }));
    const store = seed();
    const promise = store.moveTask('a', 'c2', 0);
    expect(titles(store)).toEqual([['b'], ['a', 'x']]); // optimistic
    await promise;
    expect(titles(store)).toEqual([['b'], ['a', 'x']]);
    expect(store.findTask('a')?.task.version).toBe(2);
  });

  it('rolls the move back when the API fails', async () => {
    mockFetch(() => ({ status: 403, body: { error: { code: 'FORBIDDEN', message: 'no' } } }));
    const store = seed();
    await expect(store.moveTask('a', 'c2', 1)).rejects.toMatchObject({ status: 403 });
    expect(titles(store)).toEqual([['a', 'b'], ['x']]);
  });

  it('rolls back and reloads the board on a 409 version conflict', async () => {
    const spy = mockFetch((url) =>
      url.includes('/move')
        ? { status: 409, body: { error: { code: 'VERSION_CONFLICT', message: 'changed' } } }
        : url.includes('/members')
          ? { status: 200, body: { members: [] } }
          : { status: 200, body: { board: { columns: [], labels: [] } } },
    );
    const store = seed();
    await expect(store.moveTask('b', 'c1', 0)).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    await vi.waitFor(() =>
      expect(spy.mock.calls.some(([u]) => String(u).includes('/board'))).toBe(true),
    );
  });

  it('restores the task fields when an update fails', async () => {
    mockFetch(() => ({
      status: 409,
      body: { error: { code: 'VERSION_CONFLICT', message: 'changed' } },
    }));
    const store = seed();
    await expect(store.updateTask('a', 1, { title: 'new' }, { title: 'new' })).rejects.toBeTruthy();
    expect(store.findTask('a')?.task.title).toBe('a');
  });

  it('ignores stale task events with an older version', () => {
    const store = seed();
    store.findTask('a')!.task.version = 5;
    store.upsertTask({ ...task('a', 'c2', 0), version: 3 });
    expect(titles(store)).toEqual([['a', 'b'], ['x']]);
  });
});
