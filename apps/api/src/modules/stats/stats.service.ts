import { prisma } from '../../db/client.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Project statistics, aggregated in PostgreSQL (GROUP BY / COUNT FILTER) — the API never
 * loads all tasks into memory.
 */
export async function getProjectStats(projectId: string, now = new Date()) {
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);

  const [byColumn, byAssignee, byPriority, totals, completedPerDay] = await Promise.all([
    prisma.$queryRaw<{ columnId: string; title: string; isDone: boolean; count: bigint }[]>`
      SELECT c.id AS "columnId", c.title, c.is_done AS "isDone", COUNT(t.id) AS count
      FROM columns c
      LEFT JOIN tasks t ON t.column_id = c.id
      WHERE c.project_id = ${projectId}::uuid
      GROUP BY c.id
      ORDER BY c.position`,
    prisma.$queryRaw<
      { userId: string | null; name: string | null; total: bigint; open: bigint; overdue: bigint }[]
    >`
      SELECT u.id AS "userId", u.name,
             COUNT(*) AS total,
             COUNT(*) FILTER (WHERE t.completed_at IS NULL) AS open,
             COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.due_date < ${now}) AS overdue
      FROM tasks t
      LEFT JOIN users u ON u.id = t.assignee_id
      WHERE t.project_id = ${projectId}::uuid
      GROUP BY u.id, u.name
      ORDER BY total DESC, u.name NULLS LAST`,
    prisma.task.groupBy({
      by: ['priority'],
      where: { projectId },
      _count: { _all: true },
    }),
    prisma.$queryRaw<
      { total: bigint; open: bigint; done: bigint; overdue: bigint; completedLastWeek: bigint }[]
    >`
      SELECT COUNT(*) AS total,
             COUNT(*) FILTER (WHERE completed_at IS NULL) AS open,
             COUNT(*) FILTER (WHERE completed_at IS NOT NULL) AS done,
             COUNT(*) FILTER (WHERE completed_at IS NULL AND due_date < ${now}) AS overdue,
             COUNT(*) FILTER (WHERE completed_at >= ${weekAgo}) AS "completedLastWeek"
      FROM tasks WHERE project_id = ${projectId}::uuid`,
    prisma.$queryRaw<{ day: Date; count: bigint }[]>`
      SELECT date_trunc('day', completed_at) AS day, COUNT(*) AS count
      FROM tasks
      WHERE project_id = ${projectId}::uuid AND completed_at >= ${weekAgo}
      GROUP BY 1 ORDER BY 1`,
  ]);

  const overdueTasks = await prisma.task.findMany({
    where: { projectId, completedAt: null, dueDate: { lt: now } },
    orderBy: { dueDate: 'asc' },
    take: 10,
    select: {
      id: true,
      title: true,
      dueDate: true,
      assignee: { select: { id: true, name: true } },
    },
  });

  // Fill the last 7 days with zeros so charts have a continuous axis.
  const perDay = new Map(
    completedPerDay.map((r) => [r.day.toISOString().slice(0, 10), Number(r.count)]),
  );
  const lastSevenDays = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(now.getTime() - (6 - i) * DAY_MS).toISOString().slice(0, 10);
    return { date: day, count: perDay.get(day) ?? 0 };
  });

  const t = totals[0];
  return {
    totals: {
      total: Number(t?.total ?? 0),
      open: Number(t?.open ?? 0),
      done: Number(t?.done ?? 0),
      overdue: Number(t?.overdue ?? 0),
      completedLastWeek: Number(t?.completedLastWeek ?? 0),
    },
    byStatus: byColumn.map((c) => ({
      columnId: c.columnId,
      title: c.title,
      isDone: c.isDone,
      count: Number(c.count),
    })),
    byAssignee: byAssignee.map((a) => ({
      assignee: a.userId ? { id: a.userId, name: a.name ?? '' } : null,
      total: Number(a.total),
      open: Number(a.open),
      overdue: Number(a.overdue),
    })),
    byPriority: (['HIGH', 'MEDIUM', 'LOW'] as const).map((priority) => ({
      priority,
      count: byPriority.find((p) => p.priority === priority)?._count._all ?? 0,
    })),
    completedPerDay: lastSevenDays,
    overdueTasks: overdueTasks.map((o) => ({ ...o, dueDate: o.dueDate!.toISOString() })),
  };
}
