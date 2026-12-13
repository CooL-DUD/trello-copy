import { prisma } from '../../db/client.js';
import { logActivity } from '../../lib/activity.js';
import { conflict, notFound } from '../../lib/errors.js';
import { publish } from '../../lib/events.js';
import { clamp, lockProject } from './board.locks.js';

type ColumnDto = { id: string; title: string; position: number; isDone: boolean };
const toDto = (c: ColumnDto): ColumnDto => ({
  id: c.id,
  title: c.title,
  position: c.position,
  isDone: c.isDone,
});

export async function createColumn(
  projectId: string,
  actorId: string,
  input: { title: string; isDone: boolean },
) {
  const column = await prisma.$transaction(async (tx) => {
    await lockProject(tx, projectId);
    const position = await tx.column.count({ where: { projectId } });
    const created = await tx.column.create({ data: { projectId, ...input, position } });
    await logActivity(tx, {
      projectId,
      actorId,
      action: 'column.created',
      payload: { title: created.title },
    });
    return created;
  });
  const dto = toDto(column);
  publish({ room: { projectId }, event: 'column:created', data: dto, actorId });
  return dto;
}

export async function updateColumn(
  projectId: string,
  actorId: string,
  columnId: string,
  input: { title?: string; isDone?: boolean },
) {
  const column = await prisma.$transaction(async (tx) => {
    const existing = await tx.column.findFirst({ where: { id: columnId, projectId } });
    if (!existing) throw notFound('Column not found');
    const updated = await tx.column.update({ where: { id: columnId }, data: input });
    if (input.isDone !== undefined && input.isDone !== existing.isDone) {
      // Keep statistics consistent: tasks in a done column are completed.
      await tx.task.updateMany({
        where: { columnId },
        data: { completedAt: input.isDone ? new Date() : null, version: { increment: 1 } },
      });
    }
    await logActivity(tx, { projectId, actorId, action: 'column.updated', payload: input });
    return updated;
  });
  const dto = toDto(column);
  publish({ room: { projectId }, event: 'column:updated', data: dto, actorId });
  return dto;
}

export async function moveColumn(
  projectId: string,
  actorId: string,
  columnId: string,
  position: number,
) {
  const columns = await prisma.$transaction(async (tx) => {
    await lockProject(tx, projectId);
    const ordered = await tx.column.findMany({
      where: { projectId },
      orderBy: { position: 'asc' },
    });
    const from = ordered.findIndex((c) => c.id === columnId);
    if (from === -1) throw notFound('Column not found');
    const to = clamp(position, 0, ordered.length - 1);
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved!);
    // Dense renumbering; only rows whose position changed are written.
    for (const [index, column] of ordered.entries()) {
      if (column.position !== index) {
        await tx.column.update({ where: { id: column.id }, data: { position: index } });
      }
    }
    await logActivity(tx, {
      projectId,
      actorId,
      action: 'column.moved',
      payload: { columnId, from, to },
    });
    return ordered.map((c, index) => toDto({ ...c, position: index }));
  });
  publish({ room: { projectId }, event: 'column:moved', data: { columnId, columns }, actorId });
  return columns;
}

export async function deleteColumn(
  projectId: string,
  actorId: string,
  columnId: string,
  force: boolean,
) {
  await prisma.$transaction(async (tx) => {
    await lockProject(tx, projectId);
    const column = await tx.column.findFirst({
      where: { id: columnId, projectId },
      include: { _count: { select: { tasks: true } } },
    });
    if (!column) throw notFound('Column not found');
    if (column._count.tasks > 0 && !force) {
      throw conflict('Column is not empty; pass force=true to delete it with its tasks', {
        taskCount: column._count.tasks,
      });
    }
    await tx.column.delete({ where: { id: columnId } });
    await tx.column.updateMany({
      where: { projectId, position: { gt: column.position } },
      data: { position: { decrement: 1 } },
    });
    await logActivity(tx, {
      projectId,
      actorId,
      action: 'column.deleted',
      payload: { title: column.title, deletedTasks: column._count.tasks },
    });
  });
  publish({ room: { projectId }, event: 'column:deleted', data: { columnId }, actorId });
}
