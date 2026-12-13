import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { boardApi, type TaskInput } from '@/api/board';
import { ApiError } from '@/api/client';
import { projectsApi } from '@/api/projects';
import type {
  BoardColumn,
  BoardFilters,
  Comment,
  Label,
  Member,
  TaskDetail,
  TaskSummary,
} from '@/api/types';

const toSummary = (t: TaskDetail | TaskSummary): TaskSummary => ({
  id: t.id,
  projectId: t.projectId,
  columnId: t.columnId,
  title: t.title,
  position: t.position,
  priority: t.priority,
  dueDate: t.dueDate,
  isOverdue: t.isOverdue,
  completedAt: t.completedAt,
  assignee: t.assignee,
  labelIds: t.labelIds,
  commentCount: t.commentCount,
  version: t.version,
  updatedAt: t.updatedAt,
});

const reindex = (column: BoardColumn) => column.tasks.forEach((t, i) => (t.position = i));

/**
 * Board state with optimistic updates: the UI changes immediately, the request runs in
 * the background, and on failure the previous snapshot is restored. A 409 version
 * conflict is surfaced to the caller so the UI can offer to reload.
 */
export const useBoardStore = defineStore('board', () => {
  const projectId = ref<string | null>(null);
  const columns = ref<BoardColumn[]>([]);
  const labels = ref<Label[]>([]);
  const members = ref<Member[]>([]);
  const filters = ref<BoardFilters>({});
  const loading = ref(false);
  const error = ref<string | null>(null);
  const lastSyncedAt = ref<string | null>(null);
  /** Last comment change made by someone else (consumed by an open task modal). */
  const remoteComment = ref<{ comment: Comment; deleted: boolean } | null>(null);

  const hasFilters = computed(() =>
    Object.values(filters.value).some((v) => v !== undefined && v !== '' && v !== false),
  );
  const labelById = computed(() => new Map(labels.value.map((l) => [l.id, l])));

  function snapshot() {
    return JSON.parse(JSON.stringify(columns.value)) as BoardColumn[];
  }

  function findTask(taskId: string) {
    for (const column of columns.value) {
      const index = column.tasks.findIndex((t) => t.id === taskId);
      if (index !== -1) return { column, index, task: column.tasks[index]! };
    }
    return null;
  }

  async function load(id: string, options: { silent?: boolean } = {}) {
    if (projectId.value !== id) {
      columns.value = [];
      filters.value = {};
    }
    projectId.value = id;
    if (!options.silent) loading.value = true;
    error.value = null;
    try {
      const [boardRes, membersRes] = await Promise.all([
        boardApi.board(id, filters.value),
        projectsApi.members(id),
      ]);
      if (projectId.value !== id) return;
      columns.value = boardRes.board.columns;
      labels.value = boardRes.board.labels;
      members.value = membersRes.members;
      lastSyncedAt.value = new Date().toISOString();
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Failed to load board';
    } finally {
      loading.value = false;
    }
  }

  const reload = () =>
    projectId.value ? load(projectId.value, { silent: true }) : Promise.resolve();

  async function setFilters(next: BoardFilters) {
    filters.value = next;
    await reload();
  }

  // ---------- tasks ----------
  async function createTask(columnId: string, data: TaskInput & { title: string }) {
    const { task } = await boardApi.createTask(projectId.value!, columnId, data);
    upsertTask(toSummary(task));
    return task;
  }

  /** Optimistic update of task fields; rolls back on error. */
  async function updateTask(
    taskId: string,
    version: number,
    data: TaskInput,
    preview: Partial<TaskSummary> = {},
  ) {
    const before = snapshot();
    const found = findTask(taskId);
    if (found) Object.assign(found.task, preview);
    try {
      const { task } = await boardApi.updateTask(projectId.value!, taskId, version, data);
      upsertTask(toSummary(task));
      return task;
    } catch (err) {
      columns.value = before;
      throw err;
    }
  }

  /**
   * Optimistic move. `columns` may already reflect the drop (vue-draggable-plus mutates the
   * arrays); `before` is the snapshot taken before the drag so it can be restored.
   */
  async function moveTask(
    taskId: string,
    toColumnId: string,
    toIndex: number,
    before = snapshot(),
  ) {
    const found = findTask(taskId);
    if (!found) return;
    const version = found.task.version;
    const target = columns.value.find((c) => c.id === toColumnId);
    if (!target) return;
    if (found.column.id !== toColumnId || found.index !== toIndex) {
      found.column.tasks.splice(found.index, 1);
      target.tasks.splice(Math.min(toIndex, target.tasks.length), 0, found.task);
    }
    found.task.columnId = toColumnId;
    columns.value.forEach(reindex);

    try {
      const { task } = await boardApi.moveTask(
        projectId.value!,
        taskId,
        toColumnId,
        toIndex,
        version,
      );
      upsertTask(toSummary(task));
    } catch (err) {
      columns.value = before;
      if (err instanceof ApiError && err.isVersionConflict) void reload();
      throw err;
    }
  }

  async function deleteTask(taskId: string) {
    const before = snapshot();
    removeTask(taskId);
    try {
      await boardApi.deleteTask(projectId.value!, taskId);
    } catch (err) {
      columns.value = before;
      throw err;
    }
  }

  // ---------- columns ----------
  async function addColumn(title: string) {
    const { column } = await boardApi.createColumn(projectId.value!, title);
    if (!columns.value.some((c) => c.id === column.id))
      columns.value.push({ ...column, tasks: [] });
  }

  async function renameColumn(columnId: string, title: string) {
    const column = columns.value.find((c) => c.id === columnId);
    const previous = column?.title;
    if (column) column.title = title;
    try {
      await boardApi.updateColumn(projectId.value!, columnId, { title });
    } catch (err) {
      if (column && previous !== undefined) column.title = previous;
      throw err;
    }
  }

  async function moveColumn(columnId: string, toIndex: number, before = snapshot()) {
    const from = columns.value.findIndex((c) => c.id === columnId);
    if (from !== -1 && from !== toIndex) {
      const [moved] = columns.value.splice(from, 1);
      columns.value.splice(toIndex, 0, moved!);
    }
    columns.value.forEach((c, i) => (c.position = i));
    try {
      await boardApi.moveColumn(projectId.value!, columnId, toIndex);
    } catch (err) {
      columns.value = before;
      throw err;
    }
  }

  async function deleteColumn(columnId: string, force: boolean) {
    await boardApi.deleteColumn(projectId.value!, columnId, force);
    removeColumn(columnId);
  }

  /** Loads the next page of a column that has more tasks than the board returned. */
  async function loadMore(columnId: string) {
    const column = columns.value.find((c) => c.id === columnId);
    if (!column) return;
    const { tasks } = await boardApi.columnTasks(
      projectId.value!,
      columnId,
      column.tasks.length,
      filters.value,
    );
    const known = new Set(column.tasks.map((t) => t.id));
    column.tasks.push(...tasks.filter((t) => !known.has(t.id)));
  }

  async function addLabel(name: string, color: string) {
    const { label } = await boardApi.createLabel(projectId.value!, name, color);
    if (!labels.value.some((l) => l.id === label.id)) labels.value.push(label);
    return label;
  }

  // ---------- local mutations (also used by realtime events) ----------
  function upsertTask(task: TaskSummary) {
    const existing = findTask(task.id);
    if (existing && existing.task.version > task.version) return; // stale event
    if (existing) existing.column.tasks.splice(existing.index, 1);
    const target = columns.value.find((c) => c.id === task.columnId);
    if (!target) return;
    if (hasFilters.value && !existing) return; // may not match the filters; next reload decides
    target.tasks.splice(Math.min(task.position, target.tasks.length), 0, task);
    columns.value.forEach(reindex);
  }

  function removeTask(taskId: string) {
    const found = findTask(taskId);
    if (!found) return;
    found.column.tasks.splice(found.index, 1);
    reindex(found.column);
  }

  function upsertColumn(column: Omit<BoardColumn, 'tasks'>) {
    const existing = columns.value.find((c) => c.id === column.id);
    if (existing) Object.assign(existing, column);
    else columns.value.push({ ...column, tasks: [] });
    columns.value.sort((a, b) => a.position - b.position);
  }

  function removeColumn(columnId: string) {
    columns.value = columns.value.filter((c) => c.id !== columnId);
    columns.value.forEach((c, i) => (c.position = i));
  }

  function reset() {
    projectId.value = null;
    columns.value = [];
    labels.value = [];
    members.value = [];
    filters.value = {};
  }

  return {
    projectId,
    columns,
    labels,
    members,
    filters,
    loading,
    error,
    lastSyncedAt,
    remoteComment,
    hasFilters,
    labelById,
    snapshot,
    findTask,
    load,
    reload,
    setFilters,
    createTask,
    updateTask,
    moveTask,
    deleteTask,
    addColumn,
    renameColumn,
    moveColumn,
    deleteColumn,
    addLabel,
    loadMore,
    upsertTask,
    removeTask,
    upsertColumn,
    removeColumn,
    reset,
  };
});
