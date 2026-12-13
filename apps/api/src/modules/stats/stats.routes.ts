import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { currentMembership, requireProjectRole } from '../../middleware/project-access.js';
import { z } from '../../lib/zod.js';
import { authenticated, jsonContent, pickErrors, registry } from '../../openapi/registry.js';
import { PrioritySchema } from '../board/board.schemas.js';
import { ProjectIdParams } from '../projects/projects.schemas.js';
import { getProjectStats } from './stats.service.js';

const UserRef = z.object({ id: z.uuid(), name: z.string() });
const StatsSchema = z
  .object({
    totals: z.object({
      total: z.number(),
      open: z.number(),
      done: z.number(),
      overdue: z.number(),
      completedLastWeek: z.number(),
    }),
    byStatus: z.array(
      z.object({ columnId: z.uuid(), title: z.string(), isDone: z.boolean(), count: z.number() }),
    ),
    byAssignee: z.array(
      z.object({
        assignee: UserRef.nullable(),
        total: z.number(),
        open: z.number(),
        overdue: z.number(),
      }),
    ),
    byPriority: z.array(z.object({ priority: PrioritySchema, count: z.number() })),
    completedPerDay: z.array(z.object({ date: z.string(), count: z.number() })),
    overdueTasks: z.array(
      z.object({
        id: z.uuid(),
        title: z.string(),
        dueDate: z.string(),
        assignee: UserRef.nullable(),
      }),
    ),
  })
  .openapi('ProjectStats');

registry.registerPath({
  method: 'get',
  path: '/projects/{projectId}/stats',
  tags: ['Statistics'],
  security: authenticated,
  summary: 'Project statistics aggregated on the server (Viewer+)',
  request: { params: ProjectIdParams },
  responses: {
    200: { description: 'Statistics', content: jsonContent(z.object({ stats: StatsSchema })) },
    ...pickErrors(401, 404),
  },
});

/** Mounted at /api/projects/:projectId */
export function createStatsRouter(): Router {
  const router = Router({ mergeParams: true });
  router.get('/stats', requireAuth, requireProjectRole('VIEWER'), async (req, res) => {
    res.json({ stats: await getProjectStats(currentMembership(req).projectId) });
  });
  return router;
}
