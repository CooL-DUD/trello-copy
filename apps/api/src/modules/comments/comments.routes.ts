import { Router } from 'express';
import { currentUserId, requireAuth } from '../../middleware/auth.js';
import { currentMembership, requireProjectRole } from '../../middleware/project-access.js';
import { validate } from '../../middleware/validate.js';
import { z } from '../../lib/zod.js';
import { authenticated, jsonContent, pickErrors, registry } from '../../openapi/registry.js';
import { TaskParams } from '../board/board.schemas.js';
import { CommentBody, CommentParams, CommentSchema } from './comments.schemas.js';
import * as service from './comments.service.js';

const tags = ['Comments'];
const base = '/projects/{projectId}/tasks/{taskId}/comments';
const CommentResponse = z.object({ comment: CommentSchema }).openapi('CommentResponse');

registry.registerPath({
  method: 'get',
  path: base,
  tags,
  security: authenticated,
  summary: 'Comments of a task (Viewer+)',
  request: { params: TaskParams },
  responses: {
    200: {
      description: 'Comments',
      content: jsonContent(z.object({ comments: z.array(CommentSchema) })),
    },
    ...pickErrors(401, 404),
  },
});
registry.registerPath({
  method: 'post',
  path: base,
  tags,
  security: authenticated,
  summary: 'Add a comment (Member+)',
  request: { params: TaskParams, body: { content: jsonContent(CommentBody) } },
  responses: {
    201: { description: 'Created', content: jsonContent(CommentResponse) },
    ...pickErrors(400, 401, 403, 404),
  },
});
registry.registerPath({
  method: 'patch',
  path: `${base}/{commentId}`,
  tags,
  security: authenticated,
  summary: 'Edit own comment (Member+)',
  request: { params: CommentParams, body: { content: jsonContent(CommentBody) } },
  responses: {
    200: { description: 'Updated', content: jsonContent(CommentResponse) },
    ...pickErrors(400, 401, 403, 404),
  },
});
registry.registerPath({
  method: 'delete',
  path: `${base}/{commentId}`,
  tags,
  security: authenticated,
  summary: 'Delete own comment (Member+)',
  request: { params: CommentParams },
  responses: { 204: { description: 'Deleted' }, ...pickErrors(401, 403, 404) },
});

/** Mounted at /api/projects/:projectId/tasks/:taskId/comments */
export function createCommentsRouter(): Router {
  const router = Router({ mergeParams: true });
  router.use(requireAuth);
  const ids = (req: Parameters<typeof currentUserId>[0]) => ({
    projectId: currentMembership(req).projectId,
    taskId: String(req.params['taskId']),
    userId: currentUserId(req),
  });

  router.get(
    '/',
    requireProjectRole('VIEWER'),
    validate({ params: TaskParams }),
    async (req, res) => {
      const { projectId, taskId } = ids(req);
      res.json({ comments: await service.listComments(projectId, taskId) });
    },
  );
  router.post(
    '/',
    requireProjectRole('MEMBER'),
    validate({ params: TaskParams, body: CommentBody }),
    async (req, res) => {
      const { projectId, taskId, userId } = ids(req);
      res
        .status(201)
        .json({ comment: await service.createComment(projectId, taskId, userId, req.body.body) });
    },
  );
  router.patch(
    '/:commentId',
    requireProjectRole('MEMBER'),
    validate({ params: CommentParams, body: CommentBody }),
    async (req, res) => {
      const { projectId, taskId, userId } = ids(req);
      const comment = await service.updateComment(
        projectId,
        taskId,
        String(req.params['commentId']),
        userId,
        req.body.body,
      );
      res.json({ comment });
    },
  );
  router.delete(
    '/:commentId',
    requireProjectRole('MEMBER'),
    validate({ params: CommentParams }),
    async (req, res) => {
      const { projectId, taskId, userId } = ids(req);
      await service.deleteComment(projectId, taskId, String(req.params['commentId']), userId);
      res.status(204).end();
    },
  );
  return router;
}
