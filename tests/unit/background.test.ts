import { describe, expect, it, vi } from 'vitest';
import { SCOPE } from '../../src/config';
import { REDIRECT } from './setup';
import { chromeMock } from './helpers';

async function load() {
  vi.resetModules();
  return import('../../src/background');
}
const own = { id: 'abc' } as chrome.runtime.MessageSender;
const tick = () => new Promise((r) => setTimeout(r, 0));
const redirectFor = (url: string) =>
  `${REDIRECT}#${new URLSearchParams({ access_token: 'AT', token_type: 'Bearer', expires_in: '3600', scope: SCOPE, state: new URL(url).searchParams.get('state') ?? '' })}`;

describe('background onMessage', () => {
  it('registers a listener at load', async () => {
    await load();
    expect(chromeMock().runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
  });

  it('runs the flow, persists the token and replies ok', async () => {
    const { onMessage } = await load();
    chromeMock().identity.launchWebAuthFlow.mockImplementation(async ({ url }: { url: string }) => redirectFor(url));
    const reply = vi.fn();
    expect(onMessage({ type: 'AUTH', interactive: true }, own, reply)).toBe(true);
    await tick();
    expect(reply).toHaveBeenCalledWith({ ok: true });
    expect(chromeMock().storage.session.dump().token).toMatchObject({ accessToken: 'AT' });
  });

  it('replies cancelled when the user closes the window', async () => {
    const { onMessage } = await load();
    chromeMock().identity.launchWebAuthFlow.mockRejectedValue(new Error('The user did not approve access.'));
    const reply = vi.fn();
    onMessage({ type: 'AUTH', interactive: true }, own, reply);
    await tick();
    expect(reply).toHaveBeenCalledWith(expect.objectContaining({ ok: false, code: 'cancelled' }));
  });

  it('replies invalid for a bad redirect and stores nothing', async () => {
    const { onMessage } = await load();
    chromeMock().identity.launchWebAuthFlow.mockResolvedValue(`${REDIRECT}#error=boom`);
    const reply = vi.fn();
    onMessage({ type: 'AUTH', interactive: true }, own, reply);
    await tick();
    expect(reply).toHaveBeenCalledWith(expect.objectContaining({ ok: false, code: 'invalid' }));
    expect(chromeMock().storage.session.dump()).toEqual({});
  });

  it('replies invalid when persisting throws', async () => {
    const { onMessage } = await load();
    chromeMock().identity.launchWebAuthFlow.mockImplementation(async ({ url }: { url: string }) => redirectFor(url));
    (chrome.storage.session.set as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('quota'));
    const reply = vi.fn();
    onMessage({ type: 'AUTH', interactive: true }, own, reply);
    await tick();
    expect(reply).toHaveBeenCalledWith(expect.objectContaining({ ok: false, code: 'invalid' }));
  });

  it('replies unconfigured without opening a window', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
    const { onMessage } = await load();
    const reply = vi.fn();
    onMessage({ type: 'AUTH', interactive: true }, own, reply);
    await tick();
    expect(reply).toHaveBeenCalledWith(expect.objectContaining({ code: 'unconfigured' }));
    expect(chromeMock().identity.launchWebAuthFlow).not.toHaveBeenCalled();
  });

  it('runs one flow for duplicate messages', async () => {
    const { onMessage } = await load();
    chromeMock().identity.launchWebAuthFlow.mockImplementation(async ({ url }: { url: string }) => redirectFor(url));
    onMessage({ type: 'AUTH', interactive: true }, own, vi.fn());
    onMessage({ type: 'AUTH', interactive: true }, own, vi.fn());
    await tick();
    expect(chromeMock().identity.launchWebAuthFlow).toHaveBeenCalledTimes(1);
  });

  it('still persists the token when the popup is gone and sendResponse throws', async () => {
    const { onMessage } = await load();
    chromeMock().identity.launchWebAuthFlow.mockImplementation(async ({ url }: { url: string }) => redirectFor(url));
    const reply = vi.fn(() => {
      throw new Error('Attempting to use a disconnected port object');
    });
    onMessage({ type: 'AUTH', interactive: true }, own, reply);
    await tick();
    expect(reply).toHaveBeenCalled();
    expect(chromeMock().storage.session.dump().token).toMatchObject({ accessToken: 'AT' });
  });

  it('ignores foreign senders and unknown messages', async () => {
    const { onMessage } = await load();
    const reply = vi.fn();
    expect(onMessage({ type: 'AUTH', interactive: true }, { id: 'evil' } as chrome.runtime.MessageSender, reply)).toBe(false);
    expect(onMessage({ type: 'OTHER' }, own, reply)).toBe(false);
    expect(onMessage({ type: 'AUTH', interactive: 'yes' }, own, reply)).toBe(false);
    expect(onMessage(null, own, reply)).toBe(false);
    expect(chromeMock().identity.launchWebAuthFlow).not.toHaveBeenCalled();
  });
});
