let refresh: Promise<unknown> | undefined;

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Fired once the session can no longer be renewed, so the shell can return to sign-in. */
export const EXPIRED = 'qualitygate:expired';

/** The server gives no detail for these on purpose; say what the person can conclude. */
const plain: Record<string, string> = {
  Forbidden: 'You do not have permission to do this.',
  'Forbidden resource': 'You do not have permission to do this.',
  'Not Found': 'This record does not exist or is not available to you.',
  Unauthorized: 'Your session has ended. Sign in again.',
};

async function request(path: string, body: unknown, again: boolean): Promise<{ data: any; headers: Headers }> {
  const method = body === undefined ? 'GET' : 'POST';
  const csrf = document.cookie.split('; ').find(c => c.startsWith('qg_csrf='))?.slice(8) || '';
  const res = await fetch('/api/v1/' + path, {
    method,
    cache: 'no-store',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', 'x-csrf-token': csrf, ...(method === 'POST' ? { 'idempotency-key': crypto.randomUUID() } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && again && csrf && path !== 'auth/login') {
    refresh ??= request('auth/refresh', {}, false).finally(() => { refresh = undefined; });
    try {
      await refresh;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) window.dispatchEvent(new Event(EXPIRED));
      throw e;
    }
    return request(path, body, false);
  }
  const data = await res.json().catch(() => ({ message: 'Service unavailable. Please retry.' }));
  if (!res.ok) throw new ApiError(res.status, plain[data.message] || data.message || 'Request failed.');
  return { data, headers: res.headers };
}

/** GET without a body, POST with one. Every POST carries its own idempotency key. */
export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  return (await request(path, body, true)).data;
}

/** For lists that report their total in a header. */
export async function apiPage<T = any>(path: string): Promise<{ items: T[]; total: number }> {
  const { data, headers } = await request(path, undefined, true);
  return { items: data, total: Number(headers.get('x-total-count') ?? data.length) };
}
