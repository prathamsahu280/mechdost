/**
 * JS budget (spec 16, hard rule 6; incident 2026-12-03: `/shop` 180.0 KB gz, `/cart` 179.9, product page 179.1 in
 * the demo build CI measures). Turbopack keeps every export of a module that any page uses, so a first-load island
 * that imports one cart function from `demo/store.ts` shipped the whole order, routing, delivery-code and service
 * request code to every storefront page. The fix keeps cold code in its own modules; this guard walks the static
 * imports (type-only imports are erased, `import()` is lazy) from the islands the storefront loads first and fails
 * when one of them reaches a cold module again.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', 'src');

/** Client islands in the first load of `/`, `/shop`, `/shop/<slug>` and `/cart` (header, cards, buy box, cart, home partner space). */
const FIRST_LOAD = [
  'components/commerce/cart-pill.tsx',
  'components/catalogue/add-to-cart-button.tsx',
  'components/auth/account-menu.tsx',
  'components/notices/bell.tsx',
  'components/site/site-overrides.tsx',
  'components/commerce/seller-note.tsx',
  'components/catalogue/shop-browser.tsx',
  'components/catalogue/size-buy-box.tsx',
  'components/reviews/local-reviews.tsx',
  'components/commerce/cart-view.tsx',
  'components/partners/partner-space.tsx',
];

/**
 * Cold modules: orders, routing and service requests; partner applications and invites; the workshop list; the admin
 * site-config writers; every Hindi content table (the cart needs only the product names, `i18n/product-name.ts`).
 */
const COLD = [
  'demo/store.ts',
  'demo/partner-store.ts',
  'demo/workshops.ts',
  'demo/site-config-admin.ts',
  'demo/i18n/hi.ts',
  'demo/i18n/localize.ts',
];

function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith('@/')) base = join(SRC, spec.slice(2));
  else if (spec.startsWith('.')) base = resolve(from, '..', spec);
  else return null; // packages are outside this guard
  for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
    const p = base + ext;
    if (existsSync(p) && /\.tsx?$/.test(p)) return p;
  }
  return null;
}

/** Value imports and re-exports of a module (type-only ones are erased by the compiler). */
function staticImports(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const out: string[] = [];
  const re = /^\s*(?:import|export)\s+(type\s+)?([^;]*?)\s*from\s*'([^']+)'/gms;
  for (const m of text.matchAll(re)) {
    const [, typeOnly, clause = '', spec = ''] = m;
    if (typeOnly) continue;
    const named = /^\{([^}]*)\}$/.exec(clause.trim());
    if (named) {
      const names = (named[1] ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (names.length > 0 && names.every((n) => n.startsWith('type '))) continue;
    }
    out.push(spec);
  }
  for (const m of text.matchAll(/^\s*import\s+'([^']+)'/gm)) out.push(m[1] ?? '');
  return out;
}

/** Every module reachable through static value imports, with the chain that reached it. */
function reach(entry: string): Map<string, string[]> {
  const seen = new Map<string, string[]>();
  const start = join(SRC, entry);
  const queue: [string, string[]][] = [[start, [entry]]];
  while (queue.length > 0) {
    const next = queue.shift();
    if (!next) break;
    const [file, chain] = next;
    if (seen.has(file)) continue;
    seen.set(file, chain);
    for (const spec of staticImports(file)) {
      const target = resolveImport(file, spec);
      if (target && !seen.has(target))
        queue.push([target, [...chain, relative(SRC, target).replaceAll('\\', '/')]]);
    }
  }
  return seen;
}

describe('first-load storefront islands never reach cold demo modules', () => {
  for (const entry of FIRST_LOAD) {
    it(entry, () => {
      const reached = reach(entry);
      const hits = COLD.flatMap((cold) => {
        const chain = reached.get(join(SRC, cold));
        return chain ? [chain.join(' -> ')] : [];
      });
      expect(hits).toEqual([]);
    });
  }

  it('the shop listing loads the demo catalogue after the page (the server passes the first results)', () => {
    const reached = reach('components/catalogue/shop-browser.tsx');
    expect(reached.get(join(SRC, 'demo/catalogue.ts'))?.join(' -> ')).toBeUndefined();
    const browser = readFileSync(join(SRC, 'components/catalogue/shop-browser.tsx'), 'utf8');
    expect(browser).toMatch(/import\('@\/demo\/catalogue'\)/);
  });

  it('the walker sees through to the cart core (sanity check)', () => {
    const reached = reach('components/commerce/cart-pill.tsx');
    expect(reached.has(join(SRC, 'demo/cart-store.ts'))).toBe(true);
  });
});
