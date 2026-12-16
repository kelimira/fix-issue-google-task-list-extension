import { afterEach, beforeEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

export const REDIRECT = 'https://abc.chromiumapp.org/';

function area() {
  let data: Record<string, unknown> = {};
  return {
    get: vi.fn(async (key: string) => (key in data ? { [key]: structuredClone(data[key]) } : {})),
    set: vi.fn(async (items: Record<string, unknown>) => {
      data = { ...data, ...structuredClone(items) };
    }),
    remove: vi.fn(async (key: string) => {
      delete data[key];
    }),
    dump: () => data,
  };
}

beforeEach(() => {
  vi.stubGlobal('chrome', {
    storage: { local: area(), session: area() },
    identity: { getRedirectURL: () => REDIRECT, launchWebAuthFlow: vi.fn() },
    runtime: { id: 'abc', sendMessage: vi.fn(), onMessage: { addListener: vi.fn() } },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
