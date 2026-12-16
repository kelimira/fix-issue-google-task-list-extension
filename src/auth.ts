import { CLIENT_ID, REVOKE_URL, SCOPE, isConfigured } from './config';
import { clearPrefs, clearToken, readToken, writeToken } from './storage';

export type AuthMsg = { type: 'AUTH'; interactive: boolean };
export type AuthErrorCode = 'cancelled' | 'denied' | 'invalid' | 'unconfigured' | 'network';
export type AuthReply = { ok: true } | { ok: false; code: AuthErrorCode; message: string };
export type ParsedRedirect =
  | { ok: true; accessToken: string; expiresIn: number }
  | { ok: false; code: AuthErrorCode; message: string };

export class AuthError extends Error {
  constructor(readonly code: AuthErrorCode, message: string) {
    super(message);
    this.name = 'AuthError';
  }
}

const EXPIRY_MARGIN_MS = 60_000;
const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';

export function newState(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function buildAuthUrl(state: string): string {
  const p = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: chrome.identity.getRedirectURL(),
    response_type: 'token',
    scope: SCOPE,
    state,
    include_granted_scopes: 'false',
  });
  return `${AUTH_ENDPOINT}?${p.toString()}`;
}

const bad = (message: string, code: AuthErrorCode = 'invalid'): ParsedRedirect => ({ ok: false, code, message });

/** Constant-shape comparison so a mismatch does not leak the matching prefix length. */
function sameState(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export function parseRedirect(responseUrl: string, expectedState: string | null): ParsedRedirect {
  if (!responseUrl.startsWith(chrome.identity.getRedirectURL())) return bad('Unexpected redirect origin');
  let url: URL;
  try {
    url = new URL(responseUrl);
  } catch {
    return bad('Malformed redirect');
  }
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const error = hash.get('error') ?? url.searchParams.get('error');
  if (error) return bad(error, error === 'access_denied' ? 'denied' : 'invalid');
  const state = hash.get('state');
  if (expectedState === null || state === null || !sameState(state, expectedState)) return bad('State mismatch');
  const accessToken = hash.get('access_token');
  if (!accessToken) return bad('Missing access token');
  if (hash.get('token_type')?.toLowerCase() !== 'bearer') return bad('Unsupported token type');
  const expiresIn = Number(hash.get('expires_in'));
  if (!Number.isFinite(expiresIn) || expiresIn <= 0) return bad('Invalid token lifetime');
  if (!(hash.get('scope') ?? '').split(/\s+/).includes(SCOPE)) return bad('Required scope was not granted');
  return { ok: true, accessToken, expiresIn };
}

let flow: Promise<AuthReply> | null = null;

/** Service worker only: owns the OAuth window so the flow survives the popup closing. */
export function runAuthFlow(interactive: boolean): Promise<AuthReply> {
  flow ??= doFlow(interactive).finally(() => {
    flow = null;
  });
  return flow;
}

async function doFlow(interactive: boolean): Promise<AuthReply> {
  if (!isConfigured()) return { ok: false, code: 'unconfigured', message: 'OAuth client ID not configured' };
  const state = newState();
  let responseUrl: string | undefined;
  try {
    responseUrl = await chrome.identity.launchWebAuthFlow({ url: buildAuthUrl(state), interactive });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Sign-in failed';
    return { ok: false, code: /network|ERR_/i.test(message) ? 'network' : 'cancelled', message };
  }
  if (!responseUrl) return { ok: false, code: 'cancelled', message: 'Sign-in cancelled' };
  const parsed = parseRedirect(responseUrl, state);
  if (!parsed.ok) return parsed;
  await writeToken({ accessToken: parsed.accessToken, expiresAt: Date.now() + parsed.expiresIn * 1000 });
  return { ok: true };
}

let inflight: Promise<string> | null = null;

/** Popup side: cached token, else one shared AUTH round trip through the service worker. */
export function getToken(interactive: boolean): Promise<string> {
  inflight ??= fetchToken(interactive).finally(() => {
    inflight = null;
  });
  return inflight;
}

async function fetchToken(interactive: boolean): Promise<string> {
  const cached = await readToken();
  if (cached && cached.expiresAt - Date.now() > EXPIRY_MARGIN_MS) return cached.accessToken;
  const msg: AuthMsg = { type: 'AUTH', interactive };
  const reply = (await chrome.runtime.sendMessage(msg)) as AuthReply | undefined;
  if (reply && !reply.ok) throw new AuthError(reply.code, reply.message);
  const fresh = await readToken();
  if (!fresh) throw new AuthError('cancelled', 'Not signed in');
  return fresh.accessToken;
}

export async function signOut(): Promise<void> {
  const token = await readToken();
  try {
    if (token) {
      await fetch(REVOKE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: token.accessToken }).toString(),
      });
    }
  } catch {
    // Revocation is best effort; local state is cleared regardless.
  }
  await Promise.all([clearToken(), clearPrefs()]);
}
