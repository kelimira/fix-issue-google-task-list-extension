import { afterEach, describe, expect, it } from 'vitest';
import { formatDue } from '../../src/format';

const original = process.env.TZ;
afterEach(() => {
  if (original === undefined) delete process.env.TZ;
  else process.env.TZ = original;
});

describe('formatDue under extreme time zones', () => {
  it.each(['America/Los_Angeles', 'Pacific/Kiritimati'])('shows the 5th in %s', (tz) => {
    process.env.TZ = tz;
    expect(formatDue('2026-03-05T00:00:00.000Z')).toMatch(/\b5\b/);
  });
});
