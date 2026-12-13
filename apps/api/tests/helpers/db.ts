import { createPrismaClient } from '../../src/db/prisma.js';

/** Prisma client bound to the test database (DATABASE_URL is overridden in vitest config). */
export const testPrisma = createPrismaClient(process.env['DATABASE_URL'] ?? '');

const TABLES = [
  'activity_logs',
  'comments',
  'task_labels',
  'labels',
  'tasks',
  'columns',
  'invitations',
  'project_members',
  'projects',
  'refresh_tokens',
  'users',
];

/** Removes all rows from every application table. */
export async function resetDatabase(): Promise<void> {
  await testPrisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
}

let counter = 0;

/** Inserts a user with a unique email. Password hash is a dummy value. */
export async function createUser(overrides: { email?: string; name?: string } = {}) {
  counter += 1;
  return testPrisma.user.create({
    data: {
      email: overrides.email ?? `user${counter}-${Date.now()}@test.dev`,
      name: overrides.name ?? `User ${counter}`,
      passwordHash: 'x',
    },
  });
}
