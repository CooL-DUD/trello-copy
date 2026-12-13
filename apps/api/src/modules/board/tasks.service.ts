import { prisma } from '../../db/client.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { logActivity } from '../../lib/activity.js';
import { badRequest, notFound, versionConflict } from '../../lib/errors.js';
import { publish } from '../../lib/events.js';
import { clamp, lockColumns } from './board.locks.js';
import { taskDetailInclude, toTaskDetail, toTaskSummary } from './board.mappers.js';
import type { CreateTaskInput, MoveTaskInput, UpdateTaskInput } from './board.schemas.js';

type Tx = Prisma.TransactionClient;

async function findColumn(tx: Tx, projectId: string, columnId: string) {
  const column = await tx.column.findFirst({ where: { id: columnId, projectId } });
  // A column id of another project is treated as invalid input, not as a hint it exists.
  if (!column) throw badRequest('Column does not belong to this project', [{ path: 'columnId' }]);
  return column;
}

async function assertAssignee(tx: Tx, projectId: string, assigneeId: string | null | undefined) {
  if (!assigneeId) return;
  const member = await tx.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: assigneeId } },
  });
  if (!member)
    throw badRequest('Assignee must be a member of the project', [{ path: 'assigneeId' }]);
}

async function assertLabels(tx: Tx, projectId: string, labelIds: string[] | undefined) {
  if (!labelIds || labelIds.length === 0) return;
  const count = await tx.label.count({ where: { id: { in: labelIds }, projectId } });
  if (count !== labelIds.length) {
    throw badRequest('Labels must belong to the project', [{ path: 'labelIds' }]);
  }
}

async function loadTask(tx: Tx, projectId: string, taskId: string) {
  const task = await tx.task.findFirst({
    where: { id: taskId, projectId },
    include: taskDetailInclude,
  });
  if (!task) throw notFound('Task not found');
  return task;
}

export async function getTask(projectId: string, taskId: string) {
  return toTaskDetail(await loadTask(prisma, projectId, taskId));
}

export async function createTask(projectId: string, actorId: string, input: CreateTaskInput) {
  const task = await prisma.$transaction(async (tx) => {
    const column = await findColumn(tx, projectId, input.columnId);
    await assertAssignee(tx, projectId, input.assigneeId);
    await assertLabels(tx, projectId, input.labelIds);
    await lockColumns(tx, [column.id]);
    const position = await tx.task.count({ where: { columnId: column.id } });
    const created = await tx.task.create({
      data: {
        projectId,
        columnId: column.id,
        title: input.title,
        description: input.description,
        assigneeId: input.assigneeId,
        dueDate: input.dueDate,
        priority: input.priority,
        position,
        createdById: actorId,
        completedAt: column.isDone ? new Date() : null,
        labels: { create: input.labelIds.map((labelId) => ({ labelId })) },
      },
      include: taskDetailInclude,
    });
    await logActivity(tx, {
      projectId,
      actorId,
      taskId: created.id,
      action: 'task.created',
      payload: { title: created.title, column: column.title },
    });
    return created;
  });
  const dto = toTaskDetail(task);
  publish({ room: { projectId }, event: 'task:created', data: toTaskSummary(task), actorId });
  return dto;
}

const serialise = (v: unknown) => (v instanceof Date ? v.toISOString() : v);

/** Partial update with optimistic locking on `version`. */
export async function updateTask(
  projectId: string,
  actorId: string,
  taskId: string,
  input: UpdateTaskInput,
) {
  const task = await prisma.$transaction(async (tx) => {
    const current = await loadTask(tx, projectId, taskId);
    if (current.version !== input.version) {
      throw versionConflict({ currentVersion: current.version, task: toTaskDetail(current) });
    }
    await assertAssignee(tx, projectId, input.assigneeId);
    await assertLabels(tx, projectId, input.labelIds);

    const { version, labelIds, ...fields } = input;
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined) continue;
      const before = current[key as keyof typeof fields];
      if (serialise(before) !== serialise(value))
        changes[key] = { from: serialise(before), to: serialise(value) };
    }
    if (labelIds) {
      const before = current.labels.map((l) => l.labelId).sort();
      if (before.join() !== [...labelIds].sort().join())
        changes['labels'] = { from: before, to: labelIds };
    }

    // The version predicate makes the write itself conditional — a concurrent update
    // that slipped in after the read above makes count = 0.
    const { count } = await tx.task.updateMany({
      where: { id: taskId, projectId, version },
      data: { ...fields, version: { increment: 1 } },
    });
    if (count === 0) {
      const fresh = await loadTask(tx, projectId, taskId);
      throw versionConflict({ currentVersion: fresh.version, task: toTaskDetail(fresh) });
    }
    if (labelIds) {
      await tx.taskLabel.deleteMany({ where: { taskId } });
      await tx.taskLabel.createMany({ data: labelIds.map((labelId) => ({ taskId, labelId })) });
    }
    if (Object.keys(changes).length > 0) {
      await logActivity(tx, {
        projectId,
        actorId,
        taskId,
        action: 'task.updated',
        payload: { changes } as Prisma.InputJsonValue,
      });
    }
    return loadTask(tx, projectId, taskId);
  });
  const dto = toTaskDetail(task);
  publish({ room: { projectId }, event: 'task:updated', data: toTaskSummary(task), actorId });
  return dto;
}

