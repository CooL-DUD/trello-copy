import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createUser, resetDatabase, testPrisma } from '../helpers/db.js';

async function createProject(ownerId: string) {
  return testPrisma.project.create({
    data: {
      name: 'P',
      members: { create: { userId: ownerId, role: 'OWNER' } },
      columns: { create: { title: 'To Do', position: 0 } },
    },
    include: { columns: true },
  });
}

describe('database constraints', () => {
  beforeEach(resetDatabase);
  afterAll(() => testPrisma.$disconnect());

  it('rejects duplicate user emails', async () => {
    await createUser({ email: 'dup@test.dev' });
    await expect(createUser({ email: 'dup@test.dev' })).rejects.toThrow();
  });

  it('allows only one PENDING invitation per project and invitee', async () => {
    const owner = await createUser();
    const invitee = await createUser();
    const project = await createProject(owner.id);
    const data = { projectId: project.id, inviteeId: invitee.id, inviterId: owner.id };

    await testPrisma.invitation.create({ data });
    await expect(testPrisma.invitation.create({ data })).rejects.toThrow();
  });

  it('allows a new invitation once the previous one was declined', async () => {
    const owner = await createUser();
    const invitee = await createUser();
    const project = await createProject(owner.id);
    const data = { projectId: project.id, inviteeId: invitee.id, inviterId: owner.id };

    await testPrisma.invitation.create({ data: { ...data, status: 'DECLINED' } });
    await expect(testPrisma.invitation.create({ data })).resolves.toMatchObject({
      status: 'PENDING',
    });
  });

  it('cascades project deletion to columns, tasks and memberships', async () => {
    const owner = await createUser();
    const project = await createProject(owner.id);
    await testPrisma.task.create({
      data: {
        projectId: project.id,
        columnId: project.columns[0]!.id,
        title: 'T',
        position: 0,
        createdById: owner.id,
      },
    });

    await testPrisma.project.delete({ where: { id: project.id } });

    expect(await testPrisma.task.count()).toBe(0);
    expect(await testPrisma.column.count()).toBe(0);
    expect(await testPrisma.projectMember.count()).toBe(0);
  });

  it('rejects invalid label colours via CHECK constraint', async () => {
    const owner = await createUser();
    const project = await createProject(owner.id);
    await expect(
      testPrisma.label.create({ data: { projectId: project.id, name: 'x', color: 'red' } }),
    ).rejects.toThrow();
  });

  it('starts tasks at version 1 with MEDIUM priority', async () => {
    const owner = await createUser();
    const project = await createProject(owner.id);
    const task = await testPrisma.task.create({
      data: {
        projectId: project.id,
        columnId: project.columns[0]!.id,
        title: 'T',
        position: 0,
        createdById: owner.id,
      },
    });
    expect(task.version).toBe(1);
    expect(task.priority).toBe('MEDIUM');
  });
});
