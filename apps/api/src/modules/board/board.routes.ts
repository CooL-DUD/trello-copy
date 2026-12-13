import { Router } from 'express';
import { currentUserId, requireAuth } from '../../middleware/auth.js';
import { currentMembership, requireProjectRole } from '../../middleware/project-access.js';
import { validate } from '../../middleware/validate.js';
import { z } from '../../lib/zod.js';
import { authenticated, jsonContent, pickErrors, registry } from '../../openapi/registry.js';
import { ProjectIdParams } from '../projects/projects.schemas.js';
import {
  ActivitySchema,
  BoardQuery,
  ColumnTasksQuery,
  BoardSchema,
  ColumnParams,
  ColumnSchema,
  CreateColumnBody,
  CreateLabelBody,
  CreateTaskBody,
  DeleteColumnQuery,
  DeleteTaskQuery,
  LabelParams,
  LabelSchema,
  MoveColumnBody,
  MoveTaskBody,
  TaskDetailSchema,
  TaskParams,
  TaskSummarySchema,
  UpdateColumnBody,
  UpdateLabelBody,
  UpdateTaskBody,
} from './board.schemas.js';
import { getBoardJson, getColumnTasksJson } from './board.query.js';
import * as boardService from './board.service.js';
import * as columns from './columns.service.js';
import * as labels from './labels.service.js';
import * as tasks from './tasks.service.js';

// ---------- OpenAPI ----------
const P = '/projects/{projectId}';
const security = authenticated;
const TaskResponse = z.object({ task: TaskDetailSchema }).openapi('TaskResponse');
const ColumnResponse = z.object({ column: ColumnSchema }).openapi('ColumnResponse');
const LabelResponse = z.object({ label: LabelSchema }).openapi('LabelResponse');
const ok = (description: string, schema: z.ZodType) => ({
  description,
  content: jsonContent(schema),
});
const write = pickErrors(400, 401, 403, 404);

