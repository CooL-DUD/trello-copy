import { request } from './client';
import type { User } from './types';

type UserResponse = { user: User };

export const authApi = {
  me: () => request<UserResponse>('/auth/me', { skipRefresh: false }),
  login: (email: string, password: string) =>
    request<UserResponse>('/auth/login', {
      method: 'POST',
      body: { email, password },
      skipRefresh: true,
    }),
  register: (data: { email: string; name: string; password: string }) =>
    request<UserResponse>('/auth/register', { method: 'POST', body: data, skipRefresh: true }),
  logout: () => request<void>('/auth/logout', { method: 'POST', body: {}, skipRefresh: true }),
  updateProfile: (name: string) =>
    request<UserResponse>('/auth/me', { method: 'PATCH', body: { name } }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<UserResponse>('/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    }),
};
