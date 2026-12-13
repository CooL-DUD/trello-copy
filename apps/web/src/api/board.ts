import { api } from './client';
import type {
  Activity,
  Board,
  BoardFilters,
  Column,
  Comment,
  Label,
  Priority,
  TaskDetail,
  TaskSummary,
} from './types';

const p = (projectId: string) => `/projects/${projectId}`;

export interface TaskInput {
  title?: string;
  description?: string;
  assigneeId?: string | null;
  dueDate?: string | null;
  priority?: Priority;
  labelIds?: string[];
}

export const boardApi = {
  board: (projectId: string, filters: BoardFilters = {}) =>
    api.get<{ board: Board }>(`${p(projectId)}/board`, {
      ...filters,
      overdue: filters.overdue ? 'true' : undefined,
    }),
  columnTasks: (projectId: string, columnId: string, offset: number, filters: BoardFilters = {}) =>
    api.get<{ tasks: TaskSummary[] }>(`${p(projectId)}/columns/${columnId}/tasks`, {
      ...filters,
      overdue: filters.overdue ? 'true' : undefined,
      offset,
    }),
  activity: (projectId: string, taskId: string) =>
    api.get<{ activity: Activity[] }>(`${p(projectId)}/tasks/${taskId}/activity`),

  createColumn: (projectId: string, title: string) =>
    api.post<{ column: Column }>(`${p(projectId)}/columns`, { title }),
  updateColumn: (projectId: string, columnId: string, data: { title?: string; isDone?: boolean }) =>
    api.patch<{ column: Column }>(`${p(projectId)}/columns/${columnId}`, data),
  moveColumn: (projectId: string, columnId: string, position: number) =>
    api.post<{ columns: Column[] }>(`${p(projectId)}/columns/${columnId}/move`, { position }),
  deleteColumn: (projectId: string, columnId: string, force = false) =>
    api.delete(`${p(projectId)}/columns/${columnId}`, { force: force ? 'true' : undefined }),

  createLabel: (projectId: string, name: string, color: string) =>
    api.post<{ label: Label }>(`${p(projectId)}/labels`, { name, color }),

  getTask: (projectId: string, taskId: string) =>
    api.get<{ task: TaskDetail }>(`${p(projectId)}/tasks/${taskId}`),
  createTask: (projectId: string, columnId: string, data: TaskInput & { title: string }) =>
    api.post<{ task: TaskDetail }>(`${p(projectId)}/tasks`, { columnId, ...data }),
  updateTask: (projectId: string, taskId: string, version: number, data: TaskInput) =>
    api.patch<{ task: TaskDetail }>(`${p(projectId)}/tasks/${taskId}`, { version, ...data }),
  moveTask: (
    projectId: string,
    taskId: string,
    columnId: string,
    position: number,
    version: number,
  ) =>
    api.post<{ task: TaskDetail }>(`${p(projectId)}/tasks/${taskId}/move`, {
      columnId,
      position,
      version,
    }),
  deleteTask: (projectId: string, taskId: string, version?: number) =>
    api.delete(`${p(projectId)}/tasks/${taskId}`, { version }),

  comments: (projectId: string, taskId: string) =>
    api.get<{ comments: Comment[] }>(`${p(projectId)}/tasks/${taskId}/comments`),
  addComment: (projectId: string, taskId: string, body: string) =>
    api.post<{ comment: Comment }>(`${p(projectId)}/tasks/${taskId}/comments`, { body }),
  editComment: (projectId: string, taskId: string, commentId: string, body: string) =>
    api.patch<{ comment: Comment }>(`${p(projectId)}/tasks/${taskId}/comments/${commentId}`, {
      body,
    }),
  deleteComment: (projectId: string, taskId: string, commentId: string) =>
    api.delete(`${p(projectId)}/tasks/${taskId}/comments/${commentId}`),
};