/**
 * Moves a task to `position` in `columnId` (same or other column) in one transaction:
 * siblings are shifted so positions stay dense (0..n-1) in both columns.
 */
export async function moveTask(
  projectId: string,
  actorId: string,
  taskId: string,
  input: MoveTaskInput,
) {
  const result = await prisma.$transaction(async (tx) => {
    const target = await findColumn(tx, projectId, input.columnId);
    const located = await tx.task.findFirst({
      where: { id: taskId, projectId },
      select: { columnId: true },
    });
    if (!located) throw notFound('Task not found');
    await lockColumns(tx, [located.columnId, target.id]);

    // Re-read after acquiring the locks: the authoritative state.
    const current = await loadTask(tx, projectId, taskId);
    if (current.version !== input.version) {
      throw versionConflict({ currentVersion: current.version, task: toTaskDetail(current) });
    }
    const fromColumnId = current.columnId;
    const from = current.position;
    const sameColumn = fromColumnId === target.id;
    const siblings = await tx.task.count({ where: { columnId: target.id } });
    const to = clamp(input.position, 0, sameColumn ? siblings - 1 : siblings);

    if (sameColumn) {
      if (to > from) {
        await tx.task.updateMany({
          where: { columnId: target.id, position: { gt: from, lte: to } },
          data: { position: { decrement: 1 } },
        });
      } else if (to < from) {
        await tx.task.updateMany({
          where: { columnId: target.id, position: { gte: to, lt: from } },
          data: { position: { increment: 1 } },
        });
      }
    } else {
      await tx.task.updateMany({
        where: { columnId: fromColumnId, position: { gt: from } },
        data: { position: { decrement: 1 } },
      });
      await tx.task.updateMany({
        where: { columnId: target.id, position: { gte: to } },
        data: { position: { increment: 1 } },
      });
    }

    const fromColumn = sameColumn
      ? target
      : await tx.column.findUniqueOrThrow({ where: { id: fromColumnId } });
    const completedAt =
      target.isDone && !fromColumn.isDone
        ? new Date()
        : !target.isDone
          ? null
          : current.completedAt;

    await tx.task.update({
      where: { id: taskId },
      data: { columnId: target.id, position: to, version: { increment: 1 }, completedAt },
    });
    if (!sameColumn || from !== to) {
      await logActivity(tx, {
        projectId,
        actorId,
        taskId,
        action: 'task.moved',
        payload: { fromColumn: fromColumn.title, toColumn: target.title, from, to },
      });
    }
    return { task: await loadTask(tx, projectId, taskId), fromColumnId };
  });

  const dto = toTaskDetail(result.task);
  publish({
    room: { projectId },
    event: 'task:moved',
    data: { task: toTaskSummary(result.task), fromColumnId: result.fromColumnId },
    actorId,
  });
  return dto;
}

export async function deleteTask(
  projectId: string,
  actorId: string,
  taskId: string,
  version?: number,
) {
  const deleted = await prisma.$transaction(async (tx) => {
    const located = await tx.task.findFirst({ where: { id: taskId, projectId } });
    if (!located) throw notFound('Task not found');
    await lockColumns(tx, [located.columnId]);
    const current = await loadTask(tx, projectId, taskId);
    if (version !== undefined && current.version !== version) {
      throw versionConflict({ currentVersion: current.version, task: toTaskDetail(current) });
    }
    await tx.task.delete({ where: { id: taskId } });
    await tx.task.updateMany({
      where: { columnId: current.columnId, position: { gt: current.position } },
      data: { position: { decrement: 1 } },
    });
    // Task-scoped log entries are cascaded; keep a project-level record of the deletion.
    await logActivity(tx, {
      projectId,
      actorId,
      action: 'task.deleted',
      payload: { taskId, title: current.title },
    });
    return current;
  });
  publish({
    room: { projectId },
    event: 'task:deleted',
    data: { taskId, columnId: deleted.columnId },
    actorId,
  });
}
