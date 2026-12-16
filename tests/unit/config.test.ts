import { describe, expect, it } from 'vitest';
import { PLACEHOLDER_CLIENT_ID, isConfigured } from '../../src/config';

describe('isConfigured', () => {
  it.each([
    ['', false],
    [PLACEHOLDER_CLIENT_ID, false],
    ['not-a-client-id', false],
    ['abc.apps.googleusercontent.com.evil.com', false],
    ['123-abc_def.apps.googleusercontent.com', true],
  ])('%s -> %s', (id, expected) => {
    expect(isConfigured(id)).toBe(expected);
  });

  it('defaults to the build-time client id', () => {
    expect(isConfigured()).toBe(true);
  });
});
