import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '@/test/fetch-mock';
import { router } from './index';

const user = { id: 'u1', email: 'a@b.co', name: 'Alice', createdAt: '2026-01-01T00:00:00Z' };

describe('router guards', () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => vi.unstubAllGlobals());

  it('redirects anonymous users from protected pages to login with redirect', async () => {
    mockFetch(() => ({ status: 401, body: { error: { code: 'UNAUTHORIZED', message: '' } } }));
    await router.push('/projects');
    expect(router.currentRoute.value.name).toBe('login');
    expect(router.currentRoute.value.query['redirect']).toBe('/projects');
  });

  it('redirects signed-in users away from the login page', async () => {
    mockFetch((url) => (url.endsWith('/auth/me') ? { status: 200, body: { user } } : undefined));
    await router.push('/login');
    expect(router.currentRoute.value.name).toBe('projects');
  });
});
