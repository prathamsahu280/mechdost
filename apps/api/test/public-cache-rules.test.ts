/**
 * Every write path is classified for the public cache (egress pass 3, decision 2026-12-08): each mutating route of the
 * real app matches a WRITE_RULES entry (tags or explicitly none), so a new route cannot leave a stale price behind.
 * Every READ_POLICIES path is a public GET route that exists; checkout never goes through the cache.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { READ_POLICIES, normaliseQuery, readPolicyFor, writeTagsFor } from '../src/cache/public-cache-rules';
import { buildApp } from './helpers';

let routes: { method: string; path: string }[] = [];

/** `/v1/admin/prices/:sku` → `/v1/admin/prices/x`; wildcards dropped. */
const sample = (path: string) =>
  path
    .replace(/\/:[^/]+/g, '/x')
    .replace(/\/\*$/, '')
    .replace(/\{[^}]+\}/g, 'x');

beforeAll(async () => {
  const { app } = await buildApp();
  routes = app.routes.map((r) => ({ method: r.method, path: r.path }));
});

describe('public cache rules', () => {
  it('every mutating route matches a write rule', () => {
    const writes = routes.filter((r) => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method));
    expect(writes.length).toBeGreaterThan(200);
    const unclassified = [
      ...new Set(
        writes.filter((r) => writeTagsFor(sample(r.path)) === null).map((r) => `${r.method} ${r.path}`),
      ),
    ];
    expect(unclassified).toEqual([]);
  });

  it('price, stock, photo, category, content and settings writes clear the right tags', () => {
    expect(writeTagsFor('/v1/admin/prices/CAS-1')).toEqual(['catalogue']);
    expect(writeTagsFor('/v1/admin/price-requests/x/decide')).toEqual(['catalogue']);
    expect(writeTagsFor('/v1/shop/offers/x')).toEqual(['catalogue']);
    expect(writeTagsFor('/v1/shop/products/x/photos')).toEqual(['catalogue']);
    expect(writeTagsFor('/v1/admin/catalogue/products/x/photos')).toEqual(['catalogue']);
    expect(writeTagsFor('/v1/admin/catalogue/categories/x')).toEqual(['catalogue']);
    // A paused or edited offer leaves `/raipur` and `/offers` at once: the website reads them under the tag `catalogue`.
    expect(writeTagsFor('/v1/admin/coupons/x/pause')).toEqual(['catalogue']);
    expect(writeTagsFor('/v1/orders')).toEqual(['catalogue']);
    expect(writeTagsFor('/webhooks/razorpay')).toEqual(['catalogue']);
    expect(writeTagsFor('/v1/admin/content/x/en/publish')).toEqual(['content']);
    expect(writeTagsFor('/v1/admin/site/layout')).toEqual(['site']);
    expect(writeTagsFor('/v1/admin/company')).toEqual(['site']);
    expect(writeTagsFor('/v1/admin/settings/x')).toContain('catalogue');
    expect(writeTagsFor('/v1/admin/workshops/x')).toEqual(['workshops']);
    expect(writeTagsFor('/v1/events')).toEqual([]);
  });

  it('every read policy names an existing GET route; none covers checkout, account or admin routes', () => {
    const gets = routes.filter((r) => r.method === 'GET').map((r) => sample(r.path));
    for (const p of READ_POLICIES)
      expect(
        gets.some((g) => p.path.test(g)),
        p.name,
      ).toBe(true);
    for (const g of gets)
      if (/^\/v1\/(admin|me|checkout|orders|shop|workshop\/|ustaad\/)/.test(g))
        expect(readPolicyFor(g), g).toBeNull();
    expect(
      routes.some((r) => r.method === 'GET' && readPolicyFor(sample(r.path)) && r.path.includes('checkout')),
    ).toBe(false);
  });

  it('the API never reads cookies (so a Cookie header cannot change a cached answer)', () => {
    const root = fileURLToPath(new URL('../src', import.meta.url));
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (full.endsWith('.ts')) files.push(full);
      }
    };
    walk(root);
    const readers = files.filter((f) =>
      /getCookie|getSignedCookie|header\(['"]cookie['"]\)/i.test(readFileSync(f, 'utf8')),
    );
    expect(readers).toEqual([]);
  });

  it('every route that moves stock clears the catalogue (guard: callers of shop_inventory writers, transitively)', () => {
    const movers = stockMovingRoutes();
    expect(movers.length).toBeGreaterThan(5);
    // The WhatsApp webhook clears the catalogue at run time, only when a staff Route/Approve button acted
    // (`cacheWriteTags`, 2026-12-10), so ordinary chat messages keep the cache; the middleware test checks that path.
    const dynamic = new Set(['/webhooks/whatsapp']);
    const missing = movers.filter((r) => !dynamic.has(r) && !(writeTagsFor(r) ?? []).includes('catalogue'));
    expect(missing).toEqual([]);
    expect(movers).toContain('/v1/quotes/x/accept');
  });
});

