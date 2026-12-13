import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createTask, getBoard } from '../helpers/board.js';
import { resetDatabase, testPrisma } from '../helpers/db.js';
import { projectWithTeam } from '../helpers/projects.js';

const app = createApp();

async function setup() {
  const team = await projectWithTeam(app);
  const board = await getBoard(team.owner.agent, team.project.id);
  const task = await createTask(team.owner.agent, team.project.id, board.columns[0]!.id, 'Task');
  const url = `/api/projects/${team.project.id}/tasks/${task.id}/comments`;
  return { ...team, task, url };
}

describe('comments', () => {
  beforeEach(resetDatabase);
  afterAll(() => testPrisma.$disconnect());

  it('members comment, everybody in the project can read; HTML is stripped', async () => {
    const { member, viewer, url } = await setup();
    const res = await member.agent
      .post(url)
      .send({ body: 'Looks <b>good</b><script>x()</script>' })
      .expect(201);
    expect(res.body.comment).toMatchObject({
      body: 'Looks good',
      author: { id: member.user.id },
      edited: false,
    });
    const list = await viewer.agent.get(url).expect(200);
    expect(list.body.comments).toHaveLength(1);
  });

  it('viewer cannot comment and outsider cannot read (403 / 404)', async () => {
    const { viewer, outsider, url } = await setup();
    await viewer.agent.post(url).send({ body: 'hi' }).expect(403);
    await outsider.agent.get(url).expect(404);
  });

  it('rejects empty comments', async () => {
    const { member, url } = await setup();
    const res = await member.agent.post(url).send({ body: '   ' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('author edits and deletes own comment', async () => {
    const { member, url } = await setup();
    const { body } = await member.agent.post(url).send({ body: 'v1' });
    const edited = await member.agent
      .patch(`${url}/${body.comment.id}`)
      .send({ body: 'v2' })
      .expect(200);
    expect(edited.body.comment.body).toBe('v2');
    await member.agent.delete(`${url}/${body.comment.id}`).expect(204);
    expect(await testPrisma.comment.count()).toBe(0);
  });

  it('nobody can edit or delete someone else’s comment — not even the owner', async () => {
    const { owner, member, url } = await setup();
    const { body } = await member.agent.post(url).send({ body: 'mine' });
    const res = await owner.agent
      .patch(`${url}/${body.comment.id}`)
      .send({ body: 'hacked' })
      .expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    await owner.agent.delete(`${url}/${body.comment.id}`).expect(403);
  });

  it('comments of a task in another project are not reachable (404)', async () => {
    const { owner, outsider, url } = await setup();
    const { body } = await owner.agent.post(url).send({ body: 'secret' });
    const other = await outsider.agent.post('/api/projects').send({ name: 'Other' });
    const otherBoard = await getBoard(outsider.agent, other.body.project.id);
    const otherTask = await createTask(
      outsider.agent,
      other.body.project.id,
      otherBoard.columns[0]!.id,
      't',
    );
    await outsider.agent
      .patch(
        `/api/projects/${other.body.project.id}/tasks/${otherTask.id}/comments/${body.comment.id}`,
      )
      .send({ body: 'x' })
      .expect(404);
  });

  it('records comments in the task activity log', async () => {
    const { member, project, task, url } = await setup();
    await member.agent.post(url).send({ body: 'hello' });
    const log = await member.agent.get(`/api/projects/${project.id}/tasks/${task.id}/activity`);
    expect(log.body.activity[0].action).toBe('comment.created');
  });
});
