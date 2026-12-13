import { Router } from 'express';
import { currentUserId, requireAuth } from '../../middleware/auth.js';
import { currentMembership, requireProjectRole } from '../../middleware/project-access.js';
import { validate } from '../../middleware/validate.js';
import { forbidden } from '../../lib/errors.js';
import { z } from '../../lib/zod.js';
import { authenticated, jsonContent, pickErrors, registry } from '../../openapi/registry.js';
import {
  CreateProjectBody,
  ListProjectsQuery,
  MemberParams,
  MemberSchema,
  ProjectIdParams,
  ProjectSchema,
  UpdateMemberBody,
  UpdateProjectBody,
} from './projects.schemas.js';
import * as service from './projects.service.js';

const tags = ['Projects'];
const ProjectResponse = z.object({ project: ProjectSchema }).openapi('ProjectResponse');
const MembersResponse = z.object({ members: z.array(MemberSchema) }).openapi('MembersResponse');

registry.registerPath({
  method: 'get',
  path: '/projects',
  tags,
  summary: 'Projects the current user is a member of',
  security: authenticated,
  request: { query: ListProjectsQuery },
  responses: {
    200: {
      description: 'Projects',
      content: jsonContent(z.object({ projects: z.array(ProjectSchema) })),
    },
    ...pickErrors(401),
  },
});
registry.registerPath({
  method: 'post',
  path: '/projects',
  tags,
  summary: 'Create a project (caller becomes Owner; default columns and labels are created)',
  security: authenticated,
  request: { body: { content: jsonContent(CreateProjectBody) } },
  responses: {
    201: { description: 'Created', content: jsonContent(ProjectResponse) },
    ...pickErrors(400, 401),
  },
});
registry.registerPath({
  method: 'get',
  path: '/projects/{projectId}',
  tags,
  summary: 'Project details (any member)',
  security: authenticated,
  request: { params: ProjectIdParams },
  responses: {
    200: { description: 'Project', content: jsonContent(ProjectResponse) },
    ...pickErrors(401, 404),
  },
});
registry.registerPath({
  method: 'patch',
  path: '/projects/{projectId}',
  tags,
  summary: 'Rename / describe / archive / unarchive (Owner)',
  security: authenticated,
  request: { params: ProjectIdParams, body: { content: jsonContent(UpdateProjectBody) } },
  responses: {
    200: { description: 'Updated', content: jsonContent(ProjectResponse) },
    ...pickErrors(400, 401, 403, 404),
  },
});
registry.registerPath({
  method: 'delete',
  path: '/projects/{projectId}',
  tags,
  summary: 'Delete project with all data (Owner)',
  security: authenticated,
  request: { params: ProjectIdParams },
  responses: { 204: { description: 'Deleted' }, ...pickErrors(401, 403, 404) },
});
registry.registerPath({
  method: 'get',
  path: '/projects/{projectId}/members',
  tags,
  summary: 'Project members (any member)',
  security: authenticated,
  request: { params: ProjectIdParams },
  responses: {
    200: { description: 'Members', content: jsonContent(MembersResponse) },
    ...pickErrors(401, 404),
  },
});
registry.registerPath({
  method: 'patch',
  path: '/projects/{projectId}/members/{userId}',
  tags,
  summary: 'Change member role (Owner). The last owner cannot be demoted.',
  security: authenticated,
  request: { params: MemberParams, body: { content: jsonContent(UpdateMemberBody) } },
  responses: {
    200: { description: 'Updated members', content: jsonContent(MembersResponse) },
    ...pickErrors(400, 401, 403, 404, 409),
  },
});
registry.registerPath({
  method: 'delete',
  path: '/projects/{projectId}/members/{userId}',
  tags,
  summary: 'Remove a member (Owner) or leave the project (self)',
  security: authenticated,
  request: { params: MemberParams },
  responses: { 204: { description: 'Removed' }, ...pickErrors(401, 403, 404, 409) },
});

export function createProjectsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', validate({ query: ListProjectsQuery }), async (req, res) => {
    const { archived } = req.query as unknown as z.infer<typeof ListProjectsQuery>;
    res.json({ projects: await service.listProjects(currentUserId(req), archived) });
  });

  router.post('/', validate({ body: CreateProjectBody }), async (req, res) => {
    const project = await service.createProject(currentUserId(req), req.body);
    res.status(201).json({ project });
  });

  router.get('/:projectId', requireProjectRole('VIEWER'), async (req, res) => {
    const { projectId, role } = currentMembership(req);
    res.json({ project: await service.getProject(projectId, role) });
  });

  router.patch(
    '/:projectId',
    requireProjectRole('OWNER', { allowArchived: true }),
    validate({ params: ProjectIdParams, body: UpdateProjectBody }),
    async (req, res) => {
      const { projectId } = currentMembership(req);
      const body = req.body as z.infer<typeof UpdateProjectBody>;
      // While archived, only unarchiving is allowed.
      if (currentMembership(req).archived && !(body.archived === false)) {
        throw forbidden('Project is archived; unarchive it to make changes');
      }
      res.json({ project: await service.updateProject(projectId, currentUserId(req), body) });
    },
  );

  router.delete(
    '/:projectId',
    requireProjectRole('OWNER', { allowArchived: true }),
    async (req, res) => {
      await service.deleteProject(currentMembership(req).projectId, currentUserId(req));
      res.status(204).end();
    },
  );

  router.get('/:projectId/members', requireProjectRole('VIEWER'), async (req, res) => {
    res.json({ members: await service.listMembers(currentMembership(req).projectId) });
  });

  router.patch(
    '/:projectId/members/:userId',
    requireProjectRole('OWNER'),
    validate({ params: MemberParams, body: UpdateMemberBody }),
    async (req, res) => {
      const { projectId } = currentMembership(req);
      await service.changeMemberRole(
        projectId,
        currentUserId(req),
        String(req.params['userId']),
        req.body.role,
      );
      res.json({ members: await service.listMembers(projectId) });
    },
  );

  router.delete(
    '/:projectId/members/:userId',
    requireProjectRole('VIEWER', { allowArchived: false }),
    validate({ params: MemberParams }),
    async (req, res) => {
      const { projectId, role } = currentMembership(req);
      const userId = String(req.params['userId']);
      const self = userId === currentUserId(req);
      if (!self && role !== 'OWNER') throw forbidden('Only owners can remove other members');
      await service.removeMember(projectId, currentUserId(req), userId);
      res.status(204).end();
    },
  );

  return router;
}
