/**
 * Egress pass 3 (decision 2026-12-08): the website's data cache holds public answers only. Every module that caches an
 * API answer (`next: { revalidate, tags }`) is anonymous (no Authorization, no ID token); signed-in reads stay
 * `no-store`; each cached tag is one the API can refresh through `/api/revalidate`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REVALIDATE_TAGS } from '@/lib/revalidate-request';

const root = fileURLToPath(new URL('../src', import.meta.url));
function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sources(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}
const files = sources(root).map((f) => ({ f, s: readFileSync(f, 'utf8') }));
const cachingFiles = files.filter(({ s }) => /next:\s*\{\s*revalidate|get\(url,\s*\{\s*revalidate/.test(s));

describe('website data cache: public answers only', () => {
  it('finds the public sources (catalogue, site config, content, workshops)', () => {
    const names = cachingFiles.map(({ f }) => f.replaceAll('\\', '/').split('/src/')[1]);
    for (const n of [
      'lib/catalogue/api-source.ts',
      'lib/site-config-content.ts',
      'lib/trust-content.ts',
      'lib/workshops-api-source.ts',
    ])
      expect(names).toContain(n);
  });

  it('no cached fetch carries a sign-in (Authorization, bearer token, ID token)', () => {
    const signedIn = cachingFiles
      .filter(({ s }) => /authorization|bearer|getIdToken|idToken/i.test(s))
      .map(({ f }) => f);
    expect(signedIn).toEqual([]);
  });

  it('signed-in server reads stay no-store (orders, quotes, admin)', () => {
    for (const n of ['lib/orders-api.ts', 'lib/quote-api.ts', 'lib/admin-api.ts']) {
      const file = files.find(({ f }) => f.replaceAll('\\', '/').endsWith(n));
      expect(file?.s, n).toContain("cache: 'no-store'");
      expect(file?.s, n).not.toMatch(/next:\s*\{\s*revalidate/);
    }
  });

  it('cached catalogue, workshop and site tags are ones the API can refresh', () => {
    for (const tag of [
      'catalogue',
      'workshops',
      'content',
      'site-layout',
      'company',
      'roadside-city',
      'ustaad-access',
    ])
      expect(REVALIDATE_TAGS).toContain(tag);
  });
});
