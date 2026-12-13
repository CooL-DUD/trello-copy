import { env } from '../config/env.js';
import { createPrismaClient } from './prisma.js';

/** Application-wide Prisma client (one connection pool per process). */
export const prisma = createPrismaClient(env.DATABASE_URL);
