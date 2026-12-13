import { prisma } from '../../db/client.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { taskSummaryInclude, toTaskSummary } from '../board/board.mappers.js';
import type { MyTasksParams } from './my-tasks.schemas.js';

/** Tasks assigned to the user across all active projects they belong to, paginated. */
export async function listMyTasks(userId: string, params: MyTasksParams) {
  const where: Prisma.TaskWhereInput = {
    assigneeId: userId,
    // Membership check: a task of a project the user has left must not show up.
    project: { archivedAt: null, members: { some: { userId } } },
    ...(params.status === 'open' ? { completedAt: null } : {}),
    ...(params.status === 'done' ? { completedAt: { not: null } } : {}),
    ...(params.priority ? { priority: params.priority } : {}),
    ...(params.q ? { title: { contains: params.q, mode: 'insensitive' as const } } : {}),
  };

  const orderBy: Prisma.TaskOrderByWithRelationInput[] =
    params.sort === 'dueDate'
      ? [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }]
      : params.sort === 'priority'
        ? [{ priority: 'desc' }, { dueDate: { sort: 'asc', nulls: 'last' } }]
        : [{ updatedAt: 'desc' }];

  const [total, rows] = await prisma.$transaction([
    prisma.task.count({ where }),
    prisma.task.findMany({
      where,
      orderBy: [...orderBy, { id: 'asc' }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        ...taskSummaryInclude,
        project: { select: { id: true, name: true } },
        column: { select: { id: true, title: true } },
      },
    }),
  ]);

  return {
    items: rows.map((t) => ({ ...toTaskSummary(t), project: t.project, column: t.column })),
    page: params.page,
    pageSize: params.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / params.pageSize)),
  };
}
