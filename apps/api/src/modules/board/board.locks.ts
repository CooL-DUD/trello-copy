import type { Prisma } from '../../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

/**
 * Row-level locks that serialise concurrent reorders (ADR 0003). Always locked in a
 * deterministic order (by id) to avoid deadlocks between two moves in opposite directions.
 */
export async function lockColumns(tx: Tx, columnIds: string[]): Promise<void> {
  const ids = [...new Set(columnIds)].sort();
  await tx.$queryRaw`SELECT id FROM columns WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
}

/** Locks the project row — used for operations that reorder columns. */
export async function lockProject(tx: Tx, projectId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM projects WHERE id = ${projectId}::uuid FOR UPDATE`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
