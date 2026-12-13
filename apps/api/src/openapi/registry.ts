import { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { z } from '../lib/zod.js';

/** Shared registry: every module registers its schemas and paths here. */
export const registry = new OpenAPIRegistry();

export const ErrorResponseSchema = registry.register(
  'ErrorResponse',
  z
    .object({
      error: z.object({
        code: z.string().openapi({ example: 'VALIDATION_ERROR' }),
        message: z.string().openapi({ example: 'Request validation failed' }),
        details: z.unknown().optional(),
        requestId: z.string().optional(),
      }),
    })
    .openapi({ description: 'Unified error format for every non-2xx response' }),
);

const errorContent = { 'application/json': { schema: ErrorResponseSchema } };

/** Standard error responses to spread into `responses` of a path definition. */
export const errorResponses = {
  400: { description: 'Validation error', content: errorContent },
  401: { description: 'Not authenticated', content: errorContent },
  403: {
    description: 'Forbidden (insufficient project role or CSRF check failed)',
    content: errorContent,
  },
  404: { description: 'Not found', content: errorContent },
  409: { description: 'Conflict', content: errorContent },
  429: { description: 'Too many requests', content: errorContent },
} as const;

export const pickErrors = (...codes: (keyof typeof errorResponses)[]) =>
  Object.fromEntries(codes.map((c) => [c, errorResponses[c]]));

export const cookieAuth = registry.registerComponent('securitySchemes', 'cookieAuth', {
  type: 'apiKey',
  in: 'cookie',
  name: 'access_token',
});

/** Security requirement for endpoints that need an authenticated user. */
export const authenticated = [{ [cookieAuth.name]: [] }];

export const jsonContent = <T>(schema: T) => ({ 'application/json': { schema } });
