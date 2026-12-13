import { prisma } from '../../db/client.js';
import { logActivity } from '../../lib/activity.js';
import { forbidden, notFound } from '../../lib/errors.js';
import { publish } from '../../lib/events.js';

const include = { author: { select: { id: true, name: true } } } as const;

interface CommentRow {
  id: string;
  taskId: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
  author: { id: string; name: string };
}

export function toCommentDto(c: CommentRow) {
  return {
    id: c.id,
    taskId: c.taskId,
    body: c.body,
    author: c.author,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    edited: c.updatedAt.getTime() - c.createdAt.getTime() > 1000,
  };
}

async function assertTask(projectId: string, taskId: string) {
  const task = await prisma.task.findFirst({
    where: { id: taskId, projectId },
    select: { id: true },
  });
  if (!task) throw notFound('Task not found');
}

/** Finds a comment of a task in the project and checks that the caller wrote it. */
async function ownComment(projectId: string, taskId: string, commentId: string, userId: string) {
  const comment = await prisma.comment.findFirst({
    where: { id: commentId, taskId, task: { projectId } },
  });
  if (!comment) throw notFound('Comment not found');
  if (comment.authorId !== userId) throw forbidden('You can only modify your own comments');
  return comment;
}

export async function listComments(projectId: string, taskId: string) {
  await assertTask(projectId, taskId);
  const rows = await prisma.comment.findMany({
    where: { taskId },
    include,
    orderBy: { createdAt: 'asc' },
  });
  return rows.map(toCommentDto);
}

export async function createComment(
  projectId: string,
  taskId: string,
  authorId: string,
  body: string,
) {
  await assertTask(projectId, taskId);
  const comment = await prisma.$transaction(async (tx) => {
    const created = await tx.comment.create({ data: { taskId, authorId, body }, include });
    await logActivity(tx, {
      projectId,
      taskId,
      actorId: authorId,
      action: 'comment.created',
      payload: { commentId: created.id, excerpt: body.slice(0, 80) },
    });
    return created;
  });
  const dto = toCommentDto(comment);
  publish({ room: { projectId }, event: 'comment:created', data: dto, actorId: authorId });
  return dto;
}

export async function updateComment(
  projectId: string,
  taskId: string,
  commentId: string,
  userId: string,
  body: string,
) {
  await ownComment(projectId, taskId, commentId, userId);
  const comment = await prisma.$transaction(async (tx) => {
    const updated = await tx.comment.update({ where: { id: commentId }, data: { body }, include });
    await logActivity(tx, {
      projectId,
      taskId,
      actorId: userId,
      action: 'comment.updated',
      payload: { commentId },
    });
    return updated;
  });
  const dto = toCommentDto(comment);
  publish({ room: { projectId }, event: 'comment:updated', data: dto, actorId: userId });
  return dto;
}

export async function deleteComment(
  projectId: string,
  taskId: string,
  commentId: string,
  userId: string,
) {
  await ownComment(projectId, taskId, commentId, userId);
  await prisma.$transaction(async (tx) => {
    await tx.comment.delete({ where: { id: commentId } });
    await logActivity(tx, {
      projectId,
      taskId,
      actorId: userId,
      action: 'comment.deleted',
      payload: { commentId },
    });
  });
  publish({
    room: { projectId },
    event: 'comment:deleted',
    data: { taskId, commentId },
    actorId: userId,
  });
}
