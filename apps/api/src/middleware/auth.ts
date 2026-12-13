import type { RequestHandler } from 'express';
import { unauthorized } from '../lib/errors.js';
import { ACCESS_COOKIE } from '../modules/auth/cookies.js';
import { verifyAccessToken } from '../modules/auth/tokens.js';

/** Requires a valid access token cookie; sets `req.user`. */
export const requireAuth: RequestHandler = (req, _res, next) => {
  const token: unknown = req.cookies?.[ACCESS_COOKIE];
  const payload = typeof token === 'string' ? verifyAccessToken(token) : null;
  if (!payload) {
    next(unauthorized());
    return;
  }
  req.user = { id: payload.sub };
  next();
};

/** Returns the authenticated user id (use only after `requireAuth`). */
export function currentUserId(req: Parameters<RequestHandler>[0]): string {
  if (!req.user) throw unauthorized();
  return req.user.id;
}
