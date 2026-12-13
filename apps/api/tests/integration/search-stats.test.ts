import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createTask, getBoard } from '../helpers/board.js';
import { resetDatabase, testPrisma } from '../helpers/db.js';
import { projectWithTeam } from '../helpers/projects.js';

const app = createApp();
const DAY = 86_400_000;
let ctx: Awaited<ReturnType<typeof setup>>;

async function setup() {
  await resetDatabase();
  const team = await projectWithTeam(app);
  const board = await getBoard(team.owner.agent, team.project.id);
  const [todo, doing, done] = board.columns as [
    (typeof board.columns)[0],
    (typeof board.columns)[0],
    (typeof board.columns)[0],
  ];
  const bug = board.labels.find((l) => l.name === 'bug')!;
  const p = team.project.id;
  const past = new Date(Date.now() - 2 * DAY).toISOString();
  const future = new Date(Date.now() + 2 * DAY).toISOString();

  await createTask(team.owner.agent, p, todo.id, 'Fix login bug', {
    assigneeId: team.member.user.id,
    priority: 'HIGH',
    labelIds: [bug.id],
    dueDate: past,
    description: 'Session expires',
  });
  await createTask(team.owner.agent, p, todo.id, 'Write docs', {
    assigneeId: team.owner.user.id,
    dueDate: future,
  });
  await createTask(team.owner.agent, p, doing.id, 'Refactor API', {
    assigneeId: team.member.user.id,
    priority: 'LOW',
  });
  await createTask(team.owner.agent, p, done.id, 'Setup CI', {
    assigneeId: team.member.user.id,
    dueDate: past,
  });
  await createTask(team.owner.agent, p, doing.id, 'Unassigned idea');
  return { ...team, todo, doing, done, bug, base: `/api/projects/${p}` };
}

const taskTitles = (board: { columns: { tasks: { title: string }[] }[] }) =>
  board.columns.flatMap((c) => c.tasks.map((t) => t.title)).sort();

describe('board filters and search', () => {
  beforeAll(async () => {
    ctx = await setup();
  });
  afterAll(() => testPrisma.$disconnect());

  it('filters by assignee, unassigned, label and priority', async () => {
    const { owner, member, bug, base } = ctx;
    const byAssignee = await owner.agent
      .get(`${base}/board?assigneeId=${member.user.id}`)
      .expect(200);
    expect(taskTitles(byAssignee.body.board)).toEqual([
      'Fix login bug',
      'Refactor API',
      'Setup CI',
    ]);
    const unassigned = await owner.agent.get(`${base}/board?assigneeId=unassigned`);
    expect(taskTitles(unassigned.body.board)).toEqual(['Unassigned idea']);
    const byLabel = await owner.agent.get(`${base}/board?labelId=${bug.id}`);
    expect(taskTitles(byLabel.body.board)).toEqual(['Fix login bug']);
    const byPriority = await owner.agent.get(`${base}/board?priority=LOW`);
    expect(taskTitles(byPriority.body.board)).toEqual(['Refactor API']);
  });

  it('filters overdue open tasks (done tasks are never overdue)', async () => {
    const res = await ctx.owner.agent.get(`${ctx.base}/board?overdue=true`);
    expect(taskTitles(res.body.board)).toEqual(['Fix login bug']);
    expect(res.body.board.columns).toHaveLength(3);
  });

  it('searches title and description case-insensitively and combines filters', async () => {
    const res = await ctx.owner.agent.get(`${ctx.base}/board?q=SESSION`);
    expect(taskTitles(res.body.board)).toEqual(['Fix login bug']);
    const combined = await ctx.owner.agent.get(`${ctx.base}/board?q=api&priority=HIGH`);
    expect(taskTitles(combined.body.board)).toEqual([]);
  });

  it('rejects invalid filter values', async () => {
    await ctx.owner.agent.get(`${ctx.base}/board?priority=URGENT`).expect(400);
    await ctx.owner.agent.get(`${ctx.base}/board?assigneeId=bob`).expect(400);
  });
});

describe('my tasks', () => {
  beforeAll(async () => {
    ctx = await setup();
  });

  it('returns open tasks assigned to me across projects, overdue first', async () => {
    const res = await ctx.member.agent.get('/api/me/tasks').expect(200);
    expect(res.body).toMatchObject({ page: 1, pageSize: 20, total: 2, totalPages: 1 });
    expect(res.body.items.map((t: { title: string }) => t.title)).toEqual([
      'Fix login bug',
      'Refactor API',
    ]);
    expect(res.body.items[0].project.name).toBe('Project');
    expect(res.body.items[0].column.title).toBe('To Do');
  });

  it('paginates and supports status=all / done', async () => {
    const page1 = await ctx.member.agent.get('/api/me/tasks?status=all&pageSize=2&page=1');
    const page2 = await ctx.member.agent.get('/api/me/tasks?status=all&pageSize=2&page=2');
    expect(page1.body).toMatchObject({ total: 3, totalPages: 2 });
    expect(page1.body.items).toHaveLength(2);
    expect(page2.body.items).toHaveLength(1);
    const done = await ctx.member.agent.get('/api/me/tasks?status=done');
    expect(done.body.items.map((t: { title: string }) => t.title)).toEqual(['Setup CI']);
  });

  it('validates pagination parameters', async () => {
    await ctx.member.agent.get('/api/me/tasks?page=0').expect(400);
    await ctx.member.agent.get('/api/me/tasks?pageSize=1000').expect(400);
  });

  it('does not include tasks from projects the user left', async () => {
    await ctx.member.agent.delete(`${ctx.base}/members/${ctx.member.user.id}`).expect(204);
    const res = await ctx.member.agent.get('/api/me/tasks?status=all');
    expect(res.body.total).toBe(0);
  });
});

describe('project statistics', () => {
  beforeAll(async () => {
    ctx = await setup();
  });

  it('aggregates tasks by status, assignee, priority, overdue and completed last week', async () => {
    const res = await ctx.viewer.agent.get(`${ctx.base}/stats`).expect(200);
    const { stats } = res.body;
    expect(stats.totals).toEqual({ total: 5, open: 4, done: 1, overdue: 1, completedLastWeek: 1 });
    expect(stats.byStatus.map((s: { title: string; count: number }) => [s.title, s.count])).toEqual(
      [
        ['To Do', 2],
        ['In Progress', 2],
        ['Done', 1],
      ],
    );
    const member = stats.byAssignee.find(
      (a: { assignee: { id: string } | null }) => a.assignee?.id === ctx.member.user.id,
    );
    expect(member).toMatchObject({ total: 3, open: 2, overdue: 1 });
    expect(stats.byAssignee.find((a: { assignee: unknown }) => a.assignee === null).total).toBe(1);
    expect(stats.byPriority).toEqual([
      { priority: 'HIGH', count: 1 },
      { priority: 'MEDIUM', count: 3 },
      { priority: 'LOW', count: 1 },
    ]);
    expect(stats.completedPerDay).toHaveLength(7);
    expect(stats.completedPerDay.reduce((s: number, d: { count: number }) => s + d.count, 0)).toBe(
      1,
    );
    expect(stats.overdueTasks.map((t: { title: string }) => t.title)).toEqual(['Fix login bug']);
  });

  it('is not available for outsiders', async () => {
    await ctx.outsider.agent.get(`${ctx.base}/stats`).expect(404);
  });
});
