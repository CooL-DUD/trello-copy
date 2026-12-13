import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { signUp } from '../helpers/auth.js';
import { resetDatabase, testPrisma } from '../helpers/db.js';
import { createProject, projectWithTeam } from '../helpers/projects.js';

const app = createApp();

describe('projects', () => {
  beforeEach(resetDatabase);
  afterAll(() => testPrisma.$disconnect());

  it('creates a project with the caller as owner, default columns and labels', async () => {
    const { agent, user } = await signUp(app);
    const res = await agent
      .post('/api/projects')
      .send({ name: ' Apollo ', description: 'Moon' })
      .expect(201);
    expect(res.body.project).toMatchObject({
      name: 'Apollo',
      myRole: 'OWNER',
      memberCount: 1,
      taskCount: 0,
    });

    const columns = await testPrisma.column.findMany({
      where: { projectId: res.body.project.id },
      orderBy: { position: 'asc' },
    });
    expect(columns.map((c) => c.title)).toEqual(['To Do', 'In Progress', 'Done']);
    expect(columns[2]!.isDone).toBe(true);
    const membership = await testPrisma.projectMember.findFirstOrThrow({
      where: { userId: user.id },
    });
    expect(membership.role).toBe('OWNER');
  });

  it('strips HTML from project name and description (XSS)', async () => {
    const { agent } = await signUp(app);
    const res = await agent
      .post('/api/projects')
      .send({ name: '<img src=x onerror=alert(1)>Safe', description: '<script>steal()</script>ok' })
      .expect(201);
    expect(res.body.project.name).toBe('Safe');
    expect(res.body.project.description).toBe('ok');
  });

  it('rejects invalid project data', async () => {
    const { agent } = await signUp(app);
    const res = await agent.post('/api/projects').send({ name: '' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('requires authentication', async () => {
    const { default: request } = await import('supertest');
    await request(app).get('/api/projects').expect(401);
  });

  it('lists only projects the user is a member of', async () => {
    const alice = await signUp(app);
    const bob = await signUp(app);
    await createProject(alice.agent, 'Alice project');
    await createProject(bob.agent, 'Bob project');

    const res = await alice.agent.get('/api/projects').expect(200);
    expect(res.body.projects.map((p: { name: string }) => p.name)).toEqual(['Alice project']);
  });

  it('returns 404 for a foreign project (IDOR) and 400 for a malformed id', async () => {
    const { project, outsider } = await projectWithTeam(app);
    const res = await outsider.agent.get(`/api/projects/${project.id}`).expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    await outsider.agent.patch(`/api/projects/${project.id}`).send({ name: 'pwn' }).expect(404);
    await outsider.agent.delete(`/api/projects/${project.id}`).expect(404);
    await outsider.agent.get('/api/projects/not-a-uuid').expect(400);
  });

  it('lets every member read the project with their role', async () => {
    const { project, viewer } = await projectWithTeam(app);
    const res = await viewer.agent.get(`/api/projects/${project.id}`).expect(200);
    expect(res.body.project.myRole).toBe('VIEWER');
  });

  it('forbids non-owners from updating or deleting the project', async () => {
    const { project, member, viewer } = await projectWithTeam(app);
    const res = await member.agent
      .patch(`/api/projects/${project.id}`)
      .send({ name: 'x' })
      .expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    await viewer.agent.delete(`/api/projects/${project.id}`).expect(403);
  });

  it('archives and restores a project; archived projects are read-only and listed separately', async () => {
    const { project, owner } = await projectWithTeam(app);
    await owner.agent.patch(`/api/projects/${project.id}`).send({ archived: true }).expect(200);

    expect((await owner.agent.get('/api/projects').expect(200)).body.projects).toHaveLength(0);
    expect(
      (await owner.agent.get('/api/projects?archived=true').expect(200)).body.projects,
    ).toHaveLength(1);
    await owner.agent.patch(`/api/projects/${project.id}`).send({ name: 'renamed' }).expect(403);

    const res = await owner.agent
      .patch(`/api/projects/${project.id}`)
      .send({ archived: false })
      .expect(200);
    expect(res.body.project.archivedAt).toBeNull();
  });

  it('deletes a project with all its data (owner)', async () => {
    const { project, owner } = await projectWithTeam(app);
    await owner.agent.delete(`/api/projects/${project.id}`).expect(204);
    expect(await testPrisma.project.count()).toBe(0);
    expect(await testPrisma.column.count()).toBe(0);
  });

  describe('members', () => {
    it('lists members for any member', async () => {
      const { project, viewer } = await projectWithTeam(app);
      const res = await viewer.agent.get(`/api/projects/${project.id}/members`).expect(200);
      expect(res.body.members.map((m: { role: string }) => m.role).sort()).toEqual([
        'MEMBER',
        'OWNER',
        'VIEWER',
      ]);
    });

    it('owner changes a member role', async () => {
      const { project, owner, viewer } = await projectWithTeam(app);
      const res = await owner.agent
        .patch(`/api/projects/${project.id}/members/${viewer.user.id}`)
        .send({ role: 'MEMBER' })
        .expect(200);
      expect(
        res.body.members.find((m: { userId: string }) => m.userId === viewer.user.id).role,
      ).toBe('MEMBER');
    });

    it('forbids members from changing roles and rejects invalid roles', async () => {
      const { project, owner, member, viewer } = await projectWithTeam(app);
      await member.agent
        .patch(`/api/projects/${project.id}/members/${viewer.user.id}`)
        .send({ role: 'OWNER' })
        .expect(403);
      await owner.agent
        .patch(`/api/projects/${project.id}/members/${viewer.user.id}`)
        .send({ role: 'ADMIN' })
        .expect(400);
    });

    it('does not allow demoting or removing the last owner (409)', async () => {
      const { project, owner } = await projectWithTeam(app);
      const res = await owner.agent
        .patch(`/api/projects/${project.id}/members/${owner.user.id}`)
        .send({ role: 'MEMBER' })
        .expect(409);
      expect(res.body.error.code).toBe('CONFLICT');
      await owner.agent.delete(`/api/projects/${project.id}/members/${owner.user.id}`).expect(409);
    });

    it('owner removes a member; their tasks become unassigned', async () => {
      const { project, owner, member } = await projectWithTeam(app);
      const column = await testPrisma.column.findFirstOrThrow({ where: { projectId: project.id } });
      await testPrisma.task.create({
        data: {
          projectId: project.id,
          columnId: column.id,
          title: 't',
          position: 0,
          createdById: owner.user.id,
          assigneeId: member.user.id,
        },
      });

      await owner.agent.delete(`/api/projects/${project.id}/members/${member.user.id}`).expect(204);
      await member.agent.get(`/api/projects/${project.id}`).expect(404);
      expect((await testPrisma.task.findFirstOrThrow()).assigneeId).toBeNull();
    });

    it('a member can leave but cannot remove others', async () => {
      const { project, member, viewer } = await projectWithTeam(app);
      await member.agent
        .delete(`/api/projects/${project.id}/members/${viewer.user.id}`)
        .expect(403);
      await viewer.agent
        .delete(`/api/projects/${project.id}/members/${viewer.user.id}`)
        .expect(204);
    });
  });
});
