import type { Server as HttpServer } from 'node:http';
import { parseCookie } from 'cookie';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import { env } from '../config/env.js';
import { prisma } from '../db/client.js';
import { subscribe } from '../lib/events.js';
import { logger } from '../lib/logger.js';
import { findMembership } from '../middleware/project-access.js';
import { ACCESS_COOKIE } from '../modules/auth/cookies.js';
import { verifyAccessToken } from '../modules/auth/tokens.js';
import { PresenceTracker } from './presence.js';

interface SocketData {
  user: { id: string; name: string };
  projects: Set<string>;
}

type AppSocket = Socket<
  Record<string, never>,
  Record<string, never>,
  Record<string, never>,
  SocketData
>;
type Ack = (response: { ok: true; [key: string]: unknown } | { ok: false; error: string }) => void;

const projectRoom = (projectId: string) => `project:${projectId}`;
const userRoom = (userId: string) => `user:${userId}`;
const JoinPayload = z.object({ projectId: z.uuid(), since: z.iso.datetime().optional() });

/**
 * Socket.IO server:
 * - handshake authenticated with the same httpOnly access-token cookie as REST;
 * - every socket joins its private `user:<id>` room (invitations, membership changes);
 * - `project:join` checks membership before joining `project:<id>` (no subscription to
 *   foreign projects), returns presence and, given `since`, the activity missed while offline;
 * - domain events from the HTTP layer are forwarded to the matching rooms.
 */
export function createRealtimeServer(httpServer: HttpServer) {
  const io = new Server<
    Record<string, never>,
    Record<string, never>,
    Record<string, never>,
    SocketData
  >(httpServer, {
    cors: { origin: env.CORS_ORIGINS, credentials: true },
    serveClient: false,
  });
  const presence = new PresenceTracker();

  io.use(async (socket, next) => {
    const cookies = parseCookie(socket.handshake.headers.cookie ?? '');
    const token = cookies[ACCESS_COOKIE];
    const payload = token ? verifyAccessToken(token) : null;
    if (!payload) {
      next(new Error('UNAUTHORIZED'));
      return;
    }
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, name: true },
    });
    if (!user) {
      next(new Error('UNAUTHORIZED'));
      return;
    }
    socket.data.user = user;
    socket.data.projects = new Set();
    next();
  });

  const broadcastPresence = (projectId: string) => {
    io.to(projectRoom(projectId)).emit('presence:update', {
      projectId,
      users: presence.list(projectId),
    });
  };

  const leaveProject = (socket: AppSocket, projectId: string) => {
    if (!socket.data.projects.delete(projectId)) return;
    void socket.leave(projectRoom(projectId));
    presence.leave(projectId, socket.id, socket.data.user.id);
    broadcastPresence(projectId);
  };

  io.on('connection', (socket: AppSocket) => {
    const { user } = socket.data;
    void socket.join(userRoom(user.id));

    socket.on('project:join', async (raw, ack) => {
      const reply: Ack = typeof ack === 'function' ? ack : () => undefined;
      const parsed = JoinPayload.safeParse(raw);
      if (!parsed.success) return reply({ ok: false, error: 'VALIDATION_ERROR' });
      const { projectId, since } = parsed.data;

      const membership = await findMembership(user.id, projectId);
      if (!membership) return reply({ ok: false, error: 'NOT_FOUND' });

      await socket.join(projectRoom(projectId));
      socket.data.projects.add(projectId);
      presence.join(projectId, socket.id, user);
      broadcastPresence(projectId);

      // Changes made while this client was disconnected.
      const missed = since
        ? await prisma.activityLog.count({
            where: { projectId, createdAt: { gt: new Date(since) } },
          })
        : 0;
      reply({
        ok: true,
        role: membership.role,
        presence: presence.list(projectId),
        missed,
        serverTime: new Date().toISOString(),
      });
    });

    socket.on('project:leave', (raw) => {
      const parsed = JoinPayload.pick({ projectId: true }).safeParse(raw);
      if (parsed.success) leaveProject(socket, parsed.data.projectId);
    });

    socket.on('disconnect', () => {
      for (const projectId of presence.leaveAll(socket.id, user.id)) broadcastPresence(projectId);
    });
  });

  const unsubscribe = subscribe((event) => {
    const room =
      'projectId' in event.room ? projectRoom(event.room.projectId) : userRoom(event.room.userId);
    io.to(room).emit(event.event, {
      data: event.data,
      actorId: event.actorId,
      at: new Date().toISOString(),
    });

    // Membership changes take effect immediately on open sockets.
    if (event.event === 'member:removed' && 'projectId' in event.room) {
      const { projectId, userId } = event.data as { projectId: string; userId: string };
      void io
        .in(userRoom(userId))
        .fetchSockets()
        .then((sockets) => {
          for (const s of sockets) {
            const local = io.sockets.sockets.get(s.id);
            if (local) leaveProject(local, projectId);
          }
        });
    }
    if (event.event === 'project:deleted' && 'projectId' in event.room) {
      io.in(projectRoom(event.room.projectId)).socketsLeave(projectRoom(event.room.projectId));
    }
  });

  io.engine.on('connection_error', (err: { message: string }) => {
    logger.debug({ err: err.message }, 'socket connection error');
  });

  return {
    io,
    close: async () => {
      unsubscribe();
      await io.close();
    },
  };
}
