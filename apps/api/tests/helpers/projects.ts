import type { Express } from 'express';
import type { ProjectRole } from '../../src/generated/prisma/enums.js';
import { signUp, type Agent } from './auth.js';
import { testPrisma } from './db.js';

/** Creates a project via the API and returns its id. */
export async function createProject(agent: Agent, name = 'Project') {
  const res = await agent.post('/api/projects').send({ name }).expect(201);
  return res.body.project as { id: string; name: string };
}

/** Adds a user to a project directly in the DB (bypassing invitations). */
export async function addMember(projectId: string, userId: string, role: ProjectRole) {
  await testPrisma.projectMember.create({ data: { projectId, userId, role } });
}

/** Owner + member + viewer + outsider around one project. */
export async function projectWithTeam(app: Express) {
  const owner = await signUp(app, { name: 'Owner' });
  const member = await signUp(app, { name: 'Member' });
  const viewer = await signUp(app, { name: 'Viewer' });
  const outsider = await signUp(app, { name: 'Outsider' });
  const project = await createProject(owner.agent);
  await addMember(project.id, member.user.id, 'MEMBER');
  await addMember(project.id, viewer.user.id, 'VIEWER');
  return { owner, member, viewer, outsider, project };
}
