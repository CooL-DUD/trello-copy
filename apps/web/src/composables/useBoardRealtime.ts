import { onBeforeUnmount, watch, type Ref } from 'vue';
import { useRouter } from 'vue-router';
import type { Column, Comment, Label, TaskSummary } from '@/api/types';
import { useAuthStore } from '@/stores/auth';
import { useBoardStore } from '@/stores/board';
import { useRealtimeStore } from '@/stores/realtime';
import { useToastStore } from '@/stores/toasts';

/** Keeps the board store in sync with Socket.IO events for the open project. */
export function useBoardRealtime(projectId: Ref<string>) {
  const realtime = useRealtimeStore();
  const board = useBoardStore();
  const auth = useAuthStore();
  const toasts = useToastStore();
  const router = useRouter();

  watch(projectId, (id) => realtime.joinProject(id), { immediate: true });

  const off = realtime.on((event, { data, actorId }) => {
    const mine = actorId === auth.user?.id;
    switch (event) {
      case 'task:created':
      case 'task:updated':
        board.upsertTask(data as TaskSummary);
        break;
      case 'task:moved':
        board.upsertTask((data as { task: TaskSummary }).task);
        break;
      case 'task:deleted':
        board.removeTask((data as { taskId: string }).taskId);
        break;
      case 'column:created':
      case 'column:updated':
        board.upsertColumn(data as Column);
        break;
      case 'column:moved': {
        const order = new Map(
          (data as { columns: Column[] }).columns.map((c) => [c.id, c.position]),
        );
        board.columns.forEach((c) => (c.position = order.get(c.id) ?? c.position));
        board.columns.sort((a, b) => a.position - b.position);
        break;
      }
      case 'column:deleted':
        board.removeColumn((data as { columnId: string }).columnId);
        break;
      case 'label:created':
      case 'label:updated': {
        const label = data as Label;
        board.labels = [...board.labels.filter((l) => l.id !== label.id), label];
        break;
      }
      case 'label:deleted':
        board.labels = board.labels.filter((l) => l.id !== (data as { labelId: string }).labelId);
        break;
      case 'comment:created':
      case 'comment:deleted': {
        const c = data as Comment & { commentId?: string };
        const found = board.findTask(c.taskId);
        // Own comments are already counted by the modal that created them.
        if (found && !mine) {
          found.task.commentCount = Math.max(
            0,
            found.task.commentCount + (event === 'comment:created' ? 1 : -1),
          );
        }
        if (!mine)
          board.remoteComment = {
            comment: { ...c, id: c.id ?? c.commentId! },
            deleted: event === 'comment:deleted',
          };
        break;
      }
      case 'comment:updated':
        if (!mine) board.remoteComment = { comment: data as Comment, deleted: false };
        break;
      case 'member:joined':
      case 'member:role_changed':
        void board.reload();
        break;
      case 'member:removed':
        if ((data as { userId: string; projectId: string }).userId === auth.user?.id) {
          toasts.info('You were removed from this project');
          void router.push({ name: 'projects' });
        } else {
          void board.reload();
        }
        break;
      case 'project:deleted':
        if ((data as { projectId: string }).projectId === projectId.value) {
          toasts.info('This project was deleted');
          void router.push({ name: 'projects' });
        }
        break;
    }
  });

  // Catch up after a connection loss: reload the snapshot.
  const offReconnect = realtime.onReconnect((missed) => {
    void board.reload();
    if (missed > 0) toasts.info(`Reconnected — ${missed} change(s) were synced`);
  });

  onBeforeUnmount(() => {
    off();
    offReconnect();
    realtime.leaveProject();
  });
}