registry.registerPath({
  method: 'get',
  path: `${P}/board`,
  tags: ['Board'],
  security,
  summary: 'Board: ordered columns with task summaries and project labels (Viewer+)',
  request: { params: ProjectIdParams, query: BoardQuery },
  responses: { 200: ok('Board', z.object({ board: BoardSchema })), ...pickErrors(400, 401, 404) },
});
registry.registerPath({
  method: 'get',
  path: `${P}/columns/{columnId}/tasks`,
  tags: ['Board'],
  security,
  summary: 'Next page of tasks of one column ("show more"), same filters as the board',
  request: { params: ColumnParams, query: ColumnTasksQuery },
  responses: {
    200: ok('Tasks', z.object({ tasks: z.array(TaskSummarySchema) })),
    ...pickErrors(400, 401, 404),
  },
});
registry.registerPath({
  method: 'get',
  path: `${P}/activity`,
  tags: ['Board'],
  security,
  summary: 'Latest project activity (Viewer+)',
  request: { params: ProjectIdParams },
  responses: {
    200: ok('Activity', z.object({ activity: z.array(ActivitySchema) })),
    ...pickErrors(401, 404),
  },
});
registry.registerPath({
  method: 'post',
  path: `${P}/columns`,
  tags: ['Columns'],
  security,
  summary: 'Add a column at the end (Member+)',
  request: { params: ProjectIdParams, body: { content: jsonContent(CreateColumnBody) } },
  responses: { 201: ok('Created', ColumnResponse), ...write },
});
registry.registerPath({
  method: 'patch',
  path: `${P}/columns/{columnId}`,
  tags: ['Columns'],
  security,
  summary: 'Rename / mark as done column (Member+)',
  request: { params: ColumnParams, body: { content: jsonContent(UpdateColumnBody) } },
  responses: { 200: ok('Updated', ColumnResponse), ...write },
});
registry.registerPath({
  method: 'post',
  path: `${P}/columns/{columnId}/move`,
  tags: ['Columns'],
  security,
  summary: 'Reorder a column (Member+)',
  request: { params: ColumnParams, body: { content: jsonContent(MoveColumnBody) } },
  responses: { 200: ok('New order', z.object({ columns: z.array(ColumnSchema) })), ...write },
});
registry.registerPath({
  method: 'delete',
  path: `${P}/columns/{columnId}`,
  tags: ['Columns'],
  security,
  summary: 'Delete a column (Member+). Non-empty columns need force=true, otherwise 409.',
  request: { params: ColumnParams, query: DeleteColumnQuery },
  responses: { 204: { description: 'Deleted' }, ...pickErrors(401, 403, 404, 409) },
});
registry.registerPath({
  method: 'get',
  path: `${P}/labels`,
  tags: ['Labels'],
  security,
  summary: 'Project labels (Viewer+)',
  request: { params: ProjectIdParams },
  responses: {
    200: ok('Labels', z.object({ labels: z.array(LabelSchema) })),
    ...pickErrors(401, 404),
  },
});
registry.registerPath({
  method: 'post',
  path: `${P}/labels`,
  tags: ['Labels'],
  security,
  summary: 'Create a label (Member+)',
  request: { params: ProjectIdParams, body: { content: jsonContent(CreateLabelBody) } },
  responses: { 201: ok('Created', LabelResponse), ...write, ...pickErrors(409) },
});
registry.registerPath({
  method: 'patch',
  path: `${P}/labels/{labelId}`,
  tags: ['Labels'],
  security,
  summary: 'Update a label (Member+)',
  request: { params: LabelParams, body: { content: jsonContent(UpdateLabelBody) } },
  responses: { 200: ok('Updated', LabelResponse), ...write, ...pickErrors(409) },
});
registry.registerPath({
  method: 'delete',
  path: `${P}/labels/{labelId}`,
  tags: ['Labels'],
  security,
  summary: 'Delete a label (Member+)',
  request: { params: LabelParams },
  responses: { 204: { description: 'Deleted' }, ...write },
});
registry.registerPath({
  method: 'post',
  path: `${P}/tasks`,
  tags: ['Tasks'],
  security,
  summary: 'Create a task at the end of a column (Member+)',
  request: { params: ProjectIdParams, body: { content: jsonContent(CreateTaskBody) } },
  responses: { 201: ok('Created', TaskResponse), ...write },
});
registry.registerPath({
  method: 'get',
  path: `${P}/tasks/{taskId}`,
  tags: ['Tasks'],
  security,
  summary: 'Task details (Viewer+)',
  request: { params: TaskParams },
  responses: { 200: ok('Task', TaskResponse), ...pickErrors(401, 404) },
});
registry.registerPath({
  method: 'patch',
  path: `${P}/tasks/{taskId}`,
  tags: ['Tasks'],
  security,
  summary: 'Update a task (Member+) with optimistic locking',
  description:
    'Send the `version` you last saw. If the task changed meanwhile the API answers **409 VERSION_CONFLICT** with `details.task` holding the current state.',
  request: { params: TaskParams, body: { content: jsonContent(UpdateTaskBody) } },
  responses: { 200: ok('Updated', TaskResponse), ...write, ...pickErrors(409) },
});
registry.registerPath({
  method: 'post',
  path: `${P}/tasks/{taskId}/move`,
  tags: ['Tasks'],
  security,
  summary: 'Move a task within/between columns (Member+, transactional, optimistic locking)',
  request: { params: TaskParams, body: { content: jsonContent(MoveTaskBody) } },
  responses: { 200: ok('Moved', TaskResponse), ...write, ...pickErrors(409) },
});
registry.registerPath({
  method: 'delete',
  path: `${P}/tasks/{taskId}`,
  tags: ['Tasks'],
  security,
  summary: 'Delete a task (Member+)',
  request: { params: TaskParams, query: DeleteTaskQuery },
  responses: { 204: { description: 'Deleted' }, ...write, ...pickErrors(409) },
});
registry.registerPath({
  method: 'get',
  path: `${P}/tasks/{taskId}/activity`,
  tags: ['Tasks'],
  security,
  summary: 'Task change history (Viewer+)',
  request: { params: TaskParams },
  responses: {
    200: ok('Activity', z.object({ activity: z.array(ActivitySchema) })),
    ...pickErrors(401, 404),
  },
});

// ---------- routes ----------
const viewer = requireProjectRole('VIEWER');
const member = requireProjectRole('MEMBER');
const ctx = (req: Parameters<typeof currentUserId>[0]) => ({
  projectId: currentMembership(req).projectId,
  userId: currentUserId(req),
});
const param = (req: { params: Record<string, unknown> }, name: string) => String(req.params[name]);

