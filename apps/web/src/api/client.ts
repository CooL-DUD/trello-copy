/**
 * Thin fetch wrapper:
 * - sends cookies (`credentials: 'include'`) and JSON;
 * - turns non-2xx responses into `ApiError` with the API's unified error body;
 * - on 401 transparently calls `/auth/refresh` once (single-flight for parallel requests)
 *   and retries the original request; if refreshing fails, `onSessionExpired` fires.
 */

export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isConflict() {
    return this.status === 409;
  }

  get isVersionConflict() {
    return this.code === 'VERSION_CONFLICT';
  }

  /** Field → message map for VALIDATION_ERROR responses. */
  get fieldErrors(): Record<string, string> {
    if (!Array.isArray(this.details)) return {};
    const out: Record<string, string> = {};
    for (const d of this.details as { path?: string; message?: string }[]) {
      if (d.path && d.message && !out[d.path]) out[d.path] = d.message;
    }
    return out;
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Query;
  /** Do not try to refresh the session on 401 (used by auth endpoints). */
  skipRefresh?: boolean;
  signal?: AbortSignal;
}

let refreshPromise: Promise<boolean> | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export function onSessionExpired(handler: () => void) {
  sessionExpiredHandler = handler;
}

function buildUrl(path: string, query?: Query) {
  const url = `${API_BASE}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

async function parseError(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as {
      error?: { code?: string; message?: string; details?: unknown };
    };
    if (body.error) {
      return new ApiError(
        res.status,
        body.error.code ?? 'ERROR',
        body.error.message ?? res.statusText,
        body.error.details,
      );
    }
  } catch {
    /* non-JSON body */
  }
  return new ApiError(res.status, 'HTTP_ERROR', res.statusText || 'Request failed');
}

/** Refreshes the session once even if many requests hit 401 at the same time. */
export function refreshSession(): Promise<boolean> {
  refreshPromise ??= fetch(buildUrl('/auth/refresh'), { method: 'POST', credentials: 'include' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, skipRefresh, signal } = options;
  const init: RequestInit = {
    method,
    credentials: 'include',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal,
  };

  let res: Response;
  try {
    res = await fetch(buildUrl(path, query), init);
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK_ERROR', 'Network error — check your connection');
  }

  if (res.status === 401 && !skipRefresh) {
    if (await refreshSession()) {
      res = await fetch(buildUrl(path, query), init);
    } else {
      sessionExpiredHandler?.();
    }
  }

  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) =>
    request<T>(path, { query, signal }),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body: body ?? {} }),
  patch: <T>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body }),
  delete: <T = void>(path: string, query?: Query) => request<T>(path, { method: 'DELETE', query }),
};
