import { defineStore } from 'pinia';
import { io, type Socket } from 'socket.io-client';
import { ref } from 'vue';

export type ConnectionStatus = 'idle' | 'connecting' | 'online' | 'offline';
export interface PresenceUser {
  id: string;
  name: string;
}
export interface ServerEvent<T = unknown> {
  data: T;
  actorId?: string;
  at: string;
}
interface JoinAck {
  ok: boolean;
  error?: string;
  presence?: PresenceUser[];
  missed?: number;
}

type Handler = (event: string, payload: ServerEvent) => void;

/**
 * One Socket.IO connection per tab (cookie-authenticated). Tracks connection status for the
 * offline indicator, re-joins the current board after reconnecting and fans events out to
 * subscribers (board, invitations, …).
 */
export const useRealtimeStore = defineStore('realtime', () => {
  const status = ref<ConnectionStatus>('idle');
  const presence = ref<PresenceUser[]>([]);
  const currentProject = ref<string | null>(null);
  let socket: Socket | null = null;
  let lastEventAt: string | null = null;
  const handlers = new Set<Handler>();
  const reconnectListeners = new Set<(missed: number) => void>();

  function connect() {
    if (socket) return;
    status.value = 'connecting';
    socket = io({
      path: '/socket.io',
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {
      const wasOffline = status.value === 'offline';
      status.value = 'online';
      if (currentProject.value) void joinRoom(currentProject.value, wasOffline);
    });
    socket.on('disconnect', () => {
      status.value = 'offline';
    });
    socket.on('connect_error', () => {
      status.value = 'offline';
    });
    socket.onAny((event: string, payload: ServerEvent) => {
      if (event === 'presence:update') {
        const p = payload as unknown as { projectId: string; users: PresenceUser[] };
        if (p.projectId === currentProject.value) presence.value = p.users;
        return;
      }
      if (payload?.at) lastEventAt = payload.at;
      handlers.forEach((h) => h(event, payload));
    });
  }

  async function joinRoom(projectId: string, recovering = false) {
    if (!socket?.connected) return;
    const since = recovering ? (lastEventAt ?? undefined) : undefined;
    const ack = (await socket
      .timeout(5000)
      .emitWithAck('project:join', { projectId, since })
      .catch(() => null)) as JoinAck | null;
    if (ack?.ok) {
      presence.value = ack.presence ?? [];
      if (recovering) reconnectListeners.forEach((l) => l(ack.missed ?? 0));
    }
  }

  function joinProject(projectId: string) {
    if (currentProject.value && currentProject.value !== projectId) leaveProject();
    currentProject.value = projectId;
    lastEventAt = new Date().toISOString();
    void joinRoom(projectId);
  }

  function leaveProject() {
    if (currentProject.value) socket?.emit('project:leave', { projectId: currentProject.value });
    currentProject.value = null;
    presence.value = [];
  }

  function on(handler: Handler) {
    handlers.add(handler);
    return () => handlers.delete(handler);
  }

  /** Called after a reconnect once the room was re-joined (missed = changes while offline). */
  function onReconnect(listener: (missed: number) => void) {
    reconnectListeners.add(listener);
    return () => reconnectListeners.delete(listener);
  }

  function disconnect() {
    socket?.disconnect();
    socket = null;
    status.value = 'idle';
    currentProject.value = null;
    presence.value = [];
  }

  return {
    status,
    presence,
    currentProject,
    connect,
    disconnect,
    joinProject,
    leaveProject,
    on,
    onReconnect,
  };
});
