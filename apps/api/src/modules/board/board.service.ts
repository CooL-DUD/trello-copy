import { prisma } from '../../db/client.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { taskSummaryInclude, toTaskSummary } from './board.mappers.js';
import type { BoardFilters } from './board.schemas.js';

/** Translates board filters into a Prisma `where` for tasks. */
export function buildTaskFilter(
  filters: Partial<BoardFilters> = {},
  now = new Date(),
): Prisma.TaskWhereInput {
  const where: Prisma.TaskWhereInput = {};
  if (filters.q) {
    where.OR = [
      { title: { contains: filters.q, mode: 'insensitive' } },
      { description: { contains: filters.q, mode: 'insensitive' } },
    ];
  }
  if (filters.assigneeId)
    where.assigneeId = filters.assigneeId === 'unassigned' ? null : filters.assigneeId;
  if (filters.labelId) where.labels = { some: { labelId: filters.labelId } };
  if (filters.priority) where.priority = filters.priority;
  if (filters.overdue === true) {
    where.dueDate = { lt: now };
    where.completedAt = null;
  }
  return where;
}

/**
 * Whole board in one round-trip: ordered columns with ordered (optionally filtered)
 * task summaries, plus labels. Columns are always returned, even if no task matches.
 */
export async function getBoard(projectId: string, filters: Partial<BoardFilters> = {}) {
  const taskWhere = buildTaskFilter(filters);
  const [columns, labels] = await Promise.all([
    prisma.column.findMany({
      where: { projectId },
      orderBy: { position: 'asc' },
      include: {
        tasks: { where: taskWhere, orderBy: { position: 'asc' }, include: taskSummaryInclude },
      },
    }),
    prisma.label.findMany({ where: { projectId }, orderBy: { name: 'asc' } }),
  ]);
  return {
    columns: columns.map((c) => ({
      id: c.id,
      title: c.title,
      position: c.position,
      isDone: c.isDone,
      tasks: c.tasks.map(toTaskSummary),
    })),
    labels: labels.map((l) => ({ id: l.id, name: l.name, color: l.color })),
  };
}

export async function getActivity(projectId: string, taskId?: string, limit = 50) {
  const rows = await prisma.activityLog.findMany({
    where: { projectId, ...(taskId ? { taskId } : {}) },
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: { actor: { select: { id: true, name: true } } },
  });
  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    payload: r.payload,
    createdAt: r.createdAt.toISOString(),
    actor: r.actor,
    taskId: r.taskId,
  }));
}
