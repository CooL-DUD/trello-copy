import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createRealtimeServer } from '../../src/realtime/socket.js';
import { signUp, type Agent } from '../helpers/auth.js';
import { getBoard } from '../helpers/board.js';
import { resetDatabase, testPrisma } from '../helpers/db.js';
import { projectWithTeam } from '../helpers/projects.js';

const app = createApp();
let httpServer: Server;
let realtime: ReturnType<typeof createRealtimeServer>;
let url: string;
const sockets: Socket[] = [];

/** Session cookie of an agent (supertest agents keep cookies in a jar). */
async function accessCookie(agent: Agent): Promise<string> {
  const res = await agent.post('/api/auth/refresh').expect(200);
  const raw = res.headers['set-cookie'] as unknown as string[];
  return raw.find((c) => c.startsWith('access_token='))!.split(';')[0]!;
}

async function connectAs(agent?: Agent): Promise<Socket> {
  const cookie = agent ? await accessCookie(agent) : undefined;
  const socket = connect(url, {
    transports: ['websocket'],
    extraHeaders: cookie ? { cookie } : {},
    reconnection: false,
  });
  sockets.push(socket);
  return socket;
}

function waitFor<T = unknown>(socket: Socket, event: string, timeoutMs = 2000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

const join = (socket: Socket, projectId: string, since?: string) =>
  socket.timeout(2000).emitWithAck('project:join', { projectId, since }) as Promise<{
    ok: boolean;
    error?: string;
    presence?: { id: string; name: string }[];
    missed?: number;
  }>;

describe('realtime (Socket.IO)', () => {
  beforeAll(async () => {
    httpServer = createServer(app);
    realtime = createRealtimeServer(httpServer);
    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await realtime.close();
    httpServer.close();
    await testPrisma.$disconnect();
  });
  beforeEach(resetDatabase);
  afterEach(() => {
    while (sockets.length) sockets.pop()!.disconnect();
  });

  it('rejects connections without a valid session cookie', async () => {
    const socket = await connectAs();
    const err = await waitFor<Error>(socket, 'connect_error');
    expect(err.message).toBe('UNAUTHORIZED');
  });

  it('lets a member join the project room and reports presence', async () => {
    const { owner, project } = await projectWithTeam(app);
    const socket = await connectAs(owner.agent);
    const ack = await join(socket, project.id);
    expect(ack).toMatchObject({ ok: true, presence: [{ id: owner.user.id, name: 'Owner' }] });
  });

  it('refuses subscription to a foreign project and validates the payload', async () => {
    const { project, outsider } = await projectWithTeam(app);
    const socket = await connectAs(outsider.agent);
    expect(await join(socket, project.id)).toEqual({ ok: false, error: 'NOT_FOUND' });
    expect(await join(socket, 'not-a-uuid')).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
  });

  it('does not leak board events to non-members', async () => {
    const { owner, outsider, project } = await projectWithTeam(app);
    const spy = await connectAs(outsider.agent);
    await join(spy, project.id);
    const received: unknown[] = [];
    spy.onAny((event) => received.push(event));

    const board = await getBoard(owner.agent, project.id);
    await owner.agent
      .post(`/api/projects/${project.id}/tasks`)
      .send({ columnId: board.columns[0]!.id, title: 'secret' });
    await new Promise((r) => setTimeout(r, 200));
    expect(received).toEqual([]);
  });

  it('broadcasts task events from REST to everyone on the board', async () => {
    const { owner, viewer, project } = await projectWithTeam(app);
    const socket = await connectAs(viewer.agent);
    await join(socket, project.id);

    const board = await getBoard(owner.agent, project.id);
    const created = waitFor<{ data: { title: string }; actorId: string }>(socket, 'task:created');
    const res = await owner.agent
      .post(`/api/projects/${project.id}/tasks`)
      .send({ columnId: board.columns[0]!.id, title: 'Live!' });
    const event = await created;
    expect(event.data.title).toBe('Live!');
    expect(event.actorId).toBe(owner.user.id);

    const moved = waitFor<{ data: { task: { columnId: string }; fromColumnId: string } }>(
      socket,
      'task:moved',
    );
    await owner.agent
      .post(`/api/projects/${project.id}/tasks/${res.body.task.id}/move`)
      .send({ columnId: board.columns[1]!.id, position: 0, version: 1 });
    const moveEvent = await moved;
    expect(moveEvent.data.task.columnId).toBe(board.columns[1]!.id);
    expect(moveEvent.data.fromColumnId).toBe(board.columns[0]!.id);
  });

  it('updates presence when users join and disconnect', async () => {
    const { owner, member, project } = await projectWithTeam(app);
    const ownerSocket = await connectAs(owner.agent);
    await join(ownerSocket, project.id);

    const joined = waitFor<{ users: { name: string }[] }>(ownerSocket, 'presence:update');
    const memberSocket = await connectAs(member.agent);
    await join(memberSocket, project.id);
    expect((await joined).users.map((u) => u.name)).toEqual(['Member', 'Owner']);

    const left = waitFor<{ users: { name: string }[] }>(ownerSocket, 'presence:update');
    memberSocket.disconnect();
    expect((await left).users.map((u) => u.name)).toEqual(['Owner']);
  });

  it('notifies the invitee in real time through the private user room', async () => {
    const { owner, project } = await projectWithTeam(app);
    const invitee = await signUp(app, { name: 'Invitee' });
    const socket = await connectAs(invitee.agent);
    await waitFor(socket, 'connect');

    const notified = waitFor<{ data: { project: { id: string }; status: string } }>(
      socket,
      'invitation:created',
    );
    await owner.agent
      .post(`/api/projects/${project.id}/invitations`)
      .send({ email: invitee.user.email })
      .expect(201);
    const event = await notified;
    expect(event.data).toMatchObject({ project: { id: project.id }, status: 'PENDING' });
  });

  it('removes a kicked member from the project room immediately', async () => {
    const { owner, member, project } = await projectWithTeam(app);
    const socket = await connectAs(member.agent);
    await join(socket, project.id);

    const removed = waitFor(socket, 'member:removed');
    await owner.agent.delete(`/api/projects/${project.id}/members/${member.user.id}`).expect(204);
    await removed;
    await new Promise((r) => setTimeout(r, 100));

    const received: string[] = [];
    socket.onAny((event: string) => received.push(event));
    const board = await getBoard(owner.agent, project.id);
    await owner.agent
      .post(`/api/projects/${project.id}/tasks`)
      .send({ columnId: board.columns[0]!.id, title: 'after kick' });
    await new Promise((r) => setTimeout(r, 200));
    expect(received).not.toContain('task:created');
  });

  it('reports how many changes were missed since the last sync', async () => {
    const { owner, project } = await projectWithTeam(app);
    const since = new Date().toISOString();
    const board = await getBoard(owner.agent, project.id);
    await owner.agent
      .post(`/api/projects/${project.id}/tasks`)
      .send({ columnId: board.columns[0]!.id, title: 'a' });
    await owner.agent
      .post(`/api/projects/${project.id}/tasks`)
      .send({ columnId: board.columns[0]!.id, title: 'b' });

    const socket = await connectAs(owner.agent);
    const ack = await join(socket, project.id, since);
    expect(ack.missed).toBe(2);
  });
});
