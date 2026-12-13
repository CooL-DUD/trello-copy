import { Router } from 'express';
import { currentUserId, requireAuth } from '../../middleware/auth.js';
import { currentMembership, requireProjectRole } from '../../middleware/project-access.js';
import { validate } from '../../middleware/validate.js';
import { z } from '../../lib/zod.js';
import { authenticated, jsonContent, pickErrors, registry } from '../../openapi/registry.js';
import { ProjectIdParams } from '../projects/projects.schemas.js';
import {
  CreateInvitationBody,
  InvitationParams,
  InvitationSchema,
  ListProjectInvitationsQuery,
  ProjectInvitationParams,
} from './invitations.schemas.js';
import * as service from './invitations.service.js';

const tags = ['Invitations'];
const InvitationResponse = z.object({ invitation: InvitationSchema }).openapi('InvitationResponse');
const InvitationsResponse = z
  .object({ invitations: z.array(InvitationSchema) })
  .openapi('InvitationsResponse');

registry.registerPath({
  method: 'post',
  path: '/projects/{projectId}/invitations',
  tags,
  summary: 'Invite a registered user by email (Owner)',
  description:
    'Creates a PENDING invitation and notifies the invitee in real time. 404 if no user has this email, 409 if already a member or a pending invitation exists.',
  security: authenticated,
  request: { params: ProjectIdParams, body: { content: jsonContent(CreateInvitationBody) } },
  responses: {
    201: { description: 'Invitation created', content: jsonContent(InvitationResponse) },
    ...pickErrors(400, 401, 403, 404, 409),
  },
});
registry.registerPath({
  method: 'get',
  path: '/projects/{projectId}/invitations',
  tags,
  summary: 'Invitations of a project (Owner)',
  security: authenticated,
  request: { params: ProjectIdParams, query: ListProjectInvitationsQuery },
  responses: {
    200: { description: 'Invitations', content: jsonContent(InvitationsResponse) },
    ...pickErrors(401, 403, 404),
  },
});
registry.registerPath({
  method: 'delete',
  path: '/projects/{projectId}/invitations/{invitationId}',
  tags,
  summary: 'Revoke a pending invitation (Owner)',
  security: authenticated,
  request: { params: ProjectInvitationParams },
  responses: {
    200: { description: 'Revoked', content: jsonContent(InvitationResponse) },
    ...pickErrors(401, 403, 404, 409),
  },
});
registry.registerPath({
  method: 'get',
  path: '/invitations',
  tags,
  summary: 'My pending invitations (inbox)',
  security: authenticated,
  responses: {
    200: { description: 'Invitations', content: jsonContent(InvitationsResponse) },
    ...pickErrors(401),
  },
});
for (const action of ['accept', 'decline'] as const) {
  registry.registerPath({
    method: 'post',
    path: `/invitations/{invitationId}/${action}`,
    tags,
    summary:
      action === 'accept' ? 'Accept an invitation and join the project' : 'Decline an invitation',
    security: authenticated,
    request: { params: InvitationParams },
    responses: {
      200: { description: 'Done', content: jsonContent(InvitationResponse) },
      ...pickErrors(401, 404, 409),
    },
  });
}

/** Mounted at /api/projects/:projectId/invitations */
export function createProjectInvitationsRouter(): Router {
  const router = Router({ mergeParams: true });
  router.use(requireAuth, requireProjectRole('OWNER'));

  router.post('/', validate({ body: CreateInvitationBody }), async (req, res) => {
    const invitation = await service.createInvitation(
      currentMembership(req).projectId,
      currentUserId(req),
      req.body,
    );
    res.status(201).json({ invitation });
  });

  router.get('/', validate({ query: ListProjectInvitationsQuery }), async (req, res) => {
    const { status } = req.query as z.infer<typeof ListProjectInvitationsQuery>;
    res.json({
      invitations: await service.listProjectInvitations(currentMembership(req).projectId, status),
    });
  });

  router.delete(
    '/:invitationId',
    validate({ params: ProjectInvitationParams }),
    async (req, res) => {
      const invitation = await service.revokeInvitation(
        currentMembership(req).projectId,
        currentUserId(req),
        String(req.params['invitationId']),
      );
      res.json({ invitation });
    },
  );

  return router;
}

/** Mounted at /api/invitations — the invitee's side. */
export function createMyInvitationsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    res.json({ invitations: await service.listMyInvitations(currentUserId(req)) });
  });

  router.post('/:invitationId/accept', validate({ params: InvitationParams }), async (req, res) => {
    const invitation = await service.respondToInvitation(
      currentUserId(req),
      String(req.params['invitationId']),
      true,
    );
    res.json({ invitation });
  });

  router.post(
    '/:invitationId/decline',
    validate({ params: InvitationParams }),
    async (req, res) => {
      const invitation = await service.respondToInvitation(
        currentUserId(req),
        String(req.params['invitationId']),
        false,
      );
      res.json({ invitation });
    },
  );

  return router;
}
