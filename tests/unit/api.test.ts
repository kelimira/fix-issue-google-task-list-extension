import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, MAX_ITEMS, TIMEOUT_MS, createTask, listTaskLists, listTasks, setCompleted } from '../../src/api';
import { chromeMock, json, task, validToken } from './helpers';

const fetchMock = vi.fn();
const urlOf = (i: number) => new URL(fetchMock.mock.calls[i][0] as string);

beforeEach(async () => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  await chrome.storage.session.set({ token: validToken() });
});

describe('listTasks', () => {
  it('uses the open-view flags', async () => {
    fetchMock.mockImplementation(async () => json({ items: [] }));
    await listTasks('L1', { showCompleted: false });
    const u = urlOf(0);
    expect(u.pathname).toBe('/tasks/v1/lists/L1/tasks');
    expect(Object.fromEntries(u.searchParams)).toEqual({ showCompleted: 'false', showHidden: 'false', showDeleted: 'false', maxResults: '100' });
  });

  it('uses the completed-view flags and sends the bearer token', async () => {
    fetchMock.mockImplementation(async () => json({ items: [task('a')] }));
    await listTasks('L1', { showCompleted: true });
    expect(Object.fromEntries(urlOf(0).searchParams)).toMatchObject({ showCompleted: 'true', showHidden: 'true', showDeleted: 'false' });
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
  });

  it('encodes list ids and drops malformed items, preserving position and parent', async () => {
    fetchMock.mockImplementation(async () => json({ items: [task('a', { position: '1', parent: 'p' }), { nope: true }] }));
    const r = await listTasks('a/b c', { showCompleted: false });
    expect(urlOf(0).pathname).toBe('/tasks/v1/lists/a%2Fb%20c/tasks');
    expect(r.tasks).toHaveLength(1);
    expect(r.tasks[0]).toMatchObject({ position: '1', parent: 'p' });
  });

  it('follows nextPageToken and caps at 500 with a truncated flag', async () => {
    const page = (n: number) => Array.from({ length: 100 }, (_, i) => task(`t${n}-${i}`));
    for (let n = 0; n < 6; n++) fetchMock.mockResolvedValueOnce(json({ items: page(n), nextPageToken: `p${n + 1}` }));
    const r = await listTasks('L', { showCompleted: false });
    expect(r.tasks).toHaveLength(MAX_ITEMS);
    expect(r.truncated).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(urlOf(1).searchParams.get('pageToken')).toBe('p1');
  });

  it('is not truncated when exactly 500 arrive with no further page', async () => {
    for (let n = 0; n < 5; n++) fetchMock.mockResolvedValueOnce(json({ items: Array.from({ length: 100 }, (_, i) => task(`t${n}-${i}`)), ...(n < 4 && { nextPageToken: 'x' }) }));
    expect((await listTasks('L', { showCompleted: false })).truncated).toBe(false);
  });

  it('tolerates a missing items array', async () => {
    fetchMock.mockImplementation(async () => json({}));
    expect((await listTasks('L', { showCompleted: false })).tasks).toEqual([]);
  });
});

describe('listTaskLists', () => {
  it('paginates and returns empty for zero lists', async () => {
    fetchMock.mockResolvedValueOnce(json({ items: [{ id: '1', title: 'A' }], nextPageToken: 'n' })).mockResolvedValueOnce(json({ items: [{ id: '2', title: 'B' }] }));
    expect((await listTaskLists()).map((l) => l.id)).toEqual(['1', '2']);
    expect(urlOf(0).pathname).toBe('/tasks/v1/users/@me/lists');
    fetchMock.mockImplementation(async () => json({}));
    expect(await listTaskLists()).toEqual([]);
  });
});

