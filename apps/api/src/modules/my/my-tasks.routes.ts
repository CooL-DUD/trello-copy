import { Router } from 'express';
import { currentUserId, requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { authenticated, jsonContent, pickErrors, registry } from '../../openapi/registry.js';
import { MyTaskSchema, MyTasksQuery, PageSchema, type MyTasksParams } from './my-tasks.schemas.js';
import { listMyTasks } from './my-tasks.service.js';

registry.registerPath({
  method: 'get',
  path: '/me/tasks',
  tags: ['My tasks'],
  security: authenticated,
  summary: 'Tasks assigned to me across all active projects (paginated)',
  request: { query: MyTasksQuery },
  responses: {
    200: {
      description: 'Page of tasks',
      content: jsonContent(PageSchema(MyTaskSchema, 'MyTasksPage')),
    },
    ...pickErrors(400, 401),
  },
});

export function createMyTasksRouter(): Router {
  const router = Router();
  router.get('/tasks', requireAuth, validate({ query: MyTasksQuery }), async (req, res) => {
    res.json(await listMyTasks(currentUserId(req), req.query as unknown as MyTasksParams));
  });
  return router;
}
