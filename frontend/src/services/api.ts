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

/**
 * Keys of changes whose outcome is unknown: the connection broke or the server failed. Sending the same
 * change again reuses its key, so the server returns the first result instead of saving it twice (BR-22).
 */
const unsettled = new Map<string, { key: string; until: number }>();
const RETRY_WINDOW = 10 * 60000;

const sessionMark = () => document.cookie.split('; ').find(c => c.startsWith('qg_csrf='))?.slice(8) || '';

/** The request that is replacing the current session, if one is under way. */
let changing: Promise<unknown> | undefined;
const changesSession = (path: string) => path === 'demo/role' || path === 'demo/sessions/reset';

async function request(path: string, body: unknown, again: boolean): Promise<{ data: any; headers: Headers }> {
  const method = body === undefined ? 'GET' : 'POST';
  const csrf = sessionMark();
  const change = path + '\n' + JSON.stringify(body);
  const earlier = unsettled.get(change);
  const key = earlier && earlier.until > Date.now() ? earlier.key : crypto.randomUUID();
  // Only project changes are replayed by the server. Sign-in details are never kept here.
  if (method === 'POST' && path.startsWith('projects/')) unsettled.set(change, { key, until: Date.now() + RETRY_WINDOW });
  const res = await fetch('/api/v1/' + path, {
    method,
    cache: 'no-store',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', 'x-csrf-token': csrf, ...(method === 'POST' ? { 'idempotency-key': key } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && again && csrf && path !== 'auth/login') {
    // A demo role change or reset ends the old session before its answer brings the new one.
    if (changing && !changesSession(path)) await changing.catch(() => {});
    // The session changed while this request was on its way (another tab, a demo role): it only needs sending again.
    // Renewing here would replace a session that is already current.
    if (!refresh && sessionMark() && sessionMark() !== csrf) return request(path, body, false);
    refresh ??= request('auth/refresh', {}, false).finally(() => { refresh = undefined; });
    try {
      await refresh;
    } catch (e) {
      if (sessionMark() && sessionMark() !== csrf) return request(path, body, false);
      if (e instanceof ApiError && e.status === 401) window.dispatchEvent(new Event(EXPIRED));
      throw e;
    }
    return request(path, body, false);
  }
  const text = await res.text().catch(() => null);
  if (text === null) throw new ApiError(503, 'Service unavailable. Please retry.');
  // A complete answer below 500 settles the change.
  if (res.status < 500) unsettled.delete(change);
  let data: any = { message: 'Service unavailable. Please retry.' };
  try {
    data = JSON.parse(text);
  } catch {
    // A proxy or an empty answer has no JSON body; the status decides.
  }
  if (!res.ok) throw new ApiError(res.status, plain[data.message] || data.message || 'Request failed.');
  return { data, headers: res.headers };
}

/** GET without a body, POST with one. A POST carries an idempotency key, reused only while its outcome is unknown. */
export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const sent = request(path, body, true);
  if (changesSession(path)) {
    changing = sent;
    const done = () => { if (changing === sent) changing = undefined; };
    sent.then(done, done);
  }
  return (await sent).data;
}

/** For lists that report their total in a header. */
export async function apiPage<T = any>(path: string): Promise<{ items: T[]; total: number }> {
  const { data, headers } = await request(path, undefined, true);
  return { items: data, total: Number(headers.get('x-total-count') ?? data.length) };
}
