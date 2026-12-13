import { prisma } from '../../db/client.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { InvitationStatus } from '../../generated/prisma/enums.js';
import { logActivity } from '../../lib/activity.js';
import { conflict, notFound } from '../../lib/errors.js';
import { publish } from '../../lib/events.js';
import type { CreateInvitationInput } from './invitations.schemas.js';

const userRef = { select: { id: true, name: true, email: true } } as const;
const invitationInclude = {
  project: { select: { id: true, name: true } },
  invitee: userRef,
  inviter: userRef,
} as const;

type InvitationRow = Prisma.InvitationGetPayload<{ include: typeof invitationInclude }>;

export function toInvitationDto(i: InvitationRow) {
  return {
    id: i.id,
    role: i.role,
    status: i.status,
    createdAt: i.createdAt.toISOString(),
    respondedAt: i.respondedAt?.toISOString() ?? null,
    project: i.project,
    invitee: i.invitee,
    inviter: i.inviter,
  };
}

/**
 * Invites an already registered user by email. Fails when the user does not exist,
 * is already a member, or already has a pending invitation to this project.
 */
export async function createInvitation(
  projectId: string,
  inviterId: string,
  input: CreateInvitationInput,
) {
  const invitee = await prisma.user.findUnique({ where: { email: input.email } });
  if (!invitee) throw notFound('No registered user with this email');

  const membership = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: invitee.id } },
  });
  if (membership) throw conflict('This user is already a member of the project');

  let invitation: InvitationRow;
  try {
    invitation = await prisma.invitation.create({
      data: { projectId, inviterId, inviteeId: invitee.id, role: input.role },
      include: invitationInclude,
    });
  } catch (err) {
    // Partial unique index: one PENDING invitation per (project, invitee).
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict('This user already has a pending invitation');
    }
    throw err;
  }

  const dto = toInvitationDto(invitation);
  publish({
    room: { userId: invitee.id },
    event: 'invitation:created',
    data: dto,
    actorId: inviterId,
  });
  publish({ room: { projectId }, event: 'invitation:created', data: dto, actorId: inviterId });
  return dto;
}

export async function listProjectInvitations(
  projectId: string,
  status: InvitationStatus = 'PENDING',
) {
  const rows = await prisma.invitation.findMany({
    where: { projectId, status },
    include: invitationInclude,
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(toInvitationDto);
}

export async function revokeInvitation(projectId: string, actorId: string, invitationId: string) {
  // Scoped by projectId: an owner cannot revoke invitations of other projects.
  const { count } = await prisma.invitation.updateMany({
    where: { id: invitationId, projectId, status: 'PENDING' },
    data: { status: 'REVOKED', respondedAt: new Date() },
  });
  if (count === 0) {
    const exists = await prisma.invitation.findFirst({ where: { id: invitationId, projectId } });
    if (!exists) throw notFound('Invitation not found');
    throw conflict('Only pending invitations can be revoked');
  }
  const invitation = await prisma.invitation.findUniqueOrThrow({
    where: { id: invitationId },
    include: invitationInclude,
  });
  const dto = toInvitationDto(invitation);
  publish({
    room: { userId: invitation.inviteeId },
    event: 'invitation:revoked',
    data: dto,
    actorId,
  });
  publish({ room: { projectId }, event: 'invitation:updated', data: dto, actorId });
  return dto;
}

/** Inbox of the current user. */
export async function listMyInvitations(userId: string) {
  const rows = await prisma.invitation.findMany({
    where: { inviteeId: userId, status: 'PENDING', project: { archivedAt: null } },
    include: invitationInclude,
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(toInvitationDto);
}

/** Accepts or declines a pending invitation addressed to `userId`. */
export async function respondToInvitation(userId: string, invitationId: string, accept: boolean) {
  const invitation = await prisma.$transaction(async (tx) => {
    const current = await tx.invitation.findFirst({
      where: { id: invitationId, inviteeId: userId },
    });
    // Somebody else's invitation looks exactly like a missing one.
    if (!current) throw notFound('Invitation not found');
    if (current.status !== 'PENDING')
      throw conflict(`Invitation is already ${current.status.toLowerCase()}`);

    const { count } = await tx.invitation.updateMany({
      where: { id: invitationId, status: 'PENDING' },
      data: { status: accept ? 'ACCEPTED' : 'DECLINED', respondedAt: new Date() },
    });
    if (count === 0) throw conflict('Invitation was changed concurrently');

    if (accept) {
      await tx.projectMember.upsert({
        where: { projectId_userId: { projectId: current.projectId, userId } },
        update: {},
        create: { projectId: current.projectId, userId, role: current.role },
      });
      await logActivity(tx, {
        projectId: current.projectId,
        actorId: userId,
        action: 'member.joined',
        payload: { role: current.role },
      });
    }
    return tx.invitation.findUniqueOrThrow({
      where: { id: invitationId },
      include: invitationInclude,
    });
  });

  const dto = toInvitationDto(invitation);
  publish({
    room: { projectId: invitation.projectId },
    event: 'invitation:updated',
    data: dto,
    actorId: userId,
  });
  publish({
    room: { userId: invitation.inviterId },
    event: 'invitation:updated',
    data: dto,
    actorId: userId,
  });
  if (accept) {
    publish({
      room: { projectId: invitation.projectId },
      event: 'member:joined',
      data: { projectId: invitation.projectId, user: invitation.invitee, role: invitation.role },
      actorId: userId,
    });
  }
  return dto;
}
