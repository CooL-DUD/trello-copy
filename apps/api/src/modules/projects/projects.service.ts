import { prisma } from '../../db/client.js';
import type { ProjectRole } from '../../generated/prisma/enums.js';
import { logActivity } from '../../lib/activity.js';
import { conflict, notFound } from '../../lib/errors.js';
import { publish } from '../../lib/events.js';
import type { CreateProjectInput, UpdateProjectInput } from './projects.schemas.js';

export const DEFAULT_COLUMNS = [
  { title: 'To Do', position: 0, isDone: false },
  { title: 'In Progress', position: 1, isDone: false },
  { title: 'Done', position: 2, isDone: true },
];

export const DEFAULT_LABELS = [
  { name: 'bug', color: '#ef4444' },
  { name: 'feature', color: '#22c55e' },
  { name: 'improvement', color: '#3b82f6' },
];

interface ProjectRow {
  id: string;
  name: string;
  description: string;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  _count: { members: number; tasks: number };
}

const projectSelect = {
  id: true,
  name: true,
  description: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { members: true, tasks: true } },
} as const;

export function toProjectDto(p: ProjectRow, myRole: ProjectRole) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    archivedAt: p.archivedAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    myRole,
    memberCount: p._count.members,
    taskCount: p._count.tasks,
  };
}

export async function listProjects(userId: string, archived: boolean) {
  const memberships = await prisma.projectMember.findMany({
    where: { userId, project: { archivedAt: archived ? { not: null } : null } },
    select: { role: true, project: { select: projectSelect } },
    orderBy: { project: { updatedAt: 'desc' } },
  });
  return memberships.map((m) => toProjectDto(m.project, m.role));
}

/** Creates a project with the caller as OWNER, default columns and labels. */
export async function createProject(userId: string, input: CreateProjectInput) {
  return prisma.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: {
        name: input.name,
        description: input.description,
        members: { create: { userId, role: 'OWNER' } },
        columns: { create: DEFAULT_COLUMNS },
        labels: { create: DEFAULT_LABELS },
      },
      select: projectSelect,
    });
    await logActivity(tx, {
      projectId: project.id,
      actorId: userId,
      action: 'project.created',
      payload: { name: project.name },
    });
    return toProjectDto(project, 'OWNER');
  });
}

export async function getProject(projectId: string, myRole: ProjectRole) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: projectSelect,
  });
  if (!project) throw notFound('Project not found');
  return toProjectDto(project, myRole);
}

export async function updateProject(projectId: string, actorId: string, input: UpdateProjectInput) {
  return prisma
    .$transaction(async (tx) => {
      const project = await tx.project.update({
        where: { id: projectId },
        data: {
          name: input.name,
          description: input.description,
          ...(input.archived !== undefined
            ? { archivedAt: input.archived ? new Date() : null }
            : {}),
        },
        select: projectSelect,
      });
      await logActivity(tx, {
        projectId,
        actorId,
        action: 'project.updated',
        payload: { changes: Object.keys(input) },
      });
      return toProjectDto(project, 'OWNER');
    })
    .then((dto) => {
      const { myRole: _role, ...data } = dto;
      publish({ room: { projectId }, event: 'project:updated', data, actorId });
      return dto;
    });
}

export async function deleteProject(projectId: string, actorId: string) {
  await prisma.project.delete({ where: { id: projectId } });
  publish({ room: { projectId }, event: 'project:deleted', data: { projectId }, actorId });
}

export async function listMembers(projectId: string) {
  const members = await prisma.projectMember.findMany({
    where: { projectId },
    select: { role: true, joinedAt: true, user: { select: { id: true, name: true, email: true } } },
    orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
  });
  return members.map((m) => ({
    userId: m.user.id,
    name: m.user.name,
    email: m.user.email,
    role: m.role,
    joinedAt: m.joinedAt.toISOString(),
  }));
}

async function assertNotLastOwner(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  projectId: string,
  userId: string,
) {
  const target = await tx.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
  });
  if (!target) throw notFound('Member not found');
  if (target.role === 'OWNER') {
    const owners = await tx.projectMember.count({ where: { projectId, role: 'OWNER' } });
    if (owners <= 1) throw conflict('A project must keep at least one owner');
  }
  return target;
}

export async function changeMemberRole(
  projectId: string,
  actorId: string,
  userId: string,
  role: ProjectRole,
) {
  return prisma.$transaction(async (tx) => {
    const target = await tx.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
    });
    if (!target) throw notFound('Member not found');
    if (target.role === 'OWNER' && role !== 'OWNER')
      await assertNotLastOwner(tx, projectId, userId);
    await tx.projectMember.update({
      where: { projectId_userId: { projectId, userId } },
      data: { role },
    });
    await logActivity(tx, {
      projectId,
      actorId,
      action: 'member.role_changed',
      payload: { userId, from: target.role, to: role },
    });
  });
  publish({
    room: { projectId },
    event: 'member:role_changed',
    data: { projectId, userId, role },
    actorId,
  });
  publish({
    room: { userId },
    event: 'member:role_changed',
    data: { projectId, userId, role },
    actorId,
  });
}

/** Removes a member (by an owner, or the member leaving). Their tasks get unassigned. */
export async function removeMember(projectId: string, actorId: string, userId: string) {
  await prisma.$transaction(async (tx) => {
    await assertNotLastOwner(tx, projectId, userId);
    await tx.projectMember.delete({ where: { projectId_userId: { projectId, userId } } });
    await tx.task.updateMany({
      where: { projectId, assigneeId: userId },
      data: { assigneeId: null },
    });
    await logActivity(tx, { projectId, actorId, action: 'member.removed', payload: { userId } });
  });
  publish({ room: { projectId }, event: 'member:removed', data: { projectId, userId }, actorId });
  publish({ room: { userId }, event: 'member:removed', data: { projectId, userId }, actorId });
}
