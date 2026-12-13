import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '@/test/fetch-mock';
import { ApiError, onSessionExpired, request } from './client';

afterEach(() => vi.unstubAllGlobals());

describe('api client', () => {
  it('sends JSON with credentials and parses the response', async () => {
    const spy = mockFetch(() => ({ status: 200, body: { ok: true } }));
    const result = await request<{ ok: boolean }>('/things', {
      method: 'POST',
      body: { a: 1 },
      query: { page: 2, q: '' },
    });
    expect(result).toEqual({ ok: true });
    const [url, init] = spy.mock.calls[0]!;
    expect(url).toBe('/api/things?page=2');
    expect(init).toMatchObject({ method: 'POST', credentials: 'include', body: '{"a":1}' });
  });

  it('throws ApiError with code, message and field errors from the unified error body', async () => {
    mockFetch(() => ({
      status: 400,
      body: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          details: [{ path: 'email', message: 'Invalid email' }],
        },
      },
    }));
    const err = await request('/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
    expect((err as ApiError).fieldErrors).toEqual({ email: 'Invalid email' });
  });

  it('flags version conflicts', async () => {
    mockFetch(() => ({
      status: 409,
      body: { error: { code: 'VERSION_CONFLICT', message: 'changed' } },
    }));
    const err = (await request('/x').catch((e: unknown) => e)) as ApiError;
    expect(err.isConflict).toBe(true);
    expect(err.isVersionConflict).toBe(true);
  });

  it('refreshes the session once on 401 and retries the request', async () => {
    let authorized = false;
    const spy = mockFetch((url) => {
      if (url.endsWith('/auth/refresh')) {
        authorized = true;
        return { status: 200, body: {} };
      }
      return authorized
        ? { status: 200, body: { data: 1 } }
        : { status: 401, body: { error: { code: 'UNAUTHORIZED', message: '' } } };
    });

    const [a, b] = await Promise.all([request('/a'), request('/b')]);
    expect(a).toEqual({ data: 1 });
    expect(b).toEqual({ data: 1 });
    const refreshCalls = spy.mock.calls.filter(([url]) => String(url).endsWith('/auth/refresh'));
    expect(refreshCalls).toHaveLength(1); // single-flight
  });

  it('calls the session-expired handler when refresh fails', async () => {
    mockFetch(() => ({ status: 401, body: { error: { code: 'UNAUTHORIZED', message: 'no' } } }));
    const handler = vi.fn();
    onSessionExpired(handler);
    await expect(request('/secure')).rejects.toMatchObject({ status: 401 });
    expect(handler).toHaveBeenCalledOnce();
  });

  it('does not try to refresh for auth endpoints marked skipRefresh', async () => {
    const spy = mockFetch(() => ({
      status: 401,
      body: { error: { code: 'INVALID_CREDENTIALS', message: 'bad' } },
    }));
    await expect(
      request('/auth/login', { method: 'POST', body: {}, skipRefresh: true }),
    ).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    expect(spy).toHaveBeenCalledOnce();
  });

  it('maps network failures to NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(request('/x')).rejects.toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
  });
});
