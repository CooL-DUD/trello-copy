import { OpenApiGeneratorV3 } from '@asteasolutions/zod-to-openapi';
import { registry } from './registry.js';

let cached: ReturnType<OpenApiGeneratorV3['generateDocument']> | undefined;

/** Builds the OpenAPI 3.0 document from all registered Zod schemas and paths. */
export function getOpenApiDocument() {
  cached ??= new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'Trello Copy API',
      version: '1.0.0',
      description:
        'REST API of the real-time project management board. Authentication uses httpOnly ' +
        'cookies (`access_token`, `refresh_token`). Every error has the shape `{ error: { code, message, details?, requestId? } }`.',
    },
    servers: [{ url: '/api' }],
  });
  return cached;
}
