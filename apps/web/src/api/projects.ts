import { api } from './client';
import type { Invitation, Member, Project, ProjectRole } from './types';

const p = (projectId: string) => `/projects/${projectId}`;

export const projectsApi = {
  list: (archived = false) => api.get<{ projects: Project[] }>('/projects', { archived }),
  get: (projectId: string) => api.get<{ project: Project }>(p(projectId)),
  create: (data: { name: string; description?: string }) =>
    api.post<{ project: Project }>('/projects', data),
  update: (projectId: string, data: { name?: string; description?: string; archived?: boolean }) =>
    api.patch<{ project: Project }>(p(projectId), data),
  remove: (projectId: string) => api.delete(p(projectId)),

  members: (projectId: string) => api.get<{ members: Member[] }>(`${p(projectId)}/members`),
  changeRole: (projectId: string, userId: string, role: ProjectRole) =>
    api.patch<{ members: Member[] }>(`${p(projectId)}/members/${userId}`, { role }),
  removeMember: (projectId: string, userId: string) =>
    api.delete(`${p(projectId)}/members/${userId}`),

  invitations: (projectId: string) =>
    api.get<{ invitations: Invitation[] }>(`${p(projectId)}/invitations`),
  invite: (projectId: string, email: string, role: 'MEMBER' | 'VIEWER') =>
    api.post<{ invitation: Invitation }>(`${p(projectId)}/invitations`, { email, role }),
  revokeInvitation: (projectId: string, invitationId: string) =>
    api.delete<{ invitation: Invitation }>(`${p(projectId)}/invitations/${invitationId}`),
};

export const invitationsApi = {
  inbox: () => api.get<{ invitations: Invitation[] }>('/invitations'),
  accept: (id: string) => api.post<{ invitation: Invitation }>(`/invitations/${id}/accept`),
  decline: (id: string) => api.post<{ invitation: Invitation }>(`/invitations/${id}/decline`),
};
