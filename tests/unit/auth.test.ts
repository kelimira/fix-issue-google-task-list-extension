import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthError, buildAuthUrl, getToken, newState, parseRedirect, runAuthFlow, signOut } from '../../src/auth';
import { SCOPE } from '../../src/config';
import { REDIRECT } from './setup';
import { chromeMock, validToken } from './helpers';

const hash = (o: Record<string, string>) => `${REDIRECT}#${new URLSearchParams(o)}`;
const good = { access_token: 'AT', token_type: 'Bearer', expires_in: '3599', scope: SCOPE, state: 'S' };

describe('buildAuthUrl / newState', () => {
  it('builds an implicit-flow url with the exact scope', () => {
    const u = new URL(buildAuthUrl('st'));
    expect(u.origin + u.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(u.searchParams.get('response_type')).toBe('token');
    expect(u.searchParams.get('scope')).toBe(SCOPE);
    expect(u.searchParams.get('redirect_uri')).toBe(REDIRECT);
    expect(u.searchParams.get('client_id')).toBe('test-client.apps.googleusercontent.com');
    expect(u.searchParams.get('state')).toBe('st');
  });
  it('state is 128 bit hex and unique', () => {
    const a = newState();
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(newState()).not.toBe(a);
  });
});

describe('parseRedirect', () => {
  it('accepts a valid redirect, including a scope list containing tasks', () => {
    expect(parseRedirect(hash({ ...good, scope: `openid ${SCOPE}`, token_type: 'bearer' }), 'S')).toEqual({ ok: true, accessToken: 'AT', expiresIn: 3599 });
  });
  it.each<[string, string, string | null]>([
    ['wrong origin', hash(good).replace('abc', 'evil'), 'S'],
    ['malformed url', `${REDIRECT}http://[`, 'S'],
    ['state mismatch', hash(good), 'OTHER'],
    ['state reuse (consumed)', hash(good), null],
    ['missing state', hash({ ...good, state: '' }).replace('state=', 'x='), 'S'],
    ['error in fragment', hash({ ...good, error: 'server_error' }), 'S'],
    ['error in query', `${REDIRECT}?error=oops#${new URLSearchParams(good)}`, 'S'],
    ['token only in query', `${REDIRECT}?${new URLSearchParams(good)}`, 'S'],
    ['no token', hash({ ...good, access_token: '' }), 'S'],
    ['non-bearer', hash({ ...good, token_type: 'mac' }), 'S'],
    ['missing token_type', hash({ ...good, token_type: '' }), 'S'],
    ['expires_in 0', hash({ ...good, expires_in: '0' }), 'S'],
    ['expires_in NaN', hash({ ...good, expires_in: 'abc' }), 'S'],
    ['readonly scope', hash({ ...good, scope: `${SCOPE}.readonly` }), 'S'],
    ['no scope', hash({ ...good, scope: '' }), 'S'],
  ])('rejects %s', (_n, url, state) => {
    const r = parseRedirect(url, state);
    expect(r.ok).toBe(false);
  });
  it('maps access_denied to denied', () => {
    expect(parseRedirect(hash({ error: 'access_denied', state: 'S' }), 'S')).toMatchObject({ ok: false, code: 'denied' });
  });
});

describe('getToken', () => {
  it('returns a cached token without messaging the worker', async () => {
    await chrome.storage.session.set({ token: validToken() });
    expect(await getToken(false)).toBe('tok');
    expect(chromeMock().runtime.sendMessage).not.toHaveBeenCalled();
  });

  it('refreshes silently when expiring within 60 s', async () => {
    await chrome.storage.session.set({ token: { accessToken: 'old', expiresAt: Date.now() + 30_000 } });
    chromeMock().runtime.sendMessage.mockImplementation(async () => {
      await chrome.storage.session.set({ token: validToken() });
      return { ok: true };
    });
    expect(await getToken(false)).toBe('tok');
    expect(chromeMock().runtime.sendMessage).toHaveBeenCalledWith({ type: 'AUTH', interactive: false });
  });

  it('is single-flight across concurrent callers', async () => {
    chromeMock().runtime.sendMessage.mockImplementation(async () => {
      await chrome.storage.session.set({ token: validToken() });
      return { ok: true };
    });
    const tokens = await Promise.all(Array.from({ length: 8 }, () => getToken(true)));
    expect(new Set(tokens)).toEqual(new Set(['tok']));
    expect(chromeMock().runtime.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('throws a typed error on a failed reply and clears the flight', async () => {
    chromeMock().runtime.sendMessage.mockResolvedValueOnce({ ok: false, code: 'cancelled', message: 'no' });
    await expect(getToken(true)).rejects.toMatchObject({ code: 'cancelled' });
    chromeMock().runtime.sendMessage.mockImplementation(async () => {
      await chrome.storage.session.set({ token: validToken() });
      return { ok: true };
    });
    await expect(getToken(true)).resolves.toBe('tok');
  });

  it('works when the reply is lost but the token was persisted, and fails when nothing is stored', async () => {
    chromeMock().runtime.sendMessage.mockResolvedValueOnce(undefined);
    await expect(getToken(false)).rejects.toBeInstanceOf(AuthError);
    chromeMock().runtime.sendMessage.mockImplementationOnce(async () => {
      await chrome.storage.session.set({ token: validToken() });
    });
    await expect(getToken(false)).resolves.toBe('tok');
  });
});

describe('runAuthFlow', () => {
  const launch = () => chromeMock().identity.launchWebAuthFlow;
  const stateOf = (url: string) => new URL(url).searchParams.get('state') ?? '';
  const succeed = () =>
    launch().mockImplementation(async ({ url }: { url: string }) => hash({ ...good, state: stateOf(url) }));

  it('stores the token only in session storage', async () => {
    succeed();
    await expect(runAuthFlow(true)).resolves.toEqual({ ok: true });
    expect(chromeMock().storage.session.dump().token).toMatchObject({ accessToken: 'AT' });
    expect(chromeMock().storage.local.dump()).toEqual({});
    expect(launch()).toHaveBeenCalledWith(expect.objectContaining({ interactive: true }));
  });

  it('dedupes concurrent flows', async () => {
    succeed();
    await Promise.all([runAuthFlow(true), runAuthFlow(true), runAuthFlow(false)]);
    expect(launch()).toHaveBeenCalledTimes(1);
  });

  it('reports cancel, network, empty and invalid results without storing', async () => {
    launch().mockRejectedValueOnce(new Error('The user did not approve access.'));
    await expect(runAuthFlow(true)).resolves.toMatchObject({ ok: false, code: 'cancelled' });
    launch().mockRejectedValueOnce(new Error('net::ERR_INTERNET_DISCONNECTED'));
    await expect(runAuthFlow(true)).resolves.toMatchObject({ ok: false, code: 'network' });
    launch().mockResolvedValueOnce(undefined);
    await expect(runAuthFlow(true)).resolves.toMatchObject({ ok: false, code: 'cancelled' });
    launch().mockResolvedValueOnce(hash({ ...good, state: 'forged' }));
    await expect(runAuthFlow(true)).resolves.toMatchObject({ ok: false, code: 'invalid' });
    expect(chromeMock().storage.session.dump()).toEqual({});
  });

  it('refuses to open a window when unconfigured', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'YOUR_CLIENT_ID.apps.googleusercontent.com');
    const fresh = await import('../../src/auth');
    await expect(fresh.runAuthFlow(true)).resolves.toMatchObject({ ok: false, code: 'unconfigured' });
    expect(launch()).not.toHaveBeenCalled();
  });
});

describe('signOut', () => {
  beforeEach(async () => {
    await chrome.storage.session.set({ token: validToken() });
    await chrome.storage.local.set({ prefs: { showCompleted: true } });
  });

  it('revokes with a form-encoded POST body and clears state', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    await signOut();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://oauth2.googleapis.com/revoke');
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    expect(init.body).toBe('token=tok');
    expect(chromeMock().storage.session.dump()).toEqual({});
    expect(chromeMock().storage.local.dump()).toEqual({});
  });

  it('clears storage even when revoke rejects, and skips revoke with no token', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await signOut();
    expect(chromeMock().storage.session.dump()).toEqual({});
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    await signOut();
    expect(f).not.toHaveBeenCalled();
  });
});
