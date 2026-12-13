import { z } from '../../lib/zod.js';

export const RoleSchema = z.enum(['OWNER', 'MEMBER', 'VIEWER']).openapi('ProjectRole');

export const ProjectIdParams = z.object({ projectId: z.uuid() });
export const MemberParams = z.object({ projectId: z.uuid(), userId: z.uuid() });

export const CreateProjectBody = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(100),
    description: z.string().trim().max(2000).default(''),
  })
  .openapi('CreateProjectRequest');

export const UpdateProjectBody = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(2000).optional(),
    archived: z.boolean().optional().openapi({ description: 'Archive (true) or restore (false)' }),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'At least one field is required' })
  .openapi('UpdateProjectRequest');

export const ListProjectsQuery = z.object({
  archived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true')
    .openapi({ description: 'List archived projects instead of active ones' }),
});

export const UpdateMemberBody = z.object({ role: RoleSchema }).openapi('UpdateMemberRequest');

export const ProjectSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    description: z.string(),
    archivedAt: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    myRole: RoleSchema,
    memberCount: z.number().int(),
    taskCount: z.number().int(),
  })
  .openapi('Project');

export const MemberSchema = z
  .object({
    userId: z.uuid(),
    name: z.string(),
    email: z.string(),
    role: RoleSchema,
    joinedAt: z.string(),
  })
  .openapi('ProjectMember');

export type CreateProjectInput = z.infer<typeof CreateProjectBody>;
export type UpdateProjectInput = z.infer<typeof UpdateProjectBody>;
