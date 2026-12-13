import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { Prisma } from '../generated/prisma/client.js';
import { AppError, conflict } from '../lib/errors.js';
import { toAppError } from './error-handler.js';

describe('toAppError', () => {
  it('keeps AppError as is', () => {
    const err = conflict('dup');
    expect(toAppError(err)).toBe(err);
  });

  it('maps ZodError to 400 VALIDATION_ERROR', () => {
    const result = z.object({ a: z.string() }).safeParse({});
    const err = toAppError(result.error);
    expect(err).toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
  });

  it('maps Prisma unique violation to 409 and missing record to 404', () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError('x', {
      code: 'P2002',
      clientVersion: '7',
    });
    const p2025 = new Prisma.PrismaClientKnownRequestError('x', {
      code: 'P2025',
      clientVersion: '7',
    });
    expect(toAppError(p2002).status).toBe(409);
    expect(toAppError(p2025).status).toBe(404);
  });

  it('hides unknown errors behind a generic 500', () => {
    const err = toAppError(new Error('db password is hunter2'));
    expect(err).toBeInstanceOf(AppError);
    expect(err.status).toBe(500);
    expect(err.message).not.toContain('hunter2');
  });
});
