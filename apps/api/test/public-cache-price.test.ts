/**
 * Integration (egress pass 3, decision 2026-12-08): with the public cache on, an admin price change is visible to an
 * anonymous shopper on the very next read, and the website is asked to refresh its catalogue tag. Checkout quotes are
 * POSTs and never pass through the cache.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { seedRaipurDemo, type DemoFixture } from '@mechdost/db/demo-seed';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import { PublicCache } from '../src/cache/public-cache';
import { bearer, buildApp } from './helpers';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../packages/db/seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const SLUG = 'castrol-activ-4t-20w40-900ml';
const SKU = 'CAS-ACT4T-0900';

let ctx: Awaited<ReturnType<typeof buildApp>>;
const revalidated: string[][] = [];

beforeAll(async () => {
  ctx = await buildApp({
    publicCache: new PublicCache({ redis: null }),
    revalidate: (tags) => {
      revalidated.push([...tags]);
      return Promise.resolve();
    },
  });
  await seedRaipurDemo(ctx.db, fixture);
});

async function catalogueManager() {
  const token = ctx.verifier.add('eyJhbGciOiJub25lIn0.eyJzdWIiOiJwYy0wMSJ9.pc01', {
    firebaseUid: 'pc-01',
    phone: '+919877700001',
    email: 'pc-01@example.com',
    emailVerified: true,
  });
  const user = await ensureUser(ctx.db, {
    firebaseUid: 'pc-01',
    phone: '+919877700001',
    email: 'pc-01@example.com',
    emailVerified: true,
  });
  await grantRole(ctx.db, { userId: user.id, role: 'catalogue_manager', grantedBy: null });
  return { ...bearer(token), 'content-type': 'application/json' };
}

describe('public cache with the real API', () => {
  it('an admin price change shows on the next anonymous read (product page and listing)', async () => {
    const productUrl = `/v1/catalogue/products/${SLUG}?city=RPR&locale=en`;
    const listUrl = `/v1/catalogue/products?city=RPR&locale=en&q=castrol`;
    const first = await ctx.app.request(productUrl);
    expect(first.status).toBe(200);
    expect(first.headers.get('x-cache')).toBe('MISS');
    const before = await first.text();
    const hit = await ctx.app.request(productUrl);
    expect(hit.headers.get('x-cache')).toBe('HIT');
    expect(await hit.text()).toBe(before);
    expect(hit.headers.get('cache-control')).toMatch(/^public/);
    await ctx.app.request(listUrl);
    expect((await ctx.app.request(listUrl)).headers.get('x-cache')).toBe('HIT');

    const put = await ctx.app.request(`/v1/admin/prices/${SKU}`, {
      method: 'PUT',
      headers: await catalogueManager(),
      body: JSON.stringify({ city: 'RPR', pincode: null, pricePaise: 46_000, version: null }),
    });
    expect(put.status).toBe(200);

    const after = await ctx.app.request(productUrl);
    expect(after.headers.get('x-cache')).toBe('MISS');
    const afterBody = await after.text();
    expect(afterBody).not.toBe(before);
    expect(afterBody).toContain('46000');
    expect((await ctx.app.request(listUrl)).headers.get('x-cache')).toBe('MISS');
    await new Promise((r) => setTimeout(r, 700)); // website revalidation is batched (500 ms)
    expect(revalidated.flat()).toContain('catalogue');
  });

  it('signed-in reads bypass the cache; a checkout quote is never cached', async () => {
    const headers = await catalogueManager();
    const res = await ctx.app.request(`/v1/catalogue/products/${SLUG}?city=RPR`, { headers });
    expect(res.headers.get('x-cache')).toBe('BYPASS');
    const quote = await ctx.app.request('/v1/checkout/quote', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ city: 'RPR', lines: [] }),
    });
    expect(quote.headers.get('x-cache')).toBeNull();
  });
});
