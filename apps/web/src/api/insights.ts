import { api } from './client';
import type { MyTask, Page, Priority, ProjectStats } from './types';

export interface MyTasksQuery {
  page?: number;
  pageSize?: number;
  status?: 'open' | 'done' | 'all';
  sort?: 'dueDate' | 'priority' | 'updatedAt';
  q?: string;
  priority?: Priority;
}

export const insightsApi = {
  stats: (projectId: string) => api.get<{ stats: ProjectStats }>(`/projects/${projectId}/stats`),
  myTasks: (query: MyTasksQuery) => api.get<Page<MyTask>>('/me/tasks', { ...query }),
};
