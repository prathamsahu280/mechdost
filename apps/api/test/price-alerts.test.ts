/**
 * Price-drop and back-in-stock alert routes over HTTP (founder 2026-12-21; spec 10): signed-in only, strict body, private answers,
 * the consent is recorded by asking, own data only (a foreign id is a 404), "stop all" withdraws the consent, the write rate limit.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
// First: loading the app extends Zod with .openapi() before the shared schemas are created.
import { bearer, buildApp, type ErrorJson } from './helpers';
import { seedRaipurDemo, type DemoFixture } from '@mechdost/db/demo-seed';
import * as s from '@mechdost/db/schema';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import { AlertDto, AlertListDto, AlertStateDto } from '@mechdost/shared/engagement';
import { ALERT_WRITE_RATE } from '../src/routes/price-alerts';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../packages/db/seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const SKU = 'CAS-ACT4T-0900';

let ctx: Awaited<ReturnType<typeof buildApp>>;
interface Person {
  id: string;
  headers: Record<string, string>;
}

async function person(n: string): Promise<Person> {
  const identity = {
    firebaseUid: `pal-${n}`,
    phone: `+9198555555${n}`,
    email: `pal-${n}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-pal-00000000${n}`, identity);
  const user = await ensureUser(ctx.db, identity);
  return { id: user.id, headers: { ...bearer(token), 'content-type': 'application/json' } };
}
const call = async (p: Person | null, method: string, path: string, payload?: unknown) => {
  const res = await ctx.app.request(`/v1${path}`, {
    method,
    headers: p?.headers ?? {},
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
  const text = await res.text();
  return {
    status: res.status,
    headers: res.headers,
    body: (text ? JSON.parse(text) : null) as Record<string, unknown> & ErrorJson,
  };
};
const ask = { sku: SKU, city: 'RPR', kind: 'price_drop', source: 'product_page' };

beforeAll(async () => {
  ctx = await buildApp();
  await seedRaipurDemo(ctx.db, fixture);
});

describe('alert routes', () => {
  it('are for signed-in people only', async () => {
    expect((await call(null, 'GET', '/me/alerts')).status).toBe(401);
    expect((await call(null, 'POST', '/me/alerts', ask)).status).toBe(401);
    expect((await call(null, 'POST', '/me/alerts/stop')).status).toBe(401);
    expect((await call(null, 'DELETE', `/me/alerts/${crypto.randomUUID()}`)).status).toBe(401);
  });

  it('asking records the consent, is private, repeats as the same alert and lists', async () => {
    const asha = await person('01');
    const state = await call(asha, 'GET', `/me/alerts/state?sku=${SKU}&city=RPR`);
    expect(state.status).toBe(200);
    expect(AlertStateDto.parse(state.body)).toMatchObject({
      enabled: true,
      kind: 'price_drop',
      active: false,
      dropPercent: 5,
    });
    const made = await call(asha, 'POST', '/me/alerts', ask);
    expect(made.status).toBe(201);
    expect(made.headers.get('cache-control')).toBe('private, no-store');
    const alert = AlertDto.parse(made.body);
    expect((await call(asha, 'POST', '/me/alerts', ask)).body.id).toBe(alert.id);
    const consents = await ctx.db.select().from(s.consents);
    expect(consents.filter((c) => c.userId === asha.id && c.purpose === 'price_alerts')).toHaveLength(1);
    const list = AlertListDto.parse((await call(asha, 'GET', '/me/alerts')).body);
    expect(list.consent).toBe(true);
    expect(list.alerts.map((a) => a.id)).toEqual([alert.id]);
    expect((await call(asha, 'GET', `/me/alerts/state?sku=${SKU}&city=RPR`)).body.active).toBe(true);
  });

  it('refuses unknown fields, a bad city, an unknown pack and an alert with nothing to wait for', async () => {
    const ravi = await person('02');
    expect((await call(ravi, 'POST', '/me/alerts', { ...ask, userId: 'x' })).status).toBe(400);
    expect((await call(ravi, 'POST', '/me/alerts', { ...ask, city: 'rpr' })).status).toBe(400);
    expect((await call(ravi, 'POST', '/me/alerts', { ...ask, sku: 'NOPE' })).status).toBe(404);
    const stock = await call(ravi, 'POST', '/me/alerts', { ...ask, kind: 'back_in_stock' });
    expect(stock.status).toBe(409);
    expect(stock.body.error.code).toBe('ALREADY_AVAILABLE');
  });

  it("a foreign alert id is a 404 and the owner's list is untouched", async () => {
    const mina = await person('03');
    const other = await person('04');
    const made = AlertDto.parse((await call(mina, 'POST', '/me/alerts', ask)).body);
    expect((await call(other, 'DELETE', `/me/alerts/${made.id}`)).status).toBe(404);
    expect(AlertListDto.parse((await call(mina, 'GET', '/me/alerts')).body).alerts).toHaveLength(1);
    expect((await call(mina, 'DELETE', `/me/alerts/${made.id}`)).status).toBe(200);
    expect((await call(mina, 'DELETE', `/me/alerts/${made.id}`)).status).toBe(404);
  });

  it('stop all withdraws the consent and cancels the open alerts', async () => {
    const zara = await person('05');
    await call(zara, 'POST', '/me/alerts', ask);
    const stopped = await call(zara, 'POST', '/me/alerts/stop');
    expect(stopped.body).toEqual({ cancelled: 1 });
    const list = AlertListDto.parse((await call(zara, 'GET', '/me/alerts')).body);
    expect(list).toEqual({ alerts: [], consent: false, cartReminders: true, reviewRequests: true });
    expect((await call(zara, 'PUT', '/me/alerts/cart-reminders', { enabled: false })).body).toEqual({
      enabled: false,
    });
    expect(AlertListDto.parse((await call(zara, 'GET', '/me/alerts')).body).cartReminders).toBe(false);
    expect((await call(zara, 'PUT', '/me/alerts/cart-reminders', { enabled: 'no' })).status).toBe(400);
    // The review request has its own switch; the two do not touch each other.
    expect((await call(zara, 'PUT', '/me/alerts/review-requests', { enabled: false })).body).toEqual({
      enabled: false,
    });
    expect((await call(null, 'PUT', '/me/alerts/review-requests', { enabled: false })).status).toBe(401);
    expect(
      (await call(zara, 'PUT', '/me/alerts/review-requests', { enabled: false, userId: 'x' })).status,
    ).toBe(400);
    await call(zara, 'PUT', '/me/alerts/cart-reminders', { enabled: true });
    expect(AlertListDto.parse((await call(zara, 'GET', '/me/alerts')).body)).toMatchObject({
      cartReminders: true,
      reviewRequests: false,
    });
  });

  it('a shop owner and a staff member use the same switches: the stop link in their email works', async () => {
    const shop = (await ctx.db.select().from(s.shops))[0]!;
    const owner = await person('07');
    await grantRole(ctx.db, { userId: owner.id, role: 'seller_owner', shopId: shop.id, grantedBy: null });
    const staff = await person('08');
    await grantRole(ctx.db, { userId: staff.id, role: 'support_agent', grantedBy: null });
    for (const who of [owner, staff]) {
      expect((await call(who, 'GET', '/me/alerts')).status).toBe(200);
      expect((await call(who, 'PUT', '/me/alerts/review-requests', { enabled: false })).body).toEqual({
        enabled: false,
      });
      expect(AlertListDto.parse((await call(who, 'GET', '/me/alerts')).body).reviewRequests).toBe(false);
    }
  });

  it('limits how often alerts can be changed', async () => {
    const kiran = await person('06');
    let last = 200;
    for (let i = 0; i < ALERT_WRITE_RATE.limit + 1; i += 1)
      last = (await call(kiran, 'POST', '/me/alerts/stop')).status;
    expect(last).toBe(429);
  });
});
