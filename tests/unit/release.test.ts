import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'cid-'));
symlinkSync(resolve('node_modules'), join(dir, 'node_modules'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (id?: string) =>
  spawnSync(process.execPath, [resolve('scripts/check-client-id.mjs')], {
    cwd: dir,
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: id },
    encoding: 'utf8',
  });

describe('check-client-id.mjs', () => {
  it.each([['', 'empty'], ['YOUR_CLIENT_ID.apps.googleusercontent.com', 'placeholder'], ['nope', 'malformed']])('fails for %s (%s)', (id) => {
    const r = run(id);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('VITE_GOOGLE_CLIENT_ID');
  });

  it('passes for a valid id', () => {
    expect(run('123-abc.apps.googleusercontent.com').status).toBe(0);
  });
});
