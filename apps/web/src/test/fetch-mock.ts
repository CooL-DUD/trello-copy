import { vi } from 'vitest';

export type Route = (
  url: string,
  init: RequestInit,
) => { status: number; body?: unknown } | undefined;

/** Replaces global fetch with a router of fake responses; returns the spy. */
export function mockFetch(handler: Route) {
  const spy = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = typeof input === 'string' ? input : input.toString();
    const result = handler(url, init) ?? {
      status: 404,
      body: { error: { code: 'NOT_FOUND', message: 'nope' } },
    };
    return new Response(result.body === undefined ? null : JSON.stringify(result.body), {
      status: result.status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', spy);
  return spy;
}
