import { Router } from 'express';
import { prisma } from '../../db/client.js';
import { z } from '../../lib/zod.js';
import { registry } from '../../openapi/registry.js';

const HealthSchema = registry.register(
  'Health',
  z.object({
    status: z.enum(['ok', 'error']),
    uptime: z.number().openapi({ description: 'Process uptime in seconds' }),
    timestamp: z.string(),
    checks: z.object({ database: z.enum(['up', 'down']) }),
  }),
);

registry.registerPath({
  method: 'get',
  path: '/health',
  tags: ['System'],
  summary: 'Liveness/readiness probe (also served at /health)',
  responses: {
    200: {
      description: 'Service healthy',
      content: { 'application/json': { schema: HealthSchema } },
    },
    503: {
      description: 'Database unavailable',
      content: { 'application/json': { schema: HealthSchema } },
    },
  },
});

export const healthRouter = Router();

healthRouter.get('/health', async (_req, res) => {
  let database: 'up' | 'down' = 'up';
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    database = 'down';
  }
  const ok = database === 'up';
  res.status(ok ? 200 : 503).json({
    status: ok ? 'ok' : 'error',
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    checks: { database },
  });
});
