/**
 * Demo seed: one account per project role plus a demo board.
 * Idempotent — re-running removes previously seeded demo projects and recreates them.
 *
 * Demo accounts (password for all: Demo1234!):
 *   owner@demo.dev   – Owner of "Website Redesign"
 *   member@demo.dev  – Member of "Website Redesign"
 *   viewer@demo.dev  – Viewer of "Website Redesign"
 *   outsider@demo.dev – registered, not in any project (has a pending invitation)
 */
import path from 'node:path';
import bcrypt from 'bcrypt';
import { config } from 'dotenv';
import { createPrismaClient } from '../src/db/prisma.js';

config({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });

export const DEMO_PASSWORD = 'Demo1234!';
const DAY = 24 * 60 * 60 * 1000;

const prisma = createPrismaClient(process.env['DATABASE_URL'] ?? '');

async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const accounts = [
    { email: 'owner@demo.dev', name: 'Olivia Owner' },
    { email: 'member@demo.dev', name: 'Max Member' },
    { email: 'viewer@demo.dev', name: 'Vera Viewer' },
    { email: 'outsider@demo.dev', name: 'Oscar Outsider' },
  ];

  const users = await Promise.all(
    accounts.map((a) =>
      prisma.user.upsert({
        where: { email: a.email },
        update: { name: a.name, passwordHash },
        create: { ...a, passwordHash },
      }),
    ),
  );
  const [owner, member, viewer, outsider] = users as [
    (typeof users)[0],
    (typeof users)[0],
    (typeof users)[0],
    (typeof users)[0],
  ];

  // Remove projects created by a previous seed run.
  await prisma.project.deleteMany({
    where: { members: { some: { userId: owner.id, role: 'OWNER' } } },
  });

  const project = await prisma.project.create({
    data: {
      name: 'Website Redesign',
      description: 'Demo project: redesign of the marketing website.',
      members: {
        create: [
          { userId: owner.id, role: 'OWNER' },
          { userId: member.id, role: 'MEMBER' },
          { userId: viewer.id, role: 'VIEWER' },
        ],
      },
      columns: {
        create: [
          { title: 'To Do', position: 0 },
          { title: 'In Progress', position: 1 },
          { title: 'Done', position: 2, isDone: true },
        ],
      },
      labels: {
        create: [
          { name: 'bug', color: '#ef4444' },
          { name: 'feature', color: '#22c55e' },
          { name: 'design', color: '#8b5cf6' },
        ],
      },
    },
    include: { columns: { orderBy: { position: 'asc' } }, labels: true },
  });

  const [todo, doing, done] = project.columns as [
    (typeof project.columns)[0],
    (typeof project.columns)[0],
    (typeof project.columns)[0],
  ];
  const label = (name: string) => project.labels.find((l) => l.name === name)!.id;
  const now = Date.now();

  const tasks = [
    {
      columnId: todo.id,
      title: 'Collect requirements from marketing',
      priority: 'HIGH' as const,
      assigneeId: owner.id,
      dueDate: new Date(now - 2 * DAY), // overdue
      labels: ['feature'],
    },
    {
      columnId: todo.id,
      title: 'Fix broken footer links',
      priority: 'MEDIUM' as const,
      assigneeId: member.id,
      dueDate: new Date(now + 3 * DAY),
      labels: ['bug'],
    },
    {
      columnId: todo.id,
      title: 'Prepare color palette',
      priority: 'LOW' as const,
      assigneeId: null,
      dueDate: null,
      labels: ['design'],
    },
    {
      columnId: doing.id,
      title: 'Implement new landing page',
      priority: 'HIGH' as const,
      assigneeId: member.id,
      dueDate: new Date(now + 5 * DAY),
      labels: ['feature', 'design'],
    },
    {
      columnId: doing.id,
      title: 'Optimize hero images',
      priority: 'MEDIUM' as const,
      assigneeId: owner.id,
      dueDate: new Date(now - 1 * DAY), // overdue
      labels: [],
    },
    {
      columnId: done.id,
      title: 'Set up analytics',
      priority: 'LOW' as const,
      assigneeId: member.id,
      dueDate: null,
      labels: ['feature'],
      completedAt: new Date(now - 2 * DAY),
    },
  ];

  const positions = new Map<string, number>();
  for (const t of tasks) {
    const position = positions.get(t.columnId) ?? 0;
    positions.set(t.columnId, position + 1);
    const task = await prisma.task.create({
      data: {
        projectId: project.id,
        columnId: t.columnId,
        title: t.title,
        description: `Demo task: ${t.title.toLowerCase()}.`,
        priority: t.priority,
        assigneeId: t.assigneeId,
        dueDate: t.dueDate,
        completedAt: 'completedAt' in t ? t.completedAt : null,
        position,
        createdById: owner.id,
        labels: { create: t.labels.map((name) => ({ labelId: label(name) })) },
      },
    });
    await prisma.activityLog.create({
      data: {
        projectId: project.id,
        taskId: task.id,
        actorId: owner.id,
        action: 'task.created',
        payload: { title: task.title },
      },
    });
    if (t.assigneeId === member.id) {
      await prisma.comment.create({
        data: { taskId: task.id, authorId: member.id, body: 'On it!' },
      });
    }
  }

  // A pending invitation so the outsider sees one in the inbox.
  await prisma.invitation.create({
    data: { projectId: project.id, inviteeId: outsider.id, inviterId: owner.id, role: 'MEMBER' },
  });

  console.warn(
    `Seeded ${users.length} users, project "${project.name}" with ${tasks.length} tasks. Password: ${DEMO_PASSWORD}`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
