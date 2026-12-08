/**
 * Every write path is classified for the public cache (egress pass 3, decision 2026-12-08): each mutating route of the
 * real app matches a WRITE_RULES entry (tags or explicitly none), so a new route cannot leave a stale price behind.
 * Every READ_POLICIES path is a public GET route that exists; checkout never goes through the cache.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { READ_POLICIES, readPolicyFor, writeTagsFor } from '../src/cache/public-cache-rules';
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
});
