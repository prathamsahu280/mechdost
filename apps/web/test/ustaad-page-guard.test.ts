import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Live 2026-11-28: signed out during the staff preview, /ustaad answered 404 but the HTML still carried the network's
// messages (name, tagline, banned-screen text) — Next renders a page in parallel with its layout, so the layout's
// notFound() alone does not stop the page's own ClientMessages. Every page runs the same guard first.
const root = fileURLToPath(new URL('../src/app/[locale]/ustaad', import.meta.url));
const pages = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? pages(p) : n === 'page.tsx' ? [p] : [];
  });

describe('every Mechanic Network page guards itself on the server', () => {
  const files = pages(root);
  it('finds the pages', () => {
    expect(files.length).toBeGreaterThan(20);
  });
  for (const f of files) {
    it(f.slice(root.length), () => {
      const src = readFileSync(f, 'utf8');
      if (/\bredirect\(/.test(src) && !src.includes('ClientMessages')) return; // redirect-only pages render nothing
      expect(src).toMatch(/await guardUstaadPage\(/);
      // Only the Home may take the signed-out placeholder (founder 2026-12-01); every other page keeps the real 404.
      if (!f.endsWith(`ustaad${sep}page.tsx`)) expect(src).not.toMatch(/allowPreview/);
    });
  }
  it('the guard 404s when the network is off or hidden from this viewer', () => {
    const g = readFileSync(new URL('../src/lib/ustaad/page-guard.ts', import.meta.url), 'utf8');
    expect(g).toMatch(/access === 'off'\) notFound\(\)/);
    expect(g).toMatch(/ustaadHiddenOnServer\(/);
  });
  // UI state audit 2026-11-29: asking the API before reading the request let `next build` (no API) bake "off" into
  // the static pages (welcome, learn, jobs, create…) as a 404 that never went away. The request comes first.
  it('the guard and the layout read the request before asking the API', () => {
    for (const file of ['../src/lib/ustaad/page-guard.ts', '../src/app/[locale]/ustaad/layout.tsx']) {
      const src = readFileSync(new URL(file, import.meta.url), 'utf8');
      const cookiesAt = src.indexOf('await cookies()');
      const accessAt = src.indexOf('await publishedUstaadAccess()');
      expect(cookiesAt, file).toBeGreaterThan(-1);
      expect(accessAt, file).toBeGreaterThan(cookiesAt);
    }
  });
});
