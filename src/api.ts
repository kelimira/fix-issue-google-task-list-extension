import { AuthError, getToken } from './auth';
import { API_BASE } from './config';
import { parseTask, parseTaskList, type Task, type TaskList } from './model';
import { clearToken, readToken } from './storage';

export type ApiErrorKind = 'auth' | 'notfound' | 'ratelimit' | 'server' | 'network' | 'timeout' | 'invalid' | 'http';

export class ApiError extends Error {
  constructor(readonly kind: ApiErrorKind, message: string, readonly status?: number) {
    super(message);
    this.name = 'ApiError';
  }
}

export const PAGE_SIZE = 100;
export const MAX_ITEMS = 500;
export const TIMEOUT_MS = 10_000;
export const MAX_TITLE = 1024;

async function send(path: string, init: RequestInit, token: string): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    return await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: ctl.signal,
      headers: { ...init.headers, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new ApiError('timeout', 'Request timed out');
    throw new ApiError('network', 'Network error');
  } finally {
    clearTimeout(timer);
  }
}

/** After a 401, reuse a token another caller already refreshed; otherwise drop it and re-auth silently once. */
async function refreshAfter401(failed: string): Promise<string> {
  const stored = await readToken();
  if (stored && stored.accessToken !== failed) return stored.accessToken;
  await clearToken();
  return getToken(false);
}

async function request(path: string, init: RequestInit = {}): Promise<unknown> {
  let token: string;
  try {
    token = await getToken(false);
  } catch (e) {
    if (e instanceof AuthError) throw new ApiError('auth', e.message, 401);
    throw e;
  }
  let res = await send(path, init, token);
  if (res.status === 401) {
    try {
      token = await refreshAfter401(token);
    } catch {
      throw new ApiError('auth', 'Session expired', 401);
    }
    res = await send(path, init, token);
    if (res.status === 401) throw new ApiError('auth', 'Session expired', 401);
  }
  if (!res.ok) {
    const kind: ApiErrorKind =
      res.status === 404 ? 'notfound' : res.status === 429 ? 'ratelimit' : res.status >= 500 ? 'server' : 'http';
    throw new ApiError(kind, `Google Tasks request failed (${res.status})`, res.status);
  }
  try {
    return await res.json();
  } catch {
    throw new ApiError('invalid', 'Malformed response');
  }
}

async function paged<T>(path: string, query: Record<string, string>, parse: (r: unknown) => T | null) {
  const items: T[] = [];
  let pageToken: string | undefined;
  let truncated = false;
  do {
    const q = new URLSearchParams({ ...query, maxResults: String(PAGE_SIZE) });
    if (pageToken) q.set('pageToken', pageToken);
    const body = (await request(`${path}?${q.toString()}`)) as { items?: unknown; nextPageToken?: unknown };
    const raw = Array.isArray(body?.items) ? body.items : [];
    for (const r of raw) {
      const v = parse(r);
      if (v) items.push(v);
    }
    pageToken = typeof body?.nextPageToken === 'string' ? body.nextPageToken : undefined;
    if (items.length >= MAX_ITEMS && pageToken) truncated = true;
  } while (pageToken && !truncated);
  return { items: items.slice(0, MAX_ITEMS), truncated };
}

export async function listTaskLists(): Promise<TaskList[]> {
  return (await paged('/users/@me/lists', {}, parseTaskList)).items;
}

export async function listTasks(listId: string, opts: { showCompleted: boolean }): Promise<{ tasks: Task[]; truncated: boolean }> {
  const flag = String(opts.showCompleted);
  const { items, truncated } = await paged(
    `/lists/${encodeURIComponent(listId)}/tasks`,
    { showCompleted: flag, showHidden: flag, showDeleted: 'false' },
    parseTask,
  );
  return { tasks: items, truncated };
}

export async function createTask(listId: string, title: string): Promise<Task> {
  const t = title.trim();
  if (t.length < 1 || t.length > MAX_TITLE) throw new ApiError('invalid', `Title must be 1 to ${MAX_TITLE} characters`);
  const task = parseTask(
    await request(`/lists/${encodeURIComponent(listId)}/tasks`, { method: 'POST', body: JSON.stringify({ title: t }) }),
  );
  if (!task) throw new ApiError('invalid', 'Malformed response');
  return task;
}

export async function setCompleted(listId: string, taskId: string, done: boolean): Promise<Task> {
  const body = done ? { status: 'completed' } : { status: 'needsAction', completed: null };
  const task = parseTask(
    await request(`/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  );
  if (!task) throw new ApiError('invalid', 'Malformed response');
  return task;
}
