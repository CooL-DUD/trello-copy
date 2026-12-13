import { prisma } from '../../db/client.js';
import { taskSummaryInclude, toTaskSummary } from './board.mappers.js';

/** Whole board in one round-trip: ordered columns with ordered task summaries, plus labels. */
export async function getBoard(projectId: string) {
  const [columns, labels] = await Promise.all([
    prisma.column.findMany({
      where: { projectId },
      orderBy: { position: 'asc' },
      include: { tasks: { orderBy: { position: 'asc' }, include: taskSummaryInclude } },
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
