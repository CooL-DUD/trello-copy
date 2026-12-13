import { EventEmitter } from 'node:events';

/**
 * In-process domain event bus. Services publish what happened; the realtime layer
 * (Socket.IO) subscribes and forwards events to the right rooms. Keeps HTTP services
 * independent from the transport.
 */
export interface RealtimeEvent {
  /** Target room: everybody looking at a project, or one user's private channel. */
  room: { projectId: string } | { userId: string };
  /** Event name sent to clients, e.g. `task:updated`. */
  event: string;
  data: unknown;
  /** User who caused the event (clients may ignore their own echoes). */
  actorId?: string;
}

const bus = new EventEmitter();
bus.setMaxListeners(50);

export function publish(event: RealtimeEvent): void {
  bus.emit('event', event);
}

export function subscribe(listener: (event: RealtimeEvent) => void): () => void {
  bus.on('event', listener);
  return () => bus.off('event', listener);
}
