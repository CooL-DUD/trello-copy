import { randomUUID } from 'node:crypto';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createBoardRouter } from './modules/board/board.routes.js';
import { createCommentsRouter } from './modules/comments/comments.routes.js';
import {
  createMyInvitationsRouter,
  createProjectInvitationsRouter,
} from './modules/invitations/invitations.routes.js';
import { createMyTasksRouter } from './modules/my/my-tasks.routes.js';
import { createProjectsRouter } from './modules/projects/projects.routes.js';
import { createStatsRouter } from './modules/stats/stats.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { getOpenApiDocument } from './openapi/document.js';

export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');
  if (env.TRUST_PROXY) app.set('trust proxy', 1);

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id = typeof incoming === 'string' && incoming.length <= 64 ? incoming : randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === '/health' },
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url,
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGINS,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    }),
  );
  // gzip responses > 1 KB (a 1500-task board shrinks from ~700 KB to ~60 KB).
  app.use(compression({ threshold: 1024 }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', csrfProtection(env.CORS_ORIGINS));

  // Health probe at the root (for Docker/orchestrators) and under /api.
  app.use(healthRouter);
  app.use('/api', healthRouter);

  app.use('/api/auth', createAuthRouter());
  app.use('/api/projects/:projectId/invitations', createProjectInvitationsRouter());
  app.use('/api/projects/:projectId/tasks/:taskId/comments', createCommentsRouter());
  app.use('/api/projects/:projectId', createBoardRouter());
  app.use('/api/projects/:projectId', createStatsRouter());
  app.use('/api/projects', createProjectsRouter());
  app.use('/api/invitations', createMyInvitationsRouter());
  app.use('/api/me', createMyTasksRouter());

  // API documentation.
  app.get('/api/docs/openapi.json', (_req, res) => {
    res.json(getOpenApiDocument());
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(getOpenApiDocument()));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