/** Mounted at /api/projects/:projectId */
export function createBoardRouter(): Router {
  const router = Router({ mergeParams: true });
  router.use(requireAuth);

  router.get('/board', viewer, validate({ query: BoardQuery }), async (req, res) => {
    const { limit, ...filters } = req.query as unknown as z.infer<typeof BoardQuery>;
    // The JSON document is produced by PostgreSQL; send it without re-serialising.
    const board = await getBoardJson(ctx(req).projectId, filters, limit);
    res.type('application/json').send(`{"board":${board}}`);
  });
  router.get(
    '/columns/:columnId/tasks',
    viewer,
    validate({ params: ColumnParams, query: ColumnTasksQuery }),
    async (req, res) => {
      const { offset, limit, ...filters } = req.query as unknown as z.infer<
        typeof ColumnTasksQuery
      >;
      const tasks = await getColumnTasksJson(
        ctx(req).projectId,
        param(req, 'columnId'),
        filters,
        offset,
        limit,
      );
      res.type('application/json').send(`{"tasks":${tasks}}`);
    },
  );
  router.get('/activity', viewer, async (req, res) => {
    res.json({ activity: await boardService.getActivity(ctx(req).projectId) });
  });

  // columns
  router.post('/columns', member, validate({ body: CreateColumnBody }), async (req, res) => {
    const { projectId, userId } = ctx(req);
    res.status(201).json({ column: await columns.createColumn(projectId, userId, req.body) });
  });
  router.patch(
    '/columns/:columnId',
    member,
    validate({ params: ColumnParams, body: UpdateColumnBody }),
    async (req, res) => {
      const { projectId, userId } = ctx(req);
      res.json({
        column: await columns.updateColumn(projectId, userId, param(req, 'columnId'), req.body),
      });
    },
  );
  router.post(
    '/columns/:columnId/move',
    member,
    validate({ params: ColumnParams, body: MoveColumnBody }),
    async (req, res) => {
      const { projectId, userId } = ctx(req);
      res.json({
        columns: await columns.moveColumn(
          projectId,
          userId,
          param(req, 'columnId'),
          req.body.position,
        ),
      });
    },
  );
  router.delete(
    '/columns/:columnId',
    member,
    validate({ params: ColumnParams, query: DeleteColumnQuery }),
    async (req, res) => {
      const { projectId, userId } = ctx(req);
      const { force } = req.query as unknown as z.infer<typeof DeleteColumnQuery>;
      await columns.deleteColumn(projectId, userId, param(req, 'columnId'), force);
      res.status(204).end();
    },
  );

  // labels
  router.get('/labels', viewer, async (req, res) => {
    res.json({ labels: await labels.listLabels(ctx(req).projectId) });
  });
  router.post('/labels', member, validate({ body: CreateLabelBody }), async (req, res) => {
    const { projectId, userId } = ctx(req);
    res.status(201).json({ label: await labels.createLabel(projectId, userId, req.body) });
  });
  router.patch(
    '/labels/:labelId',
    member,
    validate({ params: LabelParams, body: UpdateLabelBody }),
    async (req, res) => {
      const { projectId, userId } = ctx(req);
      res.json({
        label: await labels.updateLabel(projectId, userId, param(req, 'labelId'), req.body),
      });
    },
  );
  router.delete('/labels/:labelId', member, validate({ params: LabelParams }), async (req, res) => {
    const { projectId, userId } = ctx(req);
    await labels.deleteLabel(projectId, userId, param(req, 'labelId'));
    res.status(204).end();
  });

  // tasks
  router.post('/tasks', member, validate({ body: CreateTaskBody }), async (req, res) => {
    const { projectId, userId } = ctx(req);
    res.status(201).json({ task: await tasks.createTask(projectId, userId, req.body) });
  });
  router.get('/tasks/:taskId', viewer, validate({ params: TaskParams }), async (req, res) => {
    res.json({ task: await tasks.getTask(ctx(req).projectId, param(req, 'taskId')) });
  });
  router.patch(
    '/tasks/:taskId',
    member,
    validate({ params: TaskParams, body: UpdateTaskBody }),
    async (req, res) => {
      const { projectId, userId } = ctx(req);
      res.json({ task: await tasks.updateTask(projectId, userId, param(req, 'taskId'), req.body) });
    },
  );
  router.post(
    '/tasks/:taskId/move',
    member,
    validate({ params: TaskParams, body: MoveTaskBody }),
    async (req, res) => {
      const { projectId, userId } = ctx(req);
      res.json({ task: await tasks.moveTask(projectId, userId, param(req, 'taskId'), req.body) });
    },
  );
  router.delete(
    '/tasks/:taskId',
    member,
    validate({ params: TaskParams, query: DeleteTaskQuery }),
    async (req, res) => {
      const { projectId, userId } = ctx(req);
      const { version } = req.query as z.infer<typeof DeleteTaskQuery>;
      await tasks.deleteTask(projectId, userId, param(req, 'taskId'), version);
      res.status(204).end();
    },
  );
  router.get(
    '/tasks/:taskId/activity',
    viewer,
    validate({ params: TaskParams }),
    async (req, res) => {
      const { projectId } = ctx(req);
      const taskId = param(req, 'taskId');
      await tasks.getTask(projectId, taskId); // 404 for tasks of other projects
      res.json({ activity: await boardService.getActivity(projectId, taskId) });
    },
  );

  return router;
}
