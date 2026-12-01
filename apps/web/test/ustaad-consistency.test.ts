import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// UI consistency gates (founder 2026-12-01): the Mechanic Network sources use the shared scales. The runtime check is
// the state-audit consistency layer; this guard catches the same classes at the source.
const componentsDir = fileURLToPath(new URL('../src/components/ustaad', import.meta.url));
const appDir = fileURLToPath(new URL('../src/app/[locale]/ustaad', import.meta.url));
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(tsx|css)$/.test(n) ? [p] : [];
  });
const files = [...walk(componentsDir), ...walk(appDir)].map((p) => ({ p, src: readFileSync(p, 'utf8') }));
const hits = (re: RegExp) => files.filter((f) => re.test(f.src)).map((f) => f.p);

describe('Mechanic Network source follows the consistency scales', () => {
  it('finds the sources', () => {
    expect(files.length).toBeGreaterThan(50);
  });
  it('uses the shared focus ring (3 px, offset 3) and no ring-2 focus', () => {
    expect(hits(/focus-visible:outline-offset-2\b/)).toEqual([]);
    expect(hits(/focus-visible:ring-2/)).toEqual([]);
    expect(hits(/outline-offset: 2px/)).toEqual([]);
  });
  it('keeps icons on the 16/18/20/24 scale (no 22, 26, 28 or 32 px icons)', () => {
    expect(hits(/<UstaadIcon[^>]*size=\{(22|26|28|32)\}/)).toEqual([]);
    expect(hits(/size=\{big \? 32 : 26\}/)).toEqual([]);
  });
  it('uses colour tokens, not the off-palette brass literal or a colour mix', () => {
    expect(hits(/color: #f6c453/i)).toEqual([]);
    expect(hits(/background: color-mix\(in srgb, var\(--color-brass\) 14%/)).toEqual([]);
  });
  it('keeps headings on the type scale (no 22 px clamp floor)', () => {
    expect(hits(/clamp\(22px,[0-9.]+vw,28px\)/)).toEqual([]);
  });
  it('keeps the dock padding on the 4 px grid', () => {
    expect(readFileSync(join(componentsDir, 'shell/ustaad-nav.tsx'), 'utf8')).not.toMatch(/px-0\.5/);
  });
});
