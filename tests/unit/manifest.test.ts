import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'));

describe('manifest', () => {
  it('is MV3 with least-privilege permissions', () => {
    expect(manifest.manifest_version).toBe(3);
    expect([...manifest.permissions].sort()).toEqual(['identity', 'storage']);
    expect([...manifest.host_permissions].sort()).toEqual(['https://oauth2.googleapis.com/*', 'https://tasks.googleapis.com/*']);
    expect(manifest.content_scripts).toBeUndefined();
  });

  it('declares popup action, service worker and icons', () => {
    expect(manifest.action.default_popup).toBe('popup.html');
    expect(manifest.background).toEqual({ service_worker: 'background.js', type: 'module' });
    expect(Object.keys(manifest.icons)).toEqual(['16', '48', '128']);
  });

  it('has an object-form CSP with an egress allowlist', () => {
    const csp = manifest.content_security_policy.extension_pages as string;
    const d = Object.fromEntries(csp.split(';').map((s) => s.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
    expect(d['object-src']).toEqual(["'none'"]);
    expect(d['base-uri']).toEqual(["'none'"]);
    expect(d['script-src']).toEqual(["'self'"]);
    expect([...d['connect-src']].sort()).toEqual(["'self'", 'https://oauth2.googleapis.com', 'https://tasks.googleapis.com']);
  });
});
