/**
 * Performance seed: one large board for load testing.
 *   - 6 users (perf0..perf5@demo.dev, password Demo1234!), perf0 owns the project
 *   - project "Perf Board": 6 columns, 8 labels, PERF_TASKS tasks (default 1500),
 *     ~1 label per task, comments on every 3rd task, activity log entries
 * Usage: npm run db:seed:perf -w @trello/api   (idempotent: recreates the project)
 */
import path from 'node:path';
import bcrypt from 'bcrypt';
import { config } from 'dotenv';
import { createPrismaClient } from '../src/db/prisma.js';

config({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });

const TASKS = Number(process.env['PERF_TASKS'] ?? 1500);
const prisma = createPrismaClient(process.env['DATABASE_URL'] ?? '');
const words = [
  'api',
  'login',
  'payment',
  'search',
  'design',
  'mobile',
  'cache',
  'report',
  'email',
  'docs',
];

async function main() {
  const passwordHash = await bcrypt.hash('Demo1234!', 10);
  const users = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      prisma.user.upsert({
        where: { email: `perf${i}@demo.dev` },
        update: {},
        create: { email: `perf${i}@demo.dev`, name: `Perf User ${i}`, passwordHash },
      }),
    ),
  );
  await prisma.project.deleteMany({
    where: { name: 'Perf Board', members: { some: { userId: users[0]!.id } } },
  });

  const project = await prisma.project.create({
    data: {
      name: 'Perf Board',
      description: `Load-testing board with ${TASKS} tasks`,
      members: {
        create: users.map((u, i) => ({ userId: u.id, role: i === 0 ? 'OWNER' : 'MEMBER' })),
      },
      columns: {
        create: ['Backlog', 'To Do', 'In Progress', 'Review', 'QA', 'Done'].map(
          (title, position) => ({
            title,
            position,
            isDone: title === 'Done',
          }),
        ),
      },
      labels: {
        create: words
          .slice(0, 8)
          .map((name, i) => ({ name, color: `#${(0x224488 + i * 0x101010).toString(16)}` })),
      },
    },
    include: { columns: { orderBy: { position: 'asc' } }, labels: true },
  });

  const now = Date.now();
  const perColumn = new Map<string, number>();
  const tasks = Array.from({ length: TASKS }, (_, i) => {
    const column = project.columns[i % project.columns.length]!;
    const position = perColumn.get(column.id) ?? 0;
    perColumn.set(column.id, position + 1);
    return {
      projectId: project.id,
      columnId: column.id,
      title: `Task ${i}: ${words[i % words.length]} ${words[(i * 7) % words.length]} improvement`,
      description: `Generated task #${i} about ${words[(i * 3) % words.length]}.`,
      priority: (['LOW', 'MEDIUM', 'HIGH'] as const)[i % 3],
      assigneeId: i % 5 === 0 ? null : users[i % users.length]!.id,
      createdById: users[0]!.id,
      dueDate: i % 4 === 0 ? new Date(now + ((i % 20) - 10) * 86_400_000) : null,
      completedAt: column.isDone ? new Date(now - (i % 10) * 86_400_000) : null,
      position,
    };
  });
  await prisma.task.createMany({ data: tasks });

  const created = await prisma.task.findMany({
    where: { projectId: project.id },
    select: { id: true },
  });
  await prisma.taskLabel.createMany({
    data: created.map((t, i) => ({
      taskId: t.id,
      labelId: project.labels[i % project.labels.length]!.id,
    })),
  });
  await prisma.comment.createMany({
    data: created
      .filter((_, i) => i % 3 === 0)
      .map((t, i) => ({
        taskId: t.id,
        authorId: users[i % users.length]!.id,
        body: `Comment ${i}`,
      })),
  });
  await prisma.activityLog.createMany({
    data: created.map((t) => ({
      projectId: project.id,
      taskId: t.id,
      actorId: users[0]!.id,
      action: 'task.created',
    })),
  });
  console.warn(`Perf board ${project.id} seeded with ${TASKS} tasks`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
