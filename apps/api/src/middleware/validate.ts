import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { z } from 'zod';
import { badRequest } from '../lib/errors.js';

export interface RequestSchemas {
  params?: ZodType;
  query?: ZodType;
  body?: ZodType;
}

/**
 * Validates and coerces `req.params`, `req.query` and `req.body` with Zod.
 * On success the parsed values replace the originals (unknown keys stripped);
 * on failure a 400 VALIDATION_ERROR with per-field issues is raised.
 */
export function validate(schemas: RequestSchemas): RequestHandler {
  return (req, _res, next) => {
    const issues: { location: string; path: string; message: string }[] = [];
    const parsed: Partial<Record<keyof RequestSchemas, unknown>> = {};

    for (const location of ['params', 'query', 'body'] as const) {
      const schema = schemas[location];
      if (!schema) continue;
      const result = schema.safeParse(req[location] ?? {});
      if (result.success) {
        parsed[location] = result.data;
      } else {
        for (const issue of result.error.issues) {
          issues.push({ location, path: issue.path.join('.'), message: issue.message });
        }
      }
    }

    if (issues.length > 0) {
      next(badRequest('Request validation failed', issues));
      return;
    }

    if ('params' in parsed) req.params = parsed.params as typeof req.params;
    if ('body' in parsed) req.body = parsed.body;
    // Express 5 exposes req.query as a getter, so redefine it on the instance.
    if ('query' in parsed) {
      Object.defineProperty(req, 'query', { value: parsed.query, writable: true });
    }
    next();
  };
}

/** Reusable `:id`-style UUID path parameter schema. */
export const uuidParam = (name: string) => z.object({ [name]: z.uuid() });
