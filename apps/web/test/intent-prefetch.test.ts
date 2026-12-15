import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { INTENT } from '@/lib/intent-link';

/**
 * Prefetch on intent, not on sight (2026-12-15): one visit to /shop plus six scrolls made 87 `_rsc` requests, nearly all
 * viewport prefetches (24 product pages, every category link), and a burst of them took the API's database connections.
 * The browser count is `e2e/state-audit/ustaad-feed-tabs.shots.ts`'s sibling `prefetch-count.shots.ts`; these guard the wiring.
 */
const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../src/${rel}`, import.meta.url)), 'utf8');

describe('links prefetch on intent', () => {
  it('the marker turns the viewport prefetch off and names the listener', () => {
    expect(INTENT).toEqual({ prefetch: false, 'data-prefetch': 'intent' });
  });

  it('every site link is built from it: LocalLink first, a caller may still override', () => {
    const local = read('components/ui/local-link.tsx');
    expect(local).toMatch(/\{\.\.\.INTENT\}\s+\{\.\.\.props\}/);
  });

  it('the public chrome and product-card links use it, and the page mounts the one listener', () => {
    for (const f of [
      'components/site/nav-links.tsx',
      'components/site/mobile-tab-bar.tsx',
      'components/home/segment-tile-link.tsx',
      'components/catalogue/compare-tray.tsx',
    ])
      expect(read(f), f).toContain('data-prefetch="intent"');
    expect(read('app/[locale]/layout.tsx')).toContain('<IntentPrefetchLoader />');
  });

  it('the listener prefetches same-origin paths once, never with data saver on', () => {
    const src = read('components/site/intent-prefetch.tsx');
    expect(src).toContain('a[data-prefetch="intent"][href]');
    expect(src).toContain("href.startsWith('//')");
    expect(src).toContain('done.has(href)');
    expect(src).toContain('saveData');
  });
});
