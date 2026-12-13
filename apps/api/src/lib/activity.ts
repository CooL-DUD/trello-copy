import type { Prisma } from '../generated/prisma/client.js';

type Tx = Pick<Prisma.TransactionClient, 'activityLog'>;

export type ActivityAction =
  | 'project.created'
  | 'project.updated'
  | 'member.role_changed'
  | 'member.removed'
  | 'member.joined'
  | 'column.created'
  | 'column.updated'
  | 'column.moved'
  | 'column.deleted'
  | 'task.created'
  | 'task.updated'
  | 'task.moved'
  | 'task.deleted'
  | 'comment.created'
  | 'comment.updated'
  | 'comment.deleted';

/** Appends an entry to the activity log (inside the caller's transaction). */
export function logActivity(
  tx: Tx,
  entry: {
    projectId: string;
    actorId: string;
    action: ActivityAction;
    taskId?: string | null;
    payload?: Prisma.InputJsonValue;
  },
) {
  return tx.activityLog.create({
    data: {
      projectId: entry.projectId,
      actorId: entry.actorId,
      action: entry.action,
      taskId: entry.taskId ?? null,
      payload: entry.payload ?? {},
    },
  });
}
