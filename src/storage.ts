export type Prefs = { selectedListId?: string; showCompleted: boolean };
export type StoredToken = { accessToken: string; expiresAt: number };

const PREFS_KEY = 'prefs';
const TOKEN_KEY = 'token';

export async function getPrefs(): Promise<Prefs> {
  const r = await chrome.storage.local.get(PREFS_KEY);
  const p = (r[PREFS_KEY] ?? {}) as Partial<Prefs>;
  return {
    selectedListId: typeof p.selectedListId === 'string' ? p.selectedListId : undefined,
    showCompleted: p.showCompleted === true,
  };
}

export async function setPrefs(patch: Partial<Prefs>): Promise<void> {
  await chrome.storage.local.set({ [PREFS_KEY]: { ...(await getPrefs()), ...patch } });
}

export async function clearPrefs(): Promise<void> {
  await chrome.storage.local.remove(PREFS_KEY);
}

export async function readToken(): Promise<StoredToken | null> {
  const r = await chrome.storage.session.get(TOKEN_KEY);
  const t = r[TOKEN_KEY] as Partial<StoredToken> | undefined;
  return t && typeof t.accessToken === 'string' && typeof t.expiresAt === 'number'
    ? { accessToken: t.accessToken, expiresAt: t.expiresAt }
    : null;
}

export async function writeToken(token: StoredToken): Promise<void> {
  await chrome.storage.session.set({ [TOKEN_KEY]: token });
}

export async function clearToken(): Promise<void> {
  await chrome.storage.session.remove(TOKEN_KEY);
}
