import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '@/test/fetch-mock';
import { useAuthStore } from './auth';

const user = { id: 'u1', email: 'a@b.co', name: 'Alice', createdAt: '2026-01-01T00:00:00Z' };

describe('auth store', () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => vi.unstubAllGlobals());

  it('restores the session from /auth/me only once', async () => {
    const spy = mockFetch((url) =>
      url.endsWith('/auth/me') ? { status: 200, body: { user } } : undefined,
    );
    const auth = useAuthStore();
    await Promise.all([auth.init(), auth.init()]);
    expect(auth.isAuthenticated).toBe(true);
    expect(auth.user?.name).toBe('Alice');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('treats a failed restore as anonymous', async () => {
    mockFetch(() => ({ status: 401, body: { error: { code: 'UNAUTHORIZED', message: '' } } }));
    const auth = useAuthStore();
    await auth.init();
    expect(auth.initialized).toBe(true);
    expect(auth.isAuthenticated).toBe(false);
  });

  it('logs in and out', async () => {
    mockFetch((url) => {
      if (url.endsWith('/auth/login')) return { status: 200, body: { user } };
      if (url.endsWith('/auth/logout')) return { status: 204 };
      return undefined;
    });
    const auth = useAuthStore();
    await auth.login('a@b.co', 'secret123');
    expect(auth.user).toEqual(user);
    await auth.logout();
    expect(auth.user).toBeNull();
  });
});
