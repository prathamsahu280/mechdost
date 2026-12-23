/**
 * The JS weight of one page, measured one way for both builds (spec 16): `measure-js.mjs` (demo data, the gate) and
 * `e2e/js-budget.api.ts` (the build customers get, report only).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const BUDGET_KB = 180;

/**
 * Each page in both builds. The pretend API knows only its own products (`e2e/state-audit/api-mode/server-mock.ts`), so
 * the product pages have another address in the real build; a demo address would weigh the 404 page.
 */
export const PAGES = [
  { demo: '/' },
  { demo: '/shop' },
  // Refine filters on (founder 2026-12-21): the page with chips, and the Hindi list.
  { demo: '/shop?brand=castrol&min=100&stock=1' },
  { demo: '/hi/shop' },
  { demo: '/shop/castrol-activ-4t-20w40-900ml', real: '/shop/audit-product-0' },
  { demo: '/shop/car-tyre-185-65-r15', real: '/shop/audit-sizes' },
  {
    demo: '/compare?p=castrol-activ-4t-20w40-900ml,motul-3100-4t-10w30-1l,hp-racer4-20w40-900ml',
    real: '/compare?p=audit-product-0,audit-product-1,audit-product-2',
  },
  { demo: '/workshops' },
  { demo: '/cart' },
  { demo: '/hi' },
  // Gated since Q-RCPT-1 (2026-12-05): 194.1 → 177.4 and 229.1 → 175.6 KB gz in the demo build, no behaviour change.
  { demo: '/checkout' },
  { demo: '/orders/MD-RPR-2026-HND001?new=1' },
];

/** A visitor who has answered the privacy question. The stored answer belongs to one address, so it follows the server's. */
function visitor(base) {
  const file = fileURLToPath(new URL('../e2e/fixtures/consent-decided.json', import.meta.url));
  const state = JSON.parse(readFileSync(file, 'utf8'));
  return { ...state, origins: state.origins.map((o) => ({ ...o, origin: new URL(base).origin })) };
}

/**
 * Opens the page in a clean browser and sums the compressed size of its scripts. `own` = scripts named in the server's
 * HTML (what must load before the page is interactive). `later` = everything else (route prefetch for links in view,
 * lazy islands), reported apart.
 */
export async function measurePage(browser, base, path) {
  const context = await browser.newContext({ storageState: visitor(base) });
  const page = await context.newPage();
  const scripts = new Map();
  page.on('response', async (res) => {
    if (res.request().resourceType() !== 'script') return;
    try {
      const sizes = await res.request().sizes();
      scripts.set(res.url(), sizes.responseBodySize);
    } catch {
      /* navigation aborted */
    }
  });
  const res = await page.goto(base + path, { waitUntil: 'networkidle' });
  const html = (await res?.text()) ?? '';
  const named = new Set(
    [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => new URL(m[1], base).href),
  );
  await context.close();
  const all = [...scripts].map(([url, bytes]) => ({ path: new URL(url).pathname, url, kb: bytes / 1024 }));
  const own = all.filter((s) => named.has(s.url)).sort((a, b) => b.kb - a.kb);
  const later = all.filter((s) => !named.has(s.url));
  const sum = (list) => list.reduce((total, s) => total + s.kb, 0);
  return { path, status: res?.status() ?? 0, own, later, ownKb: sum(own), laterKb: sum(later) };
}

/** The line of one page, the same in both tables. */
export const summary = (m) =>
  `${m.path.padEnd(40)} ${m.status}  page ${m.ownKb.toFixed(1)} KB gz (${m.own.length})  + later ${m.laterKb.toFixed(1)} KB (${m.later.length})`;
