import type { CookieOptions, Response } from 'express';
import { env } from '../../config/env.js';
import { ACCESS_TTL_MS, REFRESH_TTL_MS } from './tokens.js';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';

const base: CookieOptions = { httpOnly: true, secure: env.COOKIE_SECURE };

/** Access token: sent with every API and Socket.IO request. */
const accessOptions: CookieOptions = { ...base, sameSite: 'lax', path: '/' };
/** Refresh token: only ever sent to the auth endpoints, never cross-site. */
const refreshOptions: CookieOptions = { ...base, sameSite: 'strict', path: '/api/auth' };

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  res.cookie(ACCESS_COOKIE, accessToken, { ...accessOptions, maxAge: ACCESS_TTL_MS });
  res.cookie(REFRESH_COOKIE, refreshToken, { ...refreshOptions, maxAge: REFRESH_TTL_MS });
}

export function clearAuthCookies(res: Response): void {
  res.clearCookie(ACCESS_COOKIE, accessOptions);
  res.clearCookie(REFRESH_COOKIE, refreshOptions);
}
