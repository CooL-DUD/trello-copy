import { createHash, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { durationToMs } from '../../lib/duration.js';

export const ACCESS_TTL_MS = durationToMs(env.JWT_ACCESS_TTL);
export const REFRESH_TTL_MS = durationToMs(env.JWT_REFRESH_TTL);

const ISSUER = 'trello-copy';

export interface AccessPayload {
  sub: string;
  type: 'access';
}

export interface RefreshPayload {
  sub: string;
  type: 'refresh';
  fam: string;
  jti: string;
}

export function signAccessToken(userId: string): string {
  return jwt.sign({ type: 'access' }, env.JWT_ACCESS_SECRET, {
    subject: userId,
    expiresIn: Math.floor(ACCESS_TTL_MS / 1000),
    issuer: ISSUER,
    algorithm: 'HS256',
  });
}

export function signRefreshToken(userId: string, familyId: string): string {
  return jwt.sign({ type: 'refresh', fam: familyId }, env.JWT_REFRESH_SECRET, {
    subject: userId,
    jwtid: randomUUID(),
    expiresIn: Math.floor(REFRESH_TTL_MS / 1000),
    issuer: ISSUER,
    algorithm: 'HS256',
  });
}

/** Returns the payload or `null` for invalid/expired/wrong-type tokens. */
export function verifyAccessToken(token: string): AccessPayload | null {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      issuer: ISSUER,
      algorithms: ['HS256'],
    }) as jwt.JwtPayload;
    if (payload['type'] !== 'access' || typeof payload.sub !== 'string') return null;
    return { sub: payload.sub, type: 'access' };
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token: string): RefreshPayload | null {
  try {
    const payload = jwt.verify(token, env.JWT_REFRESH_SECRET, {
      issuer: ISSUER,
      algorithms: ['HS256'],
    }) as jwt.JwtPayload;
    if (
      payload['type'] !== 'refresh' ||
      typeof payload.sub !== 'string' ||
      typeof payload['fam'] !== 'string' ||
      typeof payload.jti !== 'string'
    ) {
      return null;
    }
    return { sub: payload.sub, type: 'refresh', fam: payload['fam'], jti: payload.jti };
  } catch {
    return null;
  }
}

/** Refresh tokens are stored as SHA-256 hashes so a DB leak does not leak usable tokens. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
