import { vi } from 'vitest';

export const chromeMock = () =>
  globalThis.chrome as unknown as {
    storage: { local: { dump(): Record<string, unknown> }; session: { dump(): Record<string, unknown> } };
    identity: { launchWebAuthFlow: ReturnType<typeof vi.fn> };
    runtime: { sendMessage: ReturnType<typeof vi.fn>; onMessage: { addListener: ReturnType<typeof vi.fn> } };
  };

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export const validToken = () => ({ accessToken: 'tok', expiresAt: Date.now() + 3_600_000 });
export const task = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Task ${id}`,
  status: 'needsAction',
  updated: '2026-01-01T00:00:00.000Z',
  ...extra,
});
