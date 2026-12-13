import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * CSRF defence (see docs/adr/0005): cookies are SameSite (Lax/Strict) and every
 * state-changing request coming from a browser must carry an Origin (or Referer)
 * header that belongs to the allow-list. Browsers always attach Origin to cross-site
 * POST/PATCH/DELETE requests, so a forged request from another site is rejected.
 * Requests without both headers come from non-browser clients, which cannot ride on
 * a victim's cookies, and are allowed.
 */
export function csrfProtection(allowedOrigins: string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }
    const origin = originOf(req.headers.origin) ?? originOf(req.headers.referer);
    const hasHeader = Boolean(req.headers.origin ?? req.headers.referer);
    if (hasHeader && (!origin || !allowed.has(origin))) {
      next(new AppError(403, 'CSRF_REJECTED', 'Cross-site request rejected'));
      return;
    }
    next();
  };
}
