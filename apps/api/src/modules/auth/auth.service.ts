import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { env } from '../../config/env.js';
import { prisma } from '../../db/client.js';
import { AppError, conflict, notFound, unauthorized } from '../../lib/errors.js';
import type { ChangePasswordInput, LoginInput, RegisterInput } from './auth.schemas.js';
import {
  REFRESH_TTL_MS,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from './tokens.js';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  createdAt: Date;
}

export interface Session {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}

const publicUserSelect = { id: true, email: true, name: true, createdAt: true } as const;

// Pre-computed hash so that login with an unknown email takes as long as with a known one
// (prevents user enumeration through response timing).
const DUMMY_HASH = bcrypt.hashSync('timing-attack-dummy-password', 10);

async function issueSession(
  user: PublicUser,
  familyId: string = randomUUID(),
  userAgent?: string,
): Promise<Session> {
  const refreshToken = signRefreshToken(user.id, familyId);
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      familyId,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      userAgent: userAgent?.slice(0, 255),
    },
  });
  return { user, accessToken: signAccessToken(user.id), refreshToken };
}

export async function register(input: RegisterInput, userAgent?: string): Promise<Session> {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) throw conflict('An account with this email already exists');

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);
  const user = await prisma.user.create({
    data: { email: input.email, name: input.name, passwordHash },
    select: publicUserSelect,
  });
  return issueSession(user, undefined, userAgent);
}

export async function login(input: LoginInput, userAgent?: string): Promise<Session> {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  const valid = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }
  const { id, email, name, createdAt } = user;
  return issueSession({ id, email, name, createdAt }, undefined, userAgent);
}

/**
 * Refresh token rotation with reuse detection: every refresh token is single-use.
 * Presenting an already-rotated token means it was stolen, so the whole family is revoked.
 */
export async function refresh(token: string | undefined, userAgent?: string): Promise<Session> {
  const payload = token ? verifyRefreshToken(token) : null;
  if (!token || !payload) throw unauthorized('Invalid refresh token');

  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!stored || stored.userId !== payload.sub) throw unauthorized('Invalid refresh token');

  if (stored.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { familyId: stored.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw unauthorized('Refresh token reuse detected; please sign in again');
  }
  if (stored.expiresAt < new Date()) throw unauthorized('Refresh token expired');

  // Atomically mark as used; if another request rotated it concurrently, count is 0.
  const { count } = await prisma.refreshToken.updateMany({
    where: { id: stored.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (count === 0) throw unauthorized('Refresh token already used');

  const user = await prisma.user.findUnique({
    where: { id: stored.userId },
    select: publicUserSelect,
  });
  if (!user) throw unauthorized('User no longer exists');
  return issueSession(user, stored.familyId, userAgent);
}

export async function logout(token: string | undefined): Promise<void> {
  if (!token) return;
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function getUser(userId: string): Promise<PublicUser> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: publicUserSelect });
  if (!user) throw notFound('User not found');
  return user;
}

export async function updateProfile(userId: string, name: string): Promise<PublicUser> {
  return prisma.user.update({ where: { id: userId }, data: { name }, select: publicUserSelect });
}

/** Changes the password and signs out every other session. */
export async function changePassword(
  userId: string,
  input: ChangePasswordInput,
  userAgent?: string,
): Promise<Session> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound('User not found');
  if (!(await bcrypt.compare(input.currentPassword, user.passwordHash))) {
    throw new AppError(400, 'INVALID_CREDENTIALS', 'Current password is incorrect');
  }
  const passwordHash = await bcrypt.hash(input.newPassword, env.BCRYPT_ROUNDS);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
  const { id, email, name, createdAt } = user;
  return issueSession({ id, email, name, createdAt }, undefined, userAgent);
}

export function toUserDto(user: PublicUser) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt.toISOString(),
  };
}
