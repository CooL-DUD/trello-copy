import type { Invitation, Member, Project } from '@/api/types';

export const project = (overrides: Partial<Project> = {}): Project => ({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Apollo',
  description: 'Moon landing',
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  myRole: 'OWNER',
  memberCount: 2,
  taskCount: 5,
  ...overrides,
});

export const member = (overrides: Partial<Member> = {}): Member => ({
  userId: 'u1',
  name: 'Alice',
  email: 'alice@test.dev',
  role: 'OWNER',
  joinedAt: '2026-01-01T00:00:00Z',
  ...overrides,
});

export const invitation = (overrides: Partial<Invitation> = {}): Invitation => ({
  id: 'inv1',
  role: 'MEMBER',
  status: 'PENDING',
  createdAt: '2026-01-01T00:00:00Z',
  respondedAt: null,
  project: { id: 'p1', name: 'Apollo' },
  invitee: { id: 'u2', name: 'Bob', email: 'bob@test.dev' },
  inviter: { id: 'u1', name: 'Alice', email: 'alice@test.dev' },
  ...overrides,
});
