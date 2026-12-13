import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AppError } from '../lib/errors.js';
import { validate } from './validate.js';

function run(schemas: Parameters<typeof validate>[0], req: Partial<Request>) {
  const next = vi.fn() as unknown as NextFunction & ReturnType<typeof vi.fn>;
  validate(schemas)(req as Request, {} as Response, next);
  return { req, next };
}

describe('validate middleware', () => {
  it('replaces body with parsed data and strips unknown keys', () => {
    const { req, next } = run(
      { body: z.object({ name: z.string().trim() }) },
      { body: { name: '  Alice ', admin: true } },
    );
    expect(next).toHaveBeenCalledWith();
    expect(req.body).toEqual({ name: 'Alice' });
  });

  it('coerces query parameters', () => {
    const { req } = run(
      { query: z.object({ page: z.coerce.number().int() }) },
      { query: { page: '3' } },
    );
    expect(req.query).toEqual({ page: 3 });
  });

  it('passes a 400 AppError with per-field details on failure', () => {
    const { next } = run(
      { body: z.object({ email: z.email() }), params: z.object({ id: z.uuid() }) },
      { body: { email: 'nope' }, params: { id: '1' } },
    );
    const err = next.mock.calls[0]?.[0] as AppError;
    expect(err).toBeInstanceOf(AppError);
    expect(err.status).toBe(400);
    expect(err.code).toBe('VALIDATION_ERROR');
    expect(err.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ location: 'body', path: 'email' }),
        expect.objectContaining({ location: 'params', path: 'id' }),
      ]),
    );
  });
});
