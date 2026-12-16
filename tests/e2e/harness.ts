import type { Page, Route } from '@playwright/test';

export const CONFIGURED = 'http://localhost:4173/popup.html';
export const UNCONFIGURED = 'http://localhost:4174/popup.html';
export const SHOTS = 'qa/screenshots';

type Task = { id: string; title: string; status: 'needsAction' | 'completed'; updated: string; position?: string; due?: string };
export type Server = {
  lists: { id: string; title: string }[];
  tasks: Record<string, Task[]>;
  requests: { method: string; url: string; auth: string }[];
  /** Returns a status to short-circuit a request, or undefined to serve normally. */
  override?: (method: string, url: URL, auth: string) => number | 'abort' | undefined;
  delayMs?: { lists?: number; post?: number };
  revoked: string[];
};

export const t = (id: string, title: string, extra: Partial<Task> = {}): Task => ({
  id,
  title,
  status: 'needsAction',
  updated: '2026-01-01T00:00:00.000Z',
  position: id.padStart(20, '0'),
  ...extra,
});

export function newServer(): Server {
  return {
    lists: [{ id: 'L1', title: 'My Tasks' }, { id: 'L2', title: 'Groceries' }],
    tasks: {
      L1: [t('1', 'Write quarterly report', { due: '2026-03-05T00:00:00.000Z' }), t('2', 'Book flights'), t('3', 'Old thing', { status: 'completed' })],
      L2: [t('4', 'Milk')],
    },
    requests: [],
    revoked: [],
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Emulates the service worker and chrome.* storage inside the page. */
export async function stubChrome(page: Page, opts: { token?: string; prefs?: object; nextToken?: string } = {}) {
  await page.addInitScript((o) => {
    const mem = (init: Record<string, unknown>) => {
      const d: Record<string, unknown> = { ...init };
      return {
        get: async (k: string) => (k in d ? { [k]: JSON.parse(JSON.stringify(d[k])) } : {}),
        set: async (v: Record<string, unknown>) => void Object.assign(d, JSON.parse(JSON.stringify(v))),
        remove: async (k: string) => void delete d[k],
      };
    };
    const far = Date.now() + 3_600_000;
    const session = mem(o.token ? { token: { accessToken: o.token, expiresAt: far } } : {});
    (window as unknown as { chrome: unknown }).chrome = {
      storage: { local: mem(o.prefs ? { prefs: o.prefs } : {}), session },
      identity: { getRedirectURL: () => 'https://abc.chromiumapp.org/' },
      runtime: {
        id: 'abc',
        sendMessage: async (m: { interactive: boolean }) => {
          const have = (await session.get('token')).token;
          if (m.interactive || o.nextToken) {
            await session.set({ token: { accessToken: o.nextToken ?? 'tok-signed-in', expiresAt: Date.now() + 3_600_000 } });
            return { ok: true };
          }
          return have ? { ok: true } : { ok: false, code: 'cancelled', message: 'Not signed in' };
        },
      },
    };
  }, opts);
}

export async function mockGoogle(page: Page, s: Server) {
  await page.route('https://oauth2.googleapis.com/revoke', async (route) => {
    s.revoked.push(route.request().postData() ?? '');
    await route.fulfill({ status: 200, body: '{}' });
  });
  await page.route('https://tasks.googleapis.com/**', async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const auth = req.headers().authorization ?? '';
    s.requests.push({ method: req.method(), url: req.url(), auth });
    const o = s.override?.(req.method(), url, auth);
    if (o === 'abort') return route.abort('internetdisconnected');
    if (o) return route.fulfill({ status: o, contentType: 'application/json', body: '{}' });
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const lists = url.pathname.endsWith('/users/@me/lists');
    if (lists) {
      if (s.delayMs?.lists) await sleep(s.delayMs.lists);
      return json({ items: s.lists });
    }
    const m = url.pathname.match(/\/lists\/([^/]+)\/tasks(?:\/([^/]+))?$/);
    if (!m) return route.fulfill({ status: 404, body: '{}' });
    const [, listId, taskId] = m;
    const all = s.tasks[listId];
    if (!all) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    if (req.method() === 'GET') {
      const showCompleted = url.searchParams.get('showCompleted') === 'true';
      return json({ items: all.filter((x) => showCompleted || x.status === 'needsAction') });
    }
    if (req.method() === 'POST') {
      if (s.delayMs?.post) await sleep(s.delayMs.post);
      const created = t(String(100 + all.length), JSON.parse(req.postData() ?? '{}').title, { position: '0'.repeat(20) });
      all.unshift(created);
      return json(created);
    }
    const task = all.find((x) => x.id === taskId);
    if (!task) return route.fulfill({ status: 404, body: '{}' });
    task.status = JSON.parse(req.postData() ?? '{}').status;
    return json(task);
  });
}
