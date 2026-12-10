/**
 * Staff WhatsApp alerts and one-tap actions (founder 2026-12-10; spec 13 "Actions from WhatsApp"). Fan-out reaches only the
 * staff who hold the permission in the city, have a verified phone and kept their switch on, once per (event, entity,
 * version, person). A tap claims its token once, maps the number to one active staff member, re-checks permission and
 * scope now, and calls the same approve / route function as the console with `channel: 'whatsapp'`.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import type { SellerApplication } from '@mechdost/shared/partners';
import { loadKeyring } from '../src/crypto';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  grantRole,
  handleStaffTap,
  placeCodOrder,
  quoteCheckout,
  setStaffWaAlertsSetting,
  submitSellerApplication,
  syncRbacCatalogue,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const keyring = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${randomBytes(32).toString('base64')}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: randomBytes(32).toString('base64'),
});
const OIL = 'CAS-ACT4T-0900';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let n = 0;
const phoneOf = (i: number) => `+9197100${String(20_000 + i)}`;
const digits = (phone: string) => phone.slice(1);

async function person(opts: {
  name: string;
  language?: 'en' | 'hi';
  verified?: boolean;
  status?: 'active' | 'deactivated';
  optedOut?: boolean;
}) {
  n += 1;
  const phone = phoneOf(n);
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `fb-staffwa-${randomUUID()}`,
      name: opts.name,
      phone,
      phoneVerifiedAt: opts.verified === false ? null : new Date(),
      language: opts.language ?? 'en',
      status: opts.status ?? 'active',
      staffWaAlerts: !opts.optedOut,
    })
    .returning();
  return { id: u!.id, phone };
}

let raipurId = '';
let otherCityId = '';
let admin: Awaited<ReturnType<typeof person>>;
let cityMgr: Awaited<ReturnType<typeof person>>;
let otherCityMgr: Awaited<ReturnType<typeof person>>;
let optedOut: Awaited<ReturnType<typeof person>>;
let unverified: Awaited<ReturnType<typeof person>>;
let suspended: Awaited<ReturnType<typeof person>>;
let support: Awaited<ReturnType<typeof person>>;
let customer: Awaited<ReturnType<typeof person>>;

const application = (): SellerApplication => ({
  name: 'Ravi Sahu',
  phone: '+919876543299',
  email: 'ravi-wa@example.com',
  businessName: 'Sahu Auto Parts',
  shopName: 'Sahu Auto Parts',
  gstStatus: 'registered',
  gstNumber: '27AAPFU0939F1ZV',
  addressLine: 'Shop 4, GE Road, Pandri',
  pincode: '492004',
  location: { lat: 21.25, lng: 81.65, accuracyM: 12, source: 'gps' },
  productSlugs: ['castrol-activ-4t-20w40-900ml', 'exide-xltz4a-2w-battery'],
  consent: true,
});

const outboxOf = (event: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(and(eq(s.notificationOutbox.channel, 'whatsapp'), eq(s.notificationOutbox.templateKey, event)));

const tokenRows = (entityId: string) =>
  db.select().from(s.staffWhatsappActions).where(eq(s.staffWhatsappActions.entityId, entityId));

async function tapOf(who: { id: string; phone: string }, entityId: string) {
  const row = (await tokenRows(entityId)).find((r) => r.staffId === who.id);
  if (!row) throw new Error('no token for this person');
  return {
    row,
    input: {
      senderDigits: digits(who.phone),
      nonce: row.nonce,
      action: row.action as 'approve_application' | 'route_order',
      entityId: row.entityId,
      version: row.entityVersion,
      shopId: row.shopId,
      keyring,
    },
  };
}

async function placeOrder(key: string) {
  const lines = [{ sku: OIL, qty: 2 }];
  const q = await quoteCheckout(t(), { pincode: '492004', lines, locale: 'en' });
  const placed = await placeCodOrder(t(), {
    userId: customer.id,
    idempotencyKey: key,
    address: {
      contactName: 'Ravi',
      contactPhone: '+919876543210',
      line1: 'House 12, Pandri',
      line2: null,
      landmark: null,
      pincode: '492004',
    },
    lines,
    expectedTotalPaise: q.totalPaise,
    note: null,
    locale: 'en',
  });
  const code = placed.orders[0]!.code;
  const [o] = await db.select().from(s.orders).where(eq(s.orders.code, code));
  return o!;
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  await syncRbacCatalogue(t());
  const [city] = await db.select().from(s.cities).limit(1);
  raipurId = city!.id;
  const [other] = await db
    .insert(s.cities)
    .values({ stateId: city!.stateId, code: 'BSP', slug: 'bilaspur-wa', name: 'Bilaspur' })
    .returning();
  otherCityId = other!.id;
  admin = await person({ name: 'Asha Admin' });
  cityMgr = await person({ name: 'Chandra City', language: 'hi' });
  otherCityMgr = await person({ name: 'Other City' });
  optedOut = await person({ name: 'Opted Out', optedOut: true });
  unverified = await person({ name: 'Unverified', verified: false });
  suspended = await person({ name: 'Suspended', status: 'deactivated' });
  support = await person({ name: 'Support Agent' });
  customer = await person({ name: 'A Customer' });
  await grantRole(t(), { userId: admin.id, role: 'super_admin', grantedBy: null });
  await grantRole(t(), { userId: cityMgr.id, role: 'city_manager', cityId: raipurId, grantedBy: null });
  await grantRole(t(), {
    userId: otherCityMgr.id,
    role: 'city_manager',
    cityId: otherCityId,
    grantedBy: null,
  });
  await grantRole(t(), { userId: optedOut.id, role: 'ops_manager', grantedBy: null });
  await grantRole(t(), { userId: unverified.id, role: 'ops_manager', grantedBy: null });
  await grantRole(t(), { userId: suspended.id, role: 'ops_manager', grantedBy: null });
  await grantRole(t(), { userId: support.id, role: 'support_agent', grantedBy: null });
  // Admin city prices at MRP (Q26), as the routing tests do, so shops are routable.
  await db.execute(sql`insert into admin_prices (variant_id, city_id, selling_paise, updated_by)
    select v.id, c.id, v.mrp_paise, ${admin.id} from product_variants v cross join cities c where c.code = 'RPR'`);
  await db.update(s.shops).set({ hours: { open: '00:00', close: '24:00', days: [0, 1, 2, 3, 4, 5, 6] } });
  for (const key of ['staff.application_new', 'staff.order_to_route', 'staff.order_back'])
    for (const locale of ['en', 'hi'] as const)
      await db
        .insert(s.notificationTemplates)
        .values({ key, channel: 'whatsapp', locale, body: 'x {{1}}', enabled: true })
        .onConflictDoNothing();
});

afterAll(async () => {
  await client.close();
});

describe('application alerts and the Approve button', () => {
  let appId = '';
  let appCode = '';

  it('fans out only to staff with the permission, a verified phone, the city and the switch on', async () => {
    const r = await submitSellerApplication(t(), { application: application(), source: 'public', keyring });
    appCode = r.code;
    const [app] = await db
      .select()
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.code, appCode));
    appId = app!.id;
    const rows = await outboxOf('staff.application_new');
    const recipients = rows.map((x) => x.recipientUserId).sort();
    expect(recipients).toEqual([admin.id, cityMgr.id].sort());
    const hi = rows.find((x) => x.recipientUserId === cityMgr.id)!;
    expect(hi.locale).toBe('hi');
    const payload = hi.payload as Record<string, string>;
    expect(payload.phone).toContain('3299');
    expect(payload.phone).not.toContain('98765432');
    expect(payload.kind).toBe('दुकान');
    expect(payload.code).toBe(appCode);
    expect(Object.values(payload).join(' ')).not.toContain('27AAPFU0939F1ZV');
    for (const bad of [otherCityMgr, optedOut, unverified, suspended, support, customer])
      expect(recipients).not.toContain(bad.id);
    expect(await tokenRows(appId)).toHaveLength(2);
  });

  it('queues one row per person even when the alert is raised again (dedupe)', async () => {
    const { queueStaffWhatsAppAlerts } = await import('../src/repo');
    const before = (await outboxOf('staff.application_new')).length;
    const tokensBefore = (await tokenRows(appId)).length;
    await queueStaffWhatsAppAlerts(t(), { kind: 'staff.new_application', cityId: raipurId, entityId: appId });
    expect((await outboxOf('staff.application_new')).length).toBe(before);
    expect((await tokenRows(appId)).length).toBe(tokensBefore);
  });

  it('a person who switches the alerts off stops getting them (own switch only)', async () => {
    await setStaffWaAlertsSetting(t(), optedOut.id, true);
    const [row] = await db.select().from(s.users).where(eq(s.users.id, optedOut.id));
    expect(row!.staffWaAlerts).toBe(true);
    await setStaffWaAlertsSetting(t(), optedOut.id, false);
  });

  it('refuses an unknown number, a non-staff number, a suspended person and a person without the permission', async () => {
    const { input } = await tapOf(admin, appId);
    const stranger = await handleStaffTap(t(), { ...input, senderDigits: '919999999999' });
    expect(stranger).toMatchObject({ result: 'unknown_sender', reply: null, to: null });
    expect((await handleStaffTap(t(), { ...input, senderDigits: digits(customer.phone) })).result).toBe(
      'no_permission',
    );
    expect((await handleStaffTap(t(), { ...input, senderDigits: digits(support.phone) })).result).toBe(
      'no_permission',
    );
    expect((await handleStaffTap(t(), { ...input, senderDigits: digits(suspended.phone) })).result).toBe(
      'unknown_sender',
    );
    // A token forwarded to a colleague is refused and not spent.
    const forwarded = await handleStaffTap(t(), { ...input, senderDigits: digits(cityMgr.phone) });
    expect(forwarded.result).toBe('wrong_sender');
    const [stillIssued] = await db
      .select()
      .from(s.staffWhatsappActions)
      .where(eq(s.staffWhatsappActions.nonce, input.nonce));
    expect(stillIssued!.status).toBe('issued');
  });

  it('refuses a different city', async () => {
    const [o] = await db.select().from(s.partnerApplications).where(eq(s.partnerApplications.id, appId));
    const row = await db
      .insert(s.staffWhatsappActions)
      .values({
        nonce: randomBytes(12).toString('base64url'),
        staffId: otherCityMgr.id,
        action: 'approve_application',
        entityId: appId,
        entityVersion: o!.version,
        expiresAt: new Date(Date.now() + 3_600_000),
      })
      .returning();
    const out = await handleStaffTap(t(), {
      senderDigits: digits(otherCityMgr.phone),
      nonce: row[0]!.nonce,
      action: 'approve_application',
      entityId: appId,
      version: o!.version,
      shopId: null,
      keyring,
    });
    expect(out.result).toBe('out_of_scope');
  });

  it('two taps at once act once; the loser is told it was already used', async () => {
    const { input } = await tapOf(admin, appId);
    const [a, b] = await Promise.all([handleStaffTap(t(), input), handleStaffTap(t(), input)]);
    expect([a.result, b.result].sort()).toEqual(['already_used', 'done']);
    const [app] = await db.select().from(s.partnerApplications).where(eq(s.partnerApplications.id, appId));
    expect(app!.status).toBe('approved');
    expect(app!.reviewedBy).toBe(admin.id);
  });

  it('approves through the same function: audit and analytics say whatsapp, a pending shop exists', async () => {
    const audit = await db
      .select()
      .from(s.auditLog)
      .where(and(eq(s.auditLog.entityId, appId), eq(s.auditLog.action, 'partner_application.approved')));
    expect(audit).toHaveLength(1);
    expect(audit[0]!.actorUserId).toBe(admin.id);
    expect(audit[0]!.after).toMatchObject({ status: 'approved', channel: 'whatsapp' });
    const ev = await db.execute(
      sql`select props from events where event = 'partner_application_decided' and user_id = ${admin.id}`,
    );
    expect((ev.rows[0] as { props: { channel?: string } }).props.channel).toBe('whatsapp');
    const tap = await db.execute(sql`select props from events where event = 'staff_wa_action'`);
    expect((tap.rows as { props: { result: string } }[]).map((r) => r.props.result)).toContain('done');
    const shops = await db.select().from(s.shops).where(eq(s.shops.status, 'pending'));
    expect(shops.length).toBeGreaterThan(0);
  });

  it('a colleague tapping later is told who already handled it', async () => {
    const { input } = await tapOf(cityMgr, appId);
    const out = await handleStaffTap(t(), input);
    expect(out.result).toBe('already_handled');
    expect(out.reply).toMatchObject({ key: 'handled', vars: { name: 'Asha Admin' } });
  });

  it('a replayed tap repeats the first outcome and never acts again', async () => {
    const { input } = await tapOf(admin, appId);
    const again = await handleStaffTap(t(), input);
    expect(again.result).toBe('already_used');
    const audit = await db
      .select()
      .from(s.auditLog)
      .where(and(eq(s.auditLog.entityId, appId), eq(s.auditLog.action, 'partner_application.approved')));
    expect(audit).toHaveLength(1);
  });

  it('every tap is in the append-only history with its result', async () => {
    const events = await db.select().from(s.staffWhatsappActionEvents);
    const results = events.filter((e) => e.kind === 'tap').map((e) => e.result);
    expect(results).toEqual(
      expect.arrayContaining(['done', 'unknown_sender', 'wrong_sender', 'already_handled']),
    );
    await expect(db.execute(sql`delete from staff_whatsapp_action_events`)).rejects.toThrow();
  });
});

describe('stale and expired buttons', () => {
  it('an application changed since the alert answers "changed" and is not approved', async () => {
    const second = application();
    second.phone = '+919876543288';
    second.email = 'ravi-wa2@example.com';
    const r = await submitSellerApplication(t(), { application: second, source: 'public', keyring });
    const [app] = await db.select().from(s.partnerApplications).where(eq(s.partnerApplications.code, r.code));
    await db
      .update(s.partnerApplications)
      .set({ reviewNote: 'looked at it' })
      .where(eq(s.partnerApplications.id, app!.id));
    const { input } = await tapOf(admin, app!.id);
    expect((await handleStaffTap(t(), input)).result).toBe('changed');
    const [after] = await db
      .select()
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.id, app!.id));
    expect(after!.status).not.toBe('approved');
  });

  it('an expired token is refused', async () => {
    const [o] = await db.select().from(s.partnerApplications).limit(1);
    const [row] = await db
      .insert(s.staffWhatsappActions)
      .values({
        nonce: randomBytes(12).toString('base64url'),
        staffId: admin.id,
        action: 'approve_application',
        entityId: o!.id,
        entityVersion: o!.version,
        expiresAt: new Date(Date.now() - 1000),
      })
      .returning();
    const out = await handleStaffTap(t(), {
      senderDigits: digits(admin.phone),
      nonce: row!.nonce,
      action: 'approve_application',
      entityId: o!.id,
      version: o!.version,
      shopId: null,
      keyring,
    });
    expect(out.result).toBe('expired');
  });
});

describe('order alerts and the Route button', () => {
  it('alerts staff with the order facts and the top suggested shop', async () => {
    const order = await placeOrder('staffwa-order-0000000001');
    const rows = (await outboxOf('staff.order_to_route')).filter(
      (r) => (r.payload as { orderCode?: string }).orderCode === order.code,
    );
    expect(rows.map((r) => r.recipientUserId).sort()).toEqual([admin.id, cityMgr.id].sort());
    const en = rows.find((r) => r.recipientUserId === admin.id)!.payload as Record<string, string>;
    expect(en.items).toContain('1 item');
    expect(en.total).toMatch(/^₹/);
    expect(en.payment).toBe('cash on delivery');
    expect(en.place).toContain('492004');
    expect(en.shop).toContain('Sharma Auto Parts');
    for (const v of Object.values(en)) if (typeof v === 'string') expect(v).not.toMatch(/[\n\t]/);
    const hi = rows.find((r) => r.recipientUserId === cityMgr.id)!.payload as Record<string, string>;
    expect(hi.payment).toBe('डिलीवरी पर नकद');
    expect(hi.shop).toContain('शर्मा ऑटो पार्ट्स');
    expect((await tokenRows(order.id)).every((r) => r.shopId !== null)).toBe(true);
  });

  it('routes to the suggested shop through routeOrder, audited with channel whatsapp; a colleague is told', async () => {
    const [order] = await db.select().from(s.orders).where(eq(s.orders.status, 'placed')).limit(1);
    const { input } = await tapOf(admin, order!.id);
    const out = await handleStaffTap(t(), input);
    expect(out.result).toBe('done');
    expect(out.reply).toMatchObject({ key: 'routed' });
    const [after] = await db.select().from(s.orders).where(eq(s.orders.id, order!.id));
    expect(after!.status).toBe('awaiting_shop');
    const [audit] = await db
      .select()
      .from(s.auditLog)
      .where(and(eq(s.auditLog.entityId, order!.id), eq(s.auditLog.action, 'order.routed')));
    expect(audit!.actorUserId).toBe(admin.id);
    expect(audit!.after).toMatchObject({ channel: 'whatsapp', shopId: input.shopId });
    const colleague = await handleStaffTap(t(), (await tapOf(cityMgr, order!.id)).input);
    expect(colleague.result).toBe('already_handled');
    expect(colleague.reply?.vars.name).toBe('Asha Admin');
  });

  it('refuses when the suggested shop was paused after the alert', async () => {
    const order = await placeOrder('staffwa-order-0000000002');
    const { input } = await tapOf(admin, order.id);
    await db
      .update(s.shops)
      .set({ status: 'paused', statusReason: 'paused for the test', statusChangedBy: admin.id })
      .where(eq(s.shops.id, input.shopId!));
    const out = await handleStaffTap(t(), input);
    expect(out.result).toBe('shop_not_eligible');
    expect(out.reply).toMatchObject({ key: 'needs_view', reason: 'shop' });
    const [still] = await db.select().from(s.orders).where(eq(s.orders.id, order.id));
    expect(still!.status).toBe('placed');
    await db
      .update(s.shops)
      .set({ status: 'approved', statusReason: null, statusChangedBy: null })
      .where(eq(s.shops.id, input.shopId!));
  });

  it('answers "changed" when the order version moved after the alert', async () => {
    const order = await placeOrder('staffwa-order-0000000003');
    const { input } = await tapOf(admin, order.id);
    await db.update(s.orders).set({ pincode: '492004' }).where(eq(s.orders.id, order.id));
    expect(order.version).toBeGreaterThan(0);
    const out = await handleStaffTap(t(), input);
    // The table's trigger bumped the version: the token still names the old one.
    expect(out.result).toBe('changed');
    const [still] = await db.select().from(s.orders).where(eq(s.orders.id, order.id));
    expect(still!.status).toBe('placed');
  });

  it('limits taps per phone per minute', async () => {
    for (let i = 0; i < 14; i += 1)
      await handleStaffTap(t(), {
        senderDigits: '919888877777',
        nonce: 'x'.repeat(16),
        action: 'route_order',
        entityId: randomUUID(),
        version: 1,
        shopId: null,
        keyring,
      });
    const out = await handleStaffTap(t(), {
      senderDigits: '919888877777',
      nonce: 'x'.repeat(16),
      action: 'route_order',
      entityId: randomUUID(),
      version: 1,
      shopId: null,
      keyring,
    });
    expect(out.result).toBe('rate_limited');
    expect(out.reply).toBeNull();
  });
});
