import type { Prisma } from '../../generated/prisma/client.js';

export const taskSummaryInclude = {
  assignee: { select: { id: true, name: true } },
  labels: { select: { labelId: true } },
  _count: { select: { comments: true } },
} as const;

export const taskDetailInclude = {
  ...taskSummaryInclude,
  createdBy: { select: { id: true, name: true } },
} as const;

type TaskSummaryRow = Prisma.TaskGetPayload<{ include: typeof taskSummaryInclude }>;
type TaskDetailRow = Prisma.TaskGetPayload<{ include: typeof taskDetailInclude }>;

export function isOverdue(
  dueDate: Date | null,
  completedAt: Date | null,
  now = new Date(),
): boolean {
  return dueDate !== null && completedAt === null && dueDate.getTime() < now.getTime();
}

export function toTaskSummary(t: TaskSummaryRow) {
  return {
    id: t.id,
    projectId: t.projectId,
    columnId: t.columnId,
    title: t.title,
    position: t.position,
    priority: t.priority,
    dueDate: t.dueDate?.toISOString() ?? null,
    isOverdue: isOverdue(t.dueDate, t.completedAt),
    completedAt: t.completedAt?.toISOString() ?? null,
    assignee: t.assignee,
    labelIds: t.labels.map((l) => l.labelId),
    commentCount: t._count.comments,
    version: t.version,
    updatedAt: t.updatedAt.toISOString(),
  };
}

export function toTaskDetail(t: TaskDetailRow) {
  return {
    ...toTaskSummary(t),
    description: t.description,
    createdBy: t.createdBy,
    createdAt: t.createdAt.toISOString(),
  };
}

export type TaskSummaryDto = ReturnType<typeof toTaskSummary>;
export type TaskDetailDto = ReturnType<typeof toTaskDetail>;