/** A call to any of `names`: `name(`. */
const callsTo = (names: Set<string>) => new RegExp(String.raw`\b(${[...names].join('|')})\(`);

/** Every `.ts` file under `dir` (tests excluded). */
function tsFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) tsFiles(full, out);
    else if (name.endsWith('.ts') && !name.endsWith('.test.ts')) out.push(full);
  }
  return out;
}

/** Top-level functions (declarations and `const x = async (`) with their bodies, by name. */
function functionsOf(text: string): Map<string, string> {
  const re = /^(?:export )?(?:async )?function\*? (\w+)|^(?:export )?const (\w+) = (?:async )?\(/gm;
  const starts: { name: string; at: number }[] = [];
  for (const m of text.matchAll(re)) starts.push({ name: m[1] ?? m[2] ?? '', at: m.index });
  const out = new Map<string, string>();
  starts.forEach((s, i) => out.set(s.name, text.slice(s.at, starts[i + 1]?.at ?? text.length)));
  return out;
}

/**
 * Mutating API routes whose handler reaches a write to `shop_inventory` (stock, reservations, prices on offers):
 * seeds are functions that update/insert/delete `shopInventory`; any function in packages/db/src or apps/api/src that
 * calls one joins the set, until nothing changes; then each route handler chunk that calls one names its route.
 */
function stockMovingRoutes(): string[] {
  const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
  const files = [...tsFiles(here('../../../packages/db/src')), ...tsFiles(here('../src'))];
  const bodies = new Map<string, string>();
  for (const f of files)
    for (const [n, b] of functionsOf(readFileSync(f, 'utf8'))) bodies.set(`${f}#${n}`, b);
  const movers = new Set<string>();
  for (const [k, b] of bodies)
    if (/\.(update|insert|delete)\(shopInventory\)/.test(b)) movers.add(k.split('#')[1] ?? '');
  for (let changed = true; changed;) {
    changed = false;
    const calls = callsTo(movers);
    for (const [k, b] of bodies) {
      const name = k.split('#')[1] ?? '';
      if (!movers.has(name) && calls.test(b)) {
        movers.add(name);
        changed = true;
      }
    }
  }
  const calls = callsTo(movers);
  const paths = new Set<string>();
  for (const f of tsFiles(here('../src/routes'))) {
    const text = readFileSync(f, 'utf8');
    const routeVars = new Map<string, { method: string; path: string }>();
    for (const m of text.matchAll(/const (\w+) = createRoute\(\{([\s\S]*?)\n\}\);/g)) {
      const method = /method: '(\w+)'/.exec(m[2] ?? '')?.[1];
      const path = /path: '([^']+)'/.exec(m[2] ?? '')?.[1];
      if (m[1] && method && path) routeVars.set(m[1], { method, path });
    }
    for (const chunk of text.split('.openapi(').slice(1)) {
      const route = routeVars.get(/^\s*(\w+)/.exec(chunk)?.[1] ?? '');
      const handler =
        chunk.split(/\n\s*\.openapi\(|\n\s*app\.(?:get|post|put|patch|delete|on|use|route)\(/)[0] ?? '';
      if (route && route.method !== 'get' && calls.test(handler)) paths.add(route.path);
    }
    for (const m of text.matchAll(
      /app\.(post|put|patch|delete)\(\s*'([^']+)'([\s\S]*?)(?=\n {2}app\.|\n {2}return |$)/g,
    ))
      if (calls.test(m[3] ?? '')) paths.add(m[2] ?? '');
  }
  return [...paths].map((p) => sample(p.startsWith('/webhooks') ? p : `/v1${p}`)).sort();
}

describe('catalogue list cache key (home range asks for available=true)', () => {
  it('keeps `available` in the key, so for-sale and all-products lists never share an entry', () => {
    const policy = readPolicyFor('/v1/catalogue/products');
    expect(policy).not.toBeNull();
    if (!policy) return;
    const on = normaliseQuery(policy, new URLSearchParams('available=true&limit=48&sort=newest&city=RPR'));
    const off = normaliseQuery(policy, new URLSearchParams('limit=48&sort=newest&city=RPR'));
    expect(on).toContain('available=true');
    expect(on).not.toEqual(off);
  });
});
