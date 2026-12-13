import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createTask, getBoard, positionsAreDense, titles } from '../helpers/board.js';
import { resetDatabase, testPrisma } from '../helpers/db.js';
import { projectWithTeam } from '../helpers/projects.js';

const app = createApp();

async function setup() {
  const team = await projectWithTeam(app);
  const board = await getBoard(team.owner.agent, team.project.id);
  const [todo, doing, done] = board.columns as [
    (typeof board.columns)[0],
    (typeof board.columns)[0],
    (typeof board.columns)[0],
  ];
  const base = `/api/projects/${team.project.id}`;
  return { ...team, board, todo, doing, done, base };
}

describe('board', () => {
  beforeEach(resetDatabase);
  afterAll(() => testPrisma.$disconnect());

  it('returns columns with ordered tasks and labels to a viewer', async () => {
    const { owner, viewer, project, todo } = await setup();
    await createTask(owner.agent, project.id, todo.id, 'A');
    await createTask(owner.agent, project.id, todo.id, 'B');
    const board = await getBoard(viewer.agent, project.id);
    expect(board.columns.map((c) => c.title)).toEqual(['To Do', 'In Progress', 'Done']);
    expect(board.columns[0]!.tasks.map((t) => [t.title, t.position])).toEqual([
      ['A', 0],
      ['B', 1],
    ]);
    expect(board.labels.length).toBeGreaterThan(0);
  });

  it('hides the board of a foreign project (404)', async () => {
    const { outsider, project } = await setup();
    await outsider.agent.get(`/api/projects/${project.id}/board`).expect(404);
  });

  describe('tasks', () => {
    it('member creates a task with all fields; activity is logged', async () => {
      const { member, project, todo, board, base } = await setup();
      const res = await member.agent
        .post(`${base}/tasks`)
        .send({
          columnId: todo.id,
          title: 'Write spec',
          description: 'Details',
          assigneeId: member.user.id,
          dueDate: '2020-01-01',
          priority: 'HIGH',
          labelIds: [board.labels[0]!.id],
        })
        .expect(201);
      expect(res.body.task).toMatchObject({
        title: 'Write spec',
        priority: 'HIGH',
        assignee: { id: member.user.id },
        labelIds: [board.labels[0]!.id],
        version: 1,
        isOverdue: true,
      });
      const activity = await member.agent
        .get(`${base}/tasks/${res.body.task.id}/activity`)
        .expect(200);
      expect(activity.body.activity[0].action).toBe('task.created');
      expect(project.id).toBeDefined();
    });

    it('viewer cannot create, update, move or delete tasks (403)', async () => {
      const { owner, viewer, project, todo, base } = await setup();
      const task = await createTask(owner.agent, project.id, todo.id, 'T');
      await viewer.agent.post(`${base}/tasks`).send({ columnId: todo.id, title: 'x' }).expect(403);
      await viewer.agent
        .patch(`${base}/tasks/${task.id}`)
        .send({ version: 1, title: 'x' })
        .expect(403);
      await viewer.agent
        .post(`${base}/tasks/${task.id}/move`)
        .send({ columnId: todo.id, position: 0, version: 1 })
        .expect(403);
      await viewer.agent.delete(`${base}/tasks/${task.id}`).expect(403);
    });

    it('rejects invalid task data, foreign assignees and foreign columns', async () => {
      const { owner, outsider, todo, base } = await setup();
      await owner.agent.post(`${base}/tasks`).send({ columnId: todo.id, title: '' }).expect(400);
      await owner.agent
        .post(`${base}/tasks`)
        .send({ columnId: todo.id, title: 'x', priority: 'URGENT' })
        .expect(400);
      await owner.agent
        .post(`${base}/tasks`)
        .send({ columnId: todo.id, title: 'x', assigneeId: outsider.user.id })
        .expect(400);

      const other = await outsider.agent.post('/api/projects').send({ name: 'Other' });
      const otherBoard = await getBoard(outsider.agent, other.body.project.id);
      await owner.agent
        .post(`${base}/tasks`)
        .send({ columnId: otherBoard.columns[0]!.id, title: 'x' })
        .expect(400);
    });

    it('cannot read or edit a task of another project through own project (IDOR)', async () => {
      const { owner, outsider, base } = await setup();
      const other = await outsider.agent.post('/api/projects').send({ name: 'Other' });
      const otherBoard = await getBoard(outsider.agent, other.body.project.id);
      const foreign = await createTask(
        outsider.agent,
        other.body.project.id,
        otherBoard.columns[0]!.id,
        'secret',
      );
      await owner.agent.get(`${base}/tasks/${foreign.id}`).expect(404);
      await owner.agent
        .patch(`${base}/tasks/${foreign.id}`)
        .send({ version: 1, title: 'pwn' })
        .expect(404);
      await owner.agent.delete(`${base}/tasks/${foreign.id}`).expect(404);
    });

    it('updates a task, bumps version and records a diff in the activity log', async () => {
      const { owner, project, todo, base } = await setup();
      const task = await createTask(owner.agent, project.id, todo.id, 'Old');
      const res = await owner.agent
        .patch(`${base}/tasks/${task.id}`)
        .send({ version: 1, title: 'New', priority: 'LOW' })
        .expect(200);
      expect(res.body.task).toMatchObject({ title: 'New', priority: 'LOW', version: 2 });

      const log = await owner.agent.get(`${base}/tasks/${task.id}/activity`);
      expect(log.body.activity[0]).toMatchObject({
        action: 'task.updated',
        payload: { changes: { title: { from: 'Old', to: 'New' } } },
      });
    });

    it('returns 409 VERSION_CONFLICT with the current task for a stale version', async () => {
      const { owner, member, project, todo, base } = await setup();
      const task = await createTask(owner.agent, project.id, todo.id, 'Shared');
      await owner.agent
        .patch(`${base}/tasks/${task.id}`)
        .send({ version: 1, title: 'Owner edit' })
        .expect(200);

      const res = await member.agent
        .patch(`${base}/tasks/${task.id}`)
        .send({ version: 1, title: 'Member edit' })
        .expect(409);
      expect(res.body.error.code).toBe('VERSION_CONFLICT');
      expect(res.body.error.details).toMatchObject({
        currentVersion: 2,
        task: { title: 'Owner edit' },
      });
    });

    it('only one of two concurrent updates with the same version wins', async () => {
      const { owner, member, project, todo, base } = await setup();
      const task = await createTask(owner.agent, project.id, todo.id, 'Race');
      const results = await Promise.all([
        owner.agent.patch(`${base}/tasks/${task.id}`).send({ version: 1, title: 'A' }),
        member.agent.patch(`${base}/tasks/${task.id}`).send({ version: 1, title: 'B' }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect((await testPrisma.task.findUniqueOrThrow({ where: { id: task.id } })).version).toBe(2);
    });

    it('deletes a task and closes the gap in positions', async () => {
      const { owner, project, todo, base } = await setup();
      await createTask(owner.agent, project.id, todo.id, 'a');
      const b = await createTask(owner.agent, project.id, todo.id, 'b');
      await createTask(owner.agent, project.id, todo.id, 'c');
      await owner.agent.delete(`${base}/tasks/${b.id}`).expect(204);
      expect(await titles(project.id)).toEqual([['a', 'c'], [], []]);
      expect(await positionsAreDense(project.id)).toBe(true);
    });
  });

  describe('moving tasks', () => {
    async function seeded() {
      const s = await setup();
      const ids: Record<string, { id: string; version: number }> = {};
      for (const t of ['a', 'b', 'c', 'd'])
        ids[t] = await createTask(s.owner.agent, s.project.id, s.todo.id, t);
      ids['x'] = await createTask(s.owner.agent, s.project.id, s.doing.id, 'x');
      return { ...s, ids };
    }

    it('moves down and up within a column', async () => {
      const { owner, project, todo, ids, base } = await seeded();
      await owner.agent
        .post(`${base}/tasks/${ids['a']!.id}/move`)
        .send({ columnId: todo.id, position: 2, version: 1 })
        .expect(200);
      expect((await titles(project.id))[0]).toEqual(['b', 'c', 'a', 'd']);
      await owner.agent
        .post(`${base}/tasks/${ids['d']!.id}/move`)
        .send({ columnId: todo.id, position: 0, version: 1 })
        .expect(200);
      expect((await titles(project.id))[0]).toEqual(['d', 'b', 'c', 'a']);
      expect(await positionsAreDense(project.id)).toBe(true);
    });

    it('moves between columns and keeps both columns dense', async () => {
      const { member, project, doing, ids, base } = await seeded();
      const res = await member.agent
        .post(`${base}/tasks/${ids['b']!.id}/move`)
        .send({ columnId: doing.id, position: 0, version: 1 })
        .expect(200);
      expect(res.body.task).toMatchObject({ columnId: doing.id, position: 0, version: 2 });
      expect(await titles(project.id)).toEqual([['a', 'c', 'd'], ['b', 'x'], []]);
      expect(await positionsAreDense(project.id)).toBe(true);
    });

    it('clamps positions beyond the end and sets completedAt in a done column', async () => {
      const { owner, project, done, ids, base } = await seeded();
      const res = await owner.agent
        .post(`${base}/tasks/${ids['a']!.id}/move`)
        .send({ columnId: done.id, position: 99, version: 1 })
        .expect(200);
      expect(res.body.task.position).toBe(0);
      expect(res.body.task.completedAt).not.toBeNull();

      const back = await owner.agent
        .post(`${base}/tasks/${ids['a']!.id}/move`)
        .send({
          columnId: (await getBoard(owner.agent, project.id)).columns[0]!.id,
          position: 0,
          version: 2,
        })
        .expect(200);
      expect(back.body.task.completedAt).toBeNull();
    });

    it('returns 409 when moving with a stale version', async () => {
      const { owner, todo, ids, base } = await seeded();
      await owner.agent
        .patch(`${base}/tasks/${ids['a']!.id}`)
        .send({ version: 1, title: 'a2' })
        .expect(200);
      const res = await owner.agent
        .post(`${base}/tasks/${ids['a']!.id}/move`)
        .send({ columnId: todo.id, position: 3, version: 1 })
        .expect(409);
      expect(res.body.error.code).toBe('VERSION_CONFLICT');
    });

    it('keeps positions dense under concurrent moves', async () => {
      const { owner, member, project, doing, ids, base } = await seeded();
      await Promise.all([
        owner.agent
          .post(`${base}/tasks/${ids['a']!.id}/move`)
          .send({ columnId: doing.id, position: 0, version: 1 }),
        member.agent
          .post(`${base}/tasks/${ids['c']!.id}/move`)
          .send({ columnId: doing.id, position: 0, version: 1 }),
        owner.agent.post(`${base}/tasks/${ids['x']!.id}/move`).send({
          columnId: (await getBoard(owner.agent, project.id)).columns[0]!.id,
          position: 1,
          version: 1,
        }),
      ]);
      expect(await positionsAreDense(project.id)).toBe(true);
      expect((await titles(project.id)).flat().sort()).toEqual(['a', 'b', 'c', 'd', 'x']);
    });
  });

  describe('columns', () => {
    it('adds, renames and reorders columns', async () => {
      const { member, project, base } = await setup();
      const created = await member.agent
        .post(`${base}/columns`)
        .send({ title: 'Review' })
        .expect(201);
      expect(created.body.column.position).toBe(3);
      await member.agent
        .patch(`${base}/columns/${created.body.column.id}`)
        .send({ title: 'QA' })
        .expect(200);
      const moved = await member.agent
        .post(`${base}/columns/${created.body.column.id}/move`)
        .send({ position: 1 })
        .expect(200);
      expect(moved.body.columns.map((c: { title: string }) => c.title)).toEqual([
        'To Do',
        'QA',
        'In Progress',
        'Done',
      ]);
      const board = await getBoard(member.agent, project.id);
      expect(board.columns.map((c) => c.position)).toEqual([0, 1, 2, 3]);
    });

    it('refuses to delete a non-empty column without force and deletes with force', async () => {
      const { owner, project, todo, base } = await setup();
      await createTask(owner.agent, project.id, todo.id, 't');
      const res = await owner.agent.delete(`${base}/columns/${todo.id}`).expect(409);
      expect(res.body.error.details.taskCount).toBe(1);
      await owner.agent.delete(`${base}/columns/${todo.id}?force=true`).expect(204);
      const board = await getBoard(owner.agent, project.id);
      expect(board.columns.map((c) => [c.title, c.position])).toEqual([
        ['In Progress', 0],
        ['Done', 1],
      ]);
      expect(await testPrisma.task.count()).toBe(0);
    });

    it('viewer cannot manage columns', async () => {
      const { viewer, todo, base } = await setup();
      await viewer.agent.post(`${base}/columns`).send({ title: 'X' }).expect(403);
      await viewer.agent.delete(`${base}/columns/${todo.id}`).expect(403);
    });
  });

  describe('labels', () => {
    it('creates, updates and deletes labels; duplicates and bad colours are rejected', async () => {
      const { member, base } = await setup();
      const res = await member.agent
        .post(`${base}/labels`)
        .send({ name: 'urgent', color: '#ff0000' })
        .expect(201);
      await member.agent
        .post(`${base}/labels`)
        .send({ name: 'urgent', color: '#00ff00' })
        .expect(409);
      await member.agent.post(`${base}/labels`).send({ name: 'x', color: 'red' }).expect(400);
      await member.agent
        .patch(`${base}/labels/${res.body.label.id}`)
        .send({ color: '#00ff00' })
        .expect(200);
      await member.agent.delete(`${base}/labels/${res.body.label.id}`).expect(204);
    });

    it('rejects labels of another project on a task', async () => {
      const { owner, outsider, todo, base } = await setup();
      const other = await outsider.agent.post('/api/projects').send({ name: 'Other' });
      const otherBoard = await getBoard(outsider.agent, other.body.project.id);
      await owner.agent
        .post(`${base}/tasks`)
        .send({ columnId: todo.id, title: 't', labelIds: [otherBoard.labels[0]!.id] })
        .expect(400);
    });
  });
});
