import { z } from '../../lib/zod.js';
import { EmailSchema } from '../auth/auth.schemas.js';

export const InvitationStatusSchema = z
  .enum(['PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED'])
  .openapi('InvitationStatus');

export const CreateInvitationBody = z
  .object({
    email: EmailSchema,
    role: z.enum(['MEMBER', 'VIEWER']).default('MEMBER'),
  })
  .openapi('CreateInvitationRequest');

export const ProjectInvitationParams = z.object({ projectId: z.uuid(), invitationId: z.uuid() });
export const InvitationParams = z.object({ invitationId: z.uuid() });

export const ListProjectInvitationsQuery = z.object({
  status: InvitationStatusSchema.optional().openapi({ description: 'Defaults to PENDING' }),
});

const UserRef = z.object({ id: z.uuid(), name: z.string(), email: z.string() });

export const InvitationSchema = z
  .object({
    id: z.uuid(),
    role: z.enum(['OWNER', 'MEMBER', 'VIEWER']),
    status: InvitationStatusSchema,
    createdAt: z.string(),
    respondedAt: z.string().nullable(),
    project: z.object({ id: z.uuid(), name: z.string() }),
    invitee: UserRef,
    inviter: UserRef,
  })
  .openapi('Invitation');

export type CreateInvitationInput = z.infer<typeof CreateInvitationBody>;
