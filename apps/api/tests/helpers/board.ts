import type { Agent } from './auth.js';
import { testPrisma } from './db.js';

export async function getBoard(agent: Agent, projectId: string) {
  const res = await agent.get(`/api/projects/${projectId}/board`).expect(200);
  return res.body.board as {
    columns: {
      id: string;
      title: string;
      position: number;
      isDone: boolean;
      tasks: { id: string; title: string; position: number; version: number }[];
    }[];
    labels: { id: string; name: string }[];
  };
}

export async function createTask(
  agent: Agent,
  projectId: string,
  columnId: string,
  title: string,
  extra = {},
) {
  const res = await agent
    .post(`/api/projects/${projectId}/tasks`)
    .send({ columnId, title, ...extra })
    .expect(201);
  return res.body.task as { id: string; version: number; position: number; columnId: string };
}

/** Titles per column in board order, e.g. [['a','b'], [], ['c']]. */
export async function titles(projectId: string) {
  const columns = await testPrisma.column.findMany({
    where: { projectId },
    orderBy: { position: 'asc' },
    include: { tasks: { orderBy: { position: 'asc' } } },
  });
  return columns.map((c) => c.tasks.map((t) => t.title));
}

/** Asserts positions are dense 0..n-1 in every column. */
export async function positionsAreDense(projectId: string) {
  const columns = await testPrisma.column.findMany({
    where: { projectId },
    include: { tasks: { orderBy: { position: 'asc' } } },
  });
  return columns.every((c) => c.tasks.every((t, i) => t.position === i));
}
