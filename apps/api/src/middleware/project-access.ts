import type { Request, RequestHandler } from 'express';
import { prisma } from '../db/client.js';
import type { ProjectRole } from '../generated/prisma/enums.js';
import { AppError, forbidden, notFound, unauthorized } from '../lib/errors.js';

const RANK: Record<ProjectRole, number> = { VIEWER: 0, MEMBER: 1, OWNER: 2 };

export function hasRole(actual: ProjectRole, required: ProjectRole): boolean {
  return RANK[actual] >= RANK[required];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Looks up the membership of a user in a project (null if not a member). */
export async function findMembership(userId: string, projectId: string) {
  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { role: true, project: { select: { archivedAt: true } } },
  });
  return member
    ? { projectId, role: member.role, archived: member.project.archivedAt !== null }
    : null;
}

export interface ProjectAccessOptions {
  /** Allow the action on archived projects (reads, unarchive, delete). Default: only for VIEWER-level actions. */
  allowArchived?: boolean;
}

/**
 * Authorization guard for every `/projects/:projectId/**` route (IDOR protection).
 * - not a member (or project does not exist) → 404, so foreign project ids are not disclosed;
 * - member with insufficient role → 403;
 * - write actions on archived projects → 403.
 */
export function requireProjectRole(
  required: ProjectRole,
  options: ProjectAccessOptions = {},
): RequestHandler {
  const allowArchived = options.allowArchived ?? required === 'VIEWER';
  return async (req, _res, next) => {
    if (!req.user) throw unauthorized();
    const projectId = req.params['projectId'];
    if (typeof projectId !== 'string' || !UUID_RE.test(projectId)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid project id');
    }
    const membership = await findMembership(req.user.id, projectId);
    if (!membership) throw notFound('Project not found');
    if (!hasRole(membership.role, required)) {
      throw forbidden(`This action requires the ${required.toLowerCase()} role or higher`);
    }
    if (membership.archived && !allowArchived) {
      throw forbidden('Project is archived; unarchive it to make changes');
    }
    req.membership = membership;
    next();
  };
}

export function currentMembership(req: Request) {
  if (!req.membership) throw unauthorized();
  return req.membership;
}