describe('writes', () => {
  it('creates a trimmed title with JSON headers', async () => {
    fetchMock.mockImplementation(async () => json(task('new', { title: 'Milk' })));
    expect((await createTask('L', '  Milk  ')).id).toBe('new');
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ title: 'Milk' });
    expect(init.headers['Content-Type']).toBe('application/json');
  });

  it.each(['', '   ', 'x'.repeat(1025)])('rejects invalid title (%#) without a request', async (t) => {
    await expect(createTask('L', t)).rejects.toMatchObject({ kind: 'invalid' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('PATCHes completion and clears completed on reopen', async () => {
    fetchMock.mockImplementation(async () => json(task('t')));
    await setCompleted('L', 't/1', true);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ status: 'completed' });
    expect(urlOf(0).pathname).toBe('/tasks/v1/lists/L/tasks/t%2F1');
    await setCompleted('L', 't', false);
    expect(fetchMock.mock.calls[1][1].method).toBe('PATCH');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ status: 'needsAction', completed: null });
  });

  it('rejects malformed write responses', async () => {
    fetchMock.mockImplementation(async () => json({ junk: 1 }));
    await expect(createTask('L', 'x')).rejects.toMatchObject({ kind: 'invalid' });
    await expect(setCompleted('L', 't', true)).rejects.toMatchObject({ kind: 'invalid' });
  });
});

describe('errors', () => {
  it.each([
    [404, 'notfound'],
    [429, 'ratelimit'],
    [500, 'server'],
    [503, 'server'],
    [403, 'http'],
  ])('%i -> %s with no retry', async (status, kind) => {
    fetchMock.mockImplementation(async () => json({}, status));
    await expect(listTaskLists()).rejects.toMatchObject({ kind, status });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('maps fetch rejection to network and an aborted request to timeout', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(listTaskLists()).rejects.toMatchObject({ kind: 'network' });
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce((_u: string, init: RequestInit) => new Promise((_r, rej) => init.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')))));
    const p = listTaskLists();
    const assertion = expect(p).rejects.toMatchObject({ kind: 'timeout' });
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS + 1);
    await assertion;
  });

  it('rejects a non-JSON body as invalid', async () => {
    fetchMock.mockResolvedValue(new Response('<html>', { status: 200 }));
    await expect(listTaskLists()).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('is an ApiError instance', async () => {
    fetchMock.mockImplementation(async () => json({}, 500));
    await expect(listTaskLists()).rejects.toBeInstanceOf(ApiError);
  });
});

describe('401 handling', () => {
  const refreshTo = (accessToken: string) =>
    chromeMock().runtime.sendMessage.mockImplementation(async () => {
      await chrome.storage.session.set({ token: { accessToken, expiresAt: Date.now() + 3_600_000 } });
      return { ok: true };
    });

  it('re-auths silently once and retries with the new token', async () => {
    refreshTo('fresh');
    fetchMock.mockResolvedValueOnce(json({}, 401)).mockResolvedValueOnce(json({ items: [] }));
    await listTaskLists();
    expect(chromeMock().runtime.sendMessage).toHaveBeenCalledTimes(1);
    expect(chromeMock().runtime.sendMessage).toHaveBeenCalledWith({ type: 'AUTH', interactive: false });
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer fresh');
  });

  it('shares one refresh across concurrent 401s', async () => {
    refreshTo('fresh');
    fetchMock.mockImplementation(async (_u: string, init: RequestInit) =>
      (init.headers as Record<string, string>).Authorization === 'Bearer tok' ? json({}, 401) : json({ items: [] }),
    );
    await Promise.all([listTaskLists(), listTaskLists(), listTasks('L', { showCompleted: false })]);
    expect(chromeMock().runtime.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('fails with auth when the retry is also 401', async () => {
    refreshTo('fresh');
    fetchMock.mockImplementation(async () => json({}, 401));
    await expect(listTaskLists()).rejects.toMatchObject({ kind: 'auth' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fails with auth when silent re-auth fails, and when no session exists', async () => {
    chromeMock().runtime.sendMessage.mockResolvedValue({ ok: false, code: 'cancelled', message: 'x' });
    fetchMock.mockImplementation(async () => json({}, 401));
    await expect(listTaskLists()).rejects.toMatchObject({ kind: 'auth' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expect(listTaskLists()).rejects.toMatchObject({ kind: 'auth' });
  });

  it('rethrows unexpected errors from token acquisition', async () => {
    chromeMock().runtime.sendMessage.mockRejectedValue(new Error('boom'));
    await chrome.storage.session.remove('token');
    await expect(listTaskLists()).rejects.toThrow('boom');
  });
});
