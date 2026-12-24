/**
 * The JS weight of one page, measured one way for both builds (spec 16): `e2e/js-budget.api.ts` (the build customers get,
 * the gate since 2026-12-24) and `measure-js.mjs` (demo data, printed only, until the demo is gone).
 */
import { readFileSync } from 'node:fs';
import { get } from 'node:http';
import { fileURLToPath } from 'node:url';

export const BUDGET_KB = 180;

/** The pages over the limit, as the failing gate names them. Scripts fetched after the page (`later`) do not count. */
export const overBudget = (rows) =>
  rows
    .filter((m) => m.ownKb > BUDGET_KB)
    .map((m) => `${m.path}: ${m.ownKb.toFixed(2)} KB gz, limit ${BUDGET_KB}`);

/**
 * Rows that are no measurement of their page: another answer than 200, no script named, a named script nobody weighed, or
 * not the loaded page (the shop answers 200 before its products are there). Such a number must not pass as a small page.
 */
export const notWeighed = (rows) =>
  rows.flatMap((m) => [
    ...(m.status === 200 ? [] : [`${m.path} answered ${m.status}`]),
    ...(m.named > 0 ? [] : [`${m.path} names no script`]),
    ...m.unweighed.map((script) => `${m.path}: no size for ${script}`),
    ...(m.loaded ? [] : [`${m.path} did not show what the loaded page shows`]),
  ]);

const DAY_MS = 86_400_000;
const INDIA_MS = 5.5 * 3_600_000;
/** The furthest last day the variable may name. */
const MAX_DAYS = 7;

/**
 * `JS_BUDGET_REPORT_ONLY_UNTIL=2026-12-31`: a repository variable only a person sets, so a security update is never held back
 * by a few hundred bytes (docs/runbooks/deploy.md § 4.5). Through that day in India the gate prints and does not fail. It
 * ends by itself; a value that is not a day at most seven days ahead changes nothing.
 */
export function reportOnlyUntil(value, now) {
  if (!value) return { active: false, why: '' };
  const name = `JS_BUDGET_REPORT_ONLY_UNTIL=${value}`;
  const start = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : Number.NaN;
  if (Number.isNaN(start) || new Date(start).toISOString().slice(0, 10) !== value)
    return { active: false, why: `${name} is not a day like 2026-12-31: ignored` };
  const today = Math.floor((now + INDIA_MS) / DAY_MS) * DAY_MS;
  if (start < today) return { active: false, why: `${name} is over: the limit counts again` };
  if (start > today + MAX_DAYS * DAY_MS)
    return { active: false, why: `${name} is more than ${MAX_DAYS} days ahead: ignored` };
  return { active: true, why: `${name}: the JS limit is only printed through that day` };
}

/**
 * Each page in both builds. The pretend API knows only its own products (`e2e/state-audit/api-mode/server-mock.ts`), so
 * the product pages have another address in the real build; a demo address would weigh the 404 page. `shows`: a product of
 * the pretend API, on the pages that answer 200 before their data is there.
 */
export const PAGES = [
  { demo: '/' },
  { demo: '/shop', shows: 'Audit product 1' },
  // Refine filters on (founder 2026-12-21): the page with chips, and the Hindi list.
  { demo: '/shop?brand=castrol&min=100&stock=1', shows: 'Audit product 1' },
  { demo: '/hi/shop', shows: 'ऑडिट उत्पाद 1' },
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

/** The scripts named in the server's HTML that a current browser loads (`nomodule` is for old ones), without repeats. */
const scriptsOf = (html, base) => [
  ...new Set(
    [...html.matchAll(/<script(?![^>]*\snomodule)[^>]+src="([^"]+)"/gi)].map((m) => new URL(m[1], base).href),
  ),
];

/** A page that is still busy after this long fails under its own name, not as a run that took too long. */
const PAGE_MS = 30_000;

/**
 * Opens the page in a clean browser and sums the compressed size of its scripts. `own` = scripts named in the server's
 * HTML (what must load before the page is interactive). `later` = everything else (route prefetch for links in view,
 * lazy islands), reported apart.
 */
export async function measurePage(browser, base, path, shows = '') {
  const context = await browser.newContext({ storageState: visitor(base) });
  const page = await context.newPage();
  const scripts = new Map();
  const sizing = [];
  page.on('response', (res) => {
    if (res.request().resourceType() !== 'script') return;
    const size = res
      .request()
      .sizes()
      .then((sizes) => scripts.set(res.url(), sizes.responseBodySize))
      // No size: `unweighed` names the script when the page itself asks for it.
      .catch(() => undefined);
    sizing.push(size);
  });
  const res = await page.goto(base + path, { waitUntil: 'networkidle', timeout: PAGE_MS });
  const named = new Set(scriptsOf((await res?.text()) ?? '', base));
  const loaded = shows === '' || (await page.locator('body').innerText()).includes(shows);
  await Promise.all(sizing);
  await context.close();
  const all = [...scripts].map(([url, bytes]) => ({ path: new URL(url).pathname, url, kb: bytes / 1024 }));
  const own = all.filter((s) => named.has(s.url)).sort((a, b) => b.kb - a.kb);
  const later = all.filter((s) => !named.has(s.url));
  const sum = (list) => list.reduce((total, s) => total + s.kb, 0);
  return {
    path,
    status: res?.status() ?? 0,
    named: named.size,
    unweighed: [...named].filter((url) => !scripts.has(url)).map((url) => new URL(url).pathname),
    loaded,
    own,
    later,
    ownKb: sum(own),
    laterKb: sum(later),
  };
}

/** The line of one page, the same in both tables. */
export const summary = (m) =>
  `${m.path.padEnd(40)} ${m.status}  page ${m.ownKb.toFixed(1)} KB gz (${m.own.length})  + later ${m.laterKb.toFixed(1)} KB (${m.later.length})`;

/** The bytes as they travel (a browser's `Accept-Encoding`), not unpacked. */
const download = (url, signal) =>
  new Promise((done, fail) => {
    get(url, { headers: { 'accept-encoding': 'gzip' }, signal }, (res) => {
      const parts = [];
      res.on('data', (part) => parts.push(part));
      res.on('end', () => done({ status: res.statusCode ?? 0, body: Buffer.concat(parts) }));
      res.on('error', fail);
    }).on('error', fail);
  });

/**
 * The own weight of every ready-made English page of a build folder, without a browser: seconds for all of them, and
 * 0.1 to 0.3 KB under `measurePage`. For the pages that have no limit (spec 16 "Known gap"). Gives up, with an error, when
 * all of them together take longer than `ms`.
 */
export async function weighReadyPages(base, dist, ms) {
  const signal = AbortSignal.timeout(ms);
  const { routes } = JSON.parse(readFileSync(`${dist}/prerender-manifest.json`, 'utf8'));
  const sizes = new Map();
  const rows = [];
  for (const route of Object.keys(routes).filter((r) => /^\/en(\/|$)/.test(r))) {
    const path = route.slice(3) || '/';
    // A page that only forwards (`/support`) is not followed: the other page has its own line.
    const page = await fetch(base + path, { redirect: 'manual', signal });
    if (page.status >= 300 && page.status < 400) continue;
    const scripts = scriptsOf(await page.text(), base);
    for (const url of scripts)
      if (!sizes.has(url)) sizes.set(url, (await download(url, signal)).body.length / 1024);
    rows.push({ path, status: page.status, ownKb: scripts.reduce((t, url) => t + sizes.get(url), 0) });
  }
  return rows.sort((a, b) => b.ownKb - a.ownKb);
}
