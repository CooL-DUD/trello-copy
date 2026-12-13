// DTOs returned by the API (mirror apps/api Zod response schemas).

export type ProjectRole = 'OWNER' | 'MEMBER' | 'VIEWER';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH';
export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REVOKED';

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface UserRef {
  id: string;
  name: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  myRole: ProjectRole;
  memberCount: number;
  taskCount: number;
}

export interface Member {
  userId: string;
  name: string;
  email: string;
  role: ProjectRole;
  joinedAt: string;
}

export interface Invitation {
  id: string;
  role: ProjectRole;
  status: InvitationStatus;
  createdAt: string;
  respondedAt: string | null;
  project: { id: string; name: string };
  invitee: UserRef & { email: string };
  inviter: UserRef & { email: string };
}

export interface Label {
  id: string;
  name: string;
  color: string;
}

export interface TaskSummary {
  id: string;
  projectId: string;
  columnId: string;
  title: string;
  position: number;
  priority: Priority;
  dueDate: string | null;
  isOverdue: boolean;
  completedAt: string | null;
  assignee: UserRef | null;
  labelIds: string[];
  commentCount: number;
  version: number;
  updatedAt: string;
}

export interface TaskDetail extends TaskSummary {
  description: string;
  createdBy: UserRef;
  createdAt: string;
}

export interface Column {
  id: string;
  title: string;
  position: number;
  isDone: boolean;
}

export interface BoardColumn extends Column {
  /** Matching tasks in the column (the board returns only the first page). */
  taskCount?: number;
  tasks: TaskSummary[];
}

export interface Board {
  columns: BoardColumn[];
  labels: Label[];
}

export interface Comment {
  id: string;
  taskId: string;
  body: string;
  author: UserRef;
  createdAt: string;
  updatedAt: string;
  edited: boolean;
}

export interface Activity {
  id: string;
  action: string;
  payload: Record<string, unknown>;
  createdAt: string;
  actor: UserRef;
  taskId: string | null;
}

export interface MyTask extends TaskSummary {
  project: { id: string; name: string };
  column: { id: string; title: string };
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ProjectStats {
  totals: { total: number; open: number; done: number; overdue: number; completedLastWeek: number };
  byStatus: { columnId: string; title: string; isDone: boolean; count: number }[];
  byAssignee: { assignee: UserRef | null; total: number; open: number; overdue: number }[];
  byPriority: { priority: Priority; count: number }[];
  completedPerDay: { date: string; count: number }[];
  overdueTasks: { id: string; title: string; dueDate: string; assignee: UserRef | null }[];
}

export interface BoardFilters {
  q?: string;
  assigneeId?: string;
  labelId?: string;
  priority?: Priority;
  overdue?: boolean;
}
