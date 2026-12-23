/**
 * One review request per delivered order or paid workshop booking (growth item 10, founder 2026-12-21; spec 10 "Review request"): the
 * bell the day after, at most one email when it was ignored, then never again. Every exclusion, the quiet hours, the shared weekly
 * budget, once under retries and two workers, and no request for anything delivered before the feature. Instants are explicit.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { askDueAt } from '@mechdost/shared/review-request';
import {
  createSupportTicket,
  dismissNotice,
  recordReviewRequestOpened,
  runReviewRequestSweep,
  saveOperationalSetting,
  setReviewRequests,
  submitReview,
  transitionOrder,
  type Tx,
} from '../src/repo';
import { transitionRequest } from '../src/repo/service-requests';
import { rowsOf } from '../src/repo/sql-rows';
import * as s from '../src/schema';
import { encryptField } from '../src/crypto';
import { createTestDb, TEST_KEYRING, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
let shopId = '';
let workshop: { id: string; slug: string };
/** variant id and slug of three products. */
const P: { variant: string; slug: string; name: string }[] = [];
const t = () => db as unknown as Tx;
let n = 0;

/** Delivered on 20 December, 18:00 IST. */
const DELIVERED = new Date('2026-12-20T12:30:00Z');
const DAY1 = new Date('2026-12-21T05:00:00Z'); // 10:30 IST, the day after
const DAY5 = new Date('2026-12-25T05:00:00Z');
const hour = 3_600_000;

async function buyer(opts: { email?: boolean; language?: string; phone?: string } = {}): Promise<string> {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `rr-${String(n)}`,
      name: 'Asha Verma',
      phone: opts.phone ?? `+91972221${String(n).padStart(4, '0')}`,
      phoneVerifiedAt: new Date(),
      language: opts.language ?? 'en',
      ...((opts.email ?? true) ? { email: `rr-${String(n)}@example.com`, emailVerifiedAt: new Date() } : {}),
    })
    .returning();
  return u!.id;
}

interface Placed {
  groupId: string;
  code: string;
  parts: string[];
}

/** A checkout whose parts are on the way; each part holds one product. */
async function shipped(userId: string, products: number[] = [0]): Promise<Placed> {
  n += 1;
  const code = `MD-RPR-2026-RQ${String(n).padStart(4, '0')}`;
  const total = 50_000 * products.length;
  const [g] = await db
    .insert(s.orderGroups)
    .values({
      code,
      userId,
      cityId: f.raipur,
      paymentMethod: 'cod',
      paymentStatus: 'cod_pending',
      subtotalPaise: total,
      totalPaise: total,
      idempotencyKey: `review-request-${String(n).padStart(8, '0')}`,
    })
    .returning();
  const parts: string[] = [];
  for (const [i, product] of products.entries()) {
    const [o] = await db
      .insert(s.orders)
      .values({
        groupId: g!.id,
        subNo: i + 1,
        code: `${code}-${String(i + 1)}`,
        userId,
        cityId: f.raipur,
        status: 'shipped',
        shopId,
        shippingAddress: { line1: 'Sarona', pincode: '492001' },
        pincode: '492001',
        subtotalPaise: 50_000,
        totalPaise: 50_000,
      })
      .returning();
    await db.insert(s.orderItems).values({
      orderId: o!.id,
      variantId: P[product]!.variant,
      title: `Bosch ${P[product]!.name}`,
      titleHi: `Bosch हिंदी ${P[product]!.name}`,
      sku: `SKU-${String(product)}`,
      hsn: '2710',
      gstRateBp: 1800,
      unitPaise: 50_000,
      qty: 1,
      taxablePaise: 50_000,
      totalPaise: 50_000,
    });
    parts.push(o!.id);
  }
  return { groupId: g!.id, code, parts };
}

async function deliverPart(orderId: string) {
  const [o] = await db.select().from(s.orders).where(eq(s.orders.id, orderId));
  await db.transaction((tx) =>
    transitionOrder(tx, {
      orderId,
      from: 'shipped',
      to: 'delivered',
      expectedVersion: o!.version,
      actor: { type: 'system', userId: null },
      patch: { deliveredAt: DELIVERED },
    }),
  );
}

const requests = (userId: string) =>
  db.select().from(s.reviewRequests).where(eq(s.reviewRequests.userId, userId));

/** The request as if the delivery happened at `at` (the row takes the real clock when it is written). */
async function dateIt(userId: string, at = DELIVERED, days = 1) {
  await db
    .update(s.reviewRequests)
    .set({ completedAt: at, dueAt: askDueAt(at, days) })
    .where(eq(s.reviewRequests.userId, userId));
}

/** A delivered order with its request, delivered at DELIVERED. */
async function delivered(userId: string, products: number[] = [0]): Promise<Placed> {
  const placed = await shipped(userId, products);
  for (const part of placed.parts) await deliverPart(part);
  await dateIt(userId);
  return placed;
}

const sweep = (now = DAY1) =>
  runReviewRequestSweep(t(), {
    now,
    onError: (_id, err) => {
      throw err;
    },
  });
const bells = (userId: string) =>
  db
    .select()
    .from(s.notifications)
    .where(and(eq(s.notifications.userId, userId), sql`${s.notifications.kind} like 'review.%'`));
const mails = (userId: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(
      and(
        eq(s.notificationOutbox.recipientUserId, userId),
        sql`${s.notificationOutbox.templateKey} like 'review_request%'`,
      ),
    );
const sends = (userId: string) =>
  db
    .select()
    .from(s.engagementSends)
    .where(and(eq(s.engagementSends.userId, userId), eq(s.engagementSends.kind, 'review_request')));
/**
 * A step went out at `at`: the send log takes the machine's clock, the tests give their own. The person's waiting requests are looked
 * at again from then on, so the rule itself decides, not the time stored for them.
 */
async function sentAt(userId: string, step: 1 | 2, at: Date) {
  await db
    .update(s.engagementSends)
    .set({ sentAt: at })
    .where(and(eq(s.engagementSends.userId, userId), eq(s.engagementSends.step, step)));
  await db
    .update(s.reviewRequests)
    .set({ dueAt: at })
    .where(and(eq(s.reviewRequests.userId, userId), eq(s.reviewRequests.status, 'waiting')));
}
const one = async (userId: string) => {
  const rows = await requests(userId);
  expect(rows).toHaveLength(1);
  return rows[0]!;
};
const events = async (name: string, requestId: string) =>
  rowsOf<{ props: Record<string, unknown> }>(
    await db.execute(
      sql`select props from events where event = ${name} and props->>'requestId' = ${requestId} order by props->>'step'`,
    ),
  ).map((r) => r.props);
const set = (
  key:
    | 'notifications.review_request_bell_enabled'
    | 'notifications.review_request_email_enabled'
    | 'notifications.engagement_per_week',
  value: boolean | number,
) =>
  saveOperationalSetting(t(), {
    key,
    cityId: null,
    value,
    expectedVersion: null,
    staffUserId: f.staff,
  });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  const [state] = await db.select().from(s.states).limit(1);
  const [shop] = await db
    .insert(s.shops)
    .values({
      name: 'Near Auto',
      phone: '+919800000000',
      addressLine: 'Raipur',
      pincode: '492001',
      cityId: f.raipur,
      stateId: state!.id,
      location: { lng: 81.641, lat: 21.227 },
      status: 'approved',
    })
    .returning();
  shopId = shop!.id;
  const [cat] = await db.insert(s.categories).values({ slug: 'brakes', name: 'Brakes', sort: 1 }).returning();
  const [brand] = await db.insert(s.brands).values({ slug: 'bosch', name: 'Bosch' }).returning();
  for (const [i, name] of ['brake pad', 'oil filter', 'wiper'].entries()) {
    const slug = `bosch-${name.replace(' ', '-')}`;
    const [p] = await db
      .insert(s.products)
      .values({
        slug,
        name,
        nameHi: `हिंदी ${name}`,
        brandId: brand!.id,
        categoryId: cat!.id,
        hsn: '2710',
        gstRateBp: 1800,
        status: 'live',
      })
      .returning();
    const [v] = await db
      .insert(s.productVariants)
      .values({ productId: p!.id, sku: `SKU-${String(i)}`, mrpPaise: 60_000, status: 'active' })
      .returning();
    P.push({ variant: v!.id, slug, name });
  }
  workshop = await addWorkshop(db, f);
});
beforeEach(async () => {
  await db.delete(s.engagementSends);
  await db.delete(s.reviewRequests);
  await db.delete(s.settings).where(sql`${s.settings.key} like 'notifications.%'`);
});
afterAll(async () => {
  await client.close();
});

describe('one request per delivered order', () => {
  it('is written by the delivery itself, once every part has arrived, and only once', async () => {
    const u = await buyer();
    const o = await shipped(u, [0, 1]);
    await deliverPart(o.parts[0]!);
    expect(await requests(u)).toHaveLength(0);
    await deliverPart(o.parts[1]!);
    const r = await one(u);
    expect(r).toMatchObject({ kind: 'order', orderGroupId: o.groupId, status: 'waiting', bellSentAt: null });
    expect(r.dueAt.getTime()).toBe(askDueAt(r.completedAt, 1).getTime());
  });

  it('no backfill: an order delivered before this existed has no row and is never asked', async () => {
    const u = await buyer();
    const o = await shipped(u);
    await db
      .update(s.orders)
      .set({ status: 'delivered', deliveredAt: DELIVERED })
      .where(eq(s.orders.id, o.parts[0]!));
    await sweep();
    await sweep(DAY5);
    expect(await requests(u)).toHaveLength(0);
    expect(await bells(u)).toHaveLength(0);
    expect(await mails(u)).toHaveLength(0);
  });

  it('a problem here never undoes the delivery (one audit row says it was not written)', async () => {
    const u = await buyer();
    const o = await shipped(u);
    await db.execute(sql`alter table review_requests rename to review_requests_gone`);
    try {
      await deliverPart(o.parts[0]!);
    } finally {
      await db.execute(sql`alter table review_requests_gone rename to review_requests`);
    }
    const [row] = await db.select().from(s.orders).where(eq(s.orders.id, o.parts[0]!));
    expect(row!.status).toBe('delivered');
    const audit = await db
      .select()
      .from(s.auditLog)
      .where(and(eq(s.auditLog.action, 'review_request.not_written'), eq(s.auditLog.entityId, o.groupId)));
    expect(audit).toHaveLength(1);
  });
});

describe('the two messages', () => {
  it('nothing on the day itself; the bell the day after names every item once and opens the form', async () => {
    const u = await buyer();
    const o = await delivered(u, [0, 1, 0]);
    await sweep(new Date('2026-12-20T14:00:00Z'));
    expect(await bells(u)).toHaveLength(0);
    expect(await sweep()).toMatchObject({ bells: 1, emails: 0, failed: 0 });
    const [bell] = await bells(u);
    expect(bell).toMatchObject({ kind: 'review.order', category: 'reminders', entityId: o.groupId });
    expect(bell!.body).toMatch(/^Bosch (brake pad|oil filter) and 1 more: /);
    expect(bell!.body).toContain('Good or bad');
    expect(bell!.body).not.toMatch(/₹|coin|reward/i);
    expect(bell!.link).toMatch(new RegExp(`^/orders/${o.code}\\?review=bell&`));
    const r = await one(u);
    expect(r.status).toBe('asked');
    expect(await events('review_request_sent', r.id)).toEqual([
      { requestId: r.id, kind: 'order', step: 1, channels: ['in_app'], items: 2 },
    ]);
  });

  it('an ignored bell is followed by exactly one email about five days after the delivery, then never again', async () => {
    const u = await buyer({ language: 'hi' });
    const o = await delivered(u, [0, 1]);
    await sweep();
    await sweep(new Date('2026-12-24T05:00:00Z'));
    expect(await mails(u)).toHaveLength(0);
    expect(await sweep(DAY5)).toMatchObject({ bells: 0, emails: 1 });
    const [mail] = await mails(u);
    expect(mail).toMatchObject({ templateKey: 'review_request_order', locale: 'hi', channel: 'email' });
    expect(mail!.payload).toMatchObject({ orderCode: o.code });
    expect((mail!.payload as { items: string }).items.split('\n').sort()).toEqual([
      '• Bosch हिंदी brake pad',
      '• Bosch हिंदी oil filter',
    ]);
    expect((await one(u)).status).toBe('reminded');
    for (const days of [6, 10, 30, 90]) await sweep(new Date(DAY5.getTime() + days * 24 * hour));
    expect(await bells(u)).toHaveLength(1);
    expect(await mails(u)).toHaveLength(1);
    expect(await sends(u)).toHaveLength(2);
  });

  it('nothing goes to a person whose account is closed', async () => {
    const u = await buyer();
    await delivered(u);
    await db.update(s.users).set({ status: 'deactivated' }).where(eq(s.users.id, u));
    await sweep();
    expect(await bells(u)).toHaveLength(0);
    expect(await one(u)).toMatchObject({ status: 'closed', closeReason: 'account_inactive' });
  });

  it.each([
    ['opened the form', 'opened'],
    ['removed the notice', 'dismissed'],
    ['reviewed one of the two items', 'reviewed'],
  ] as const)('no email when the person %s', async (_what, reason) => {
    const u = await buyer();
    const o = await delivered(u, [0, 1]);
    await sweep();
    if (reason === 'opened')
      expect(
        await recordReviewRequestOpened(t(), { userId: u, purchase: { orderCode: o.code }, from: 'bell' }),
      ).toBe(true);
    if (reason === 'dismissed') {
      const [bell] = await bells(u);
      await dismissNotice(t(), u, bell!.id);
    }
    if (reason === 'reviewed')
      await submitReview(t(), {
        userId: u,
        purchase: { orderCode: o.code },
        targetType: 'product',
        targetSlug: P[0]!.slug,
        rating: 2,
        body: null,
      });
    await sweep(DAY5);
    expect(await mails(u)).toHaveLength(0);
    expect(await one(u)).toMatchObject({ status: 'closed', closeReason: reason });
  });

  it('no verified email address: the bell only', async () => {
    const u = await buyer({ email: false });
    await delivered(u);
    await sweep();
    await sweep(DAY5);
    expect(await bells(u)).toHaveLength(1);
    expect(await mails(u)).toHaveLength(0);
    expect(await one(u)).toMatchObject({ status: 'closed', closeReason: 'no_channel' });
  });
});

describe('who is not asked', () => {
  async function ticket(
    userId: string | null,
    orderId: string | null,
    over: Partial<typeof s.supportTickets.$inferInsert>,
  ) {
    n += 1;
    const [row] = await db
      .insert(s.supportTickets)
      .values({
        code: `REQ-2026-RR${String(n).padStart(4, '0')}`,
        userId,
        kind: 'order_issue',
        orderId,
        status: 'open',
        slaAckDue: DAY1,
        slaResolveDue: DAY5,
        ...over,
      })
      .returning();
    return row!.id;
  }
  /** What the customer wrote in it, and when (default: now, after the order was placed). */
  const wrote = (ticketId: string, at = new Date()) =>
    db
      .insert(s.ticketMessages)
      .values({ ticketId, authorRole: 'customer', body: 'Please help', createdAt: at });

  it('an order with an open support request waits, and is asked once it is settled', async () => {
    const u = await buyer();
    const o = await delivered(u);
    const id = await ticket(u, o.parts[0]!, { issueCode: 'billing' });
    expect(await sweep()).toMatchObject({ waiting: 1, bells: 0 });
    expect(await bells(u)).toHaveLength(0);
    await db
      .update(s.supportTickets)
      .set({ status: 'resolved', resolvedAt: DAY1 })
      .where(eq(s.supportTickets.id, id));
    await sweep(new Date(DAY1.getTime() + 25 * hour));
    expect(await bells(u)).toHaveLength(1);
  });

  it('a report from Account → Support has no issue code: it still ends the request, also when answered with a replacement', async () => {
    const u = await buyer();
    const o = await delivered(u);
    // The real path of the account page (independent review 2026-12-23: this customer was still asked).
    const made = await createSupportTicket(t(), {
      userId: u,
      kind: 'order_issue',
      orderCode: o.code,
      body: 'The brake pad came broken in two.',
      defaultCityCode: 'RPR',
    });
    await db
      .update(s.supportTickets)
      .set({ status: 'resolved', resolvedAt: DAY1 })
      .where(eq(s.supportTickets.code, made.code));
    await sweep();
    expect(await bells(u)).toHaveLength(0);
    expect(await one(u)).toMatchObject({ status: 'closed', closeReason: 'faulty_item' });
  });

  it('an order thread about a late parcel or a bill is not a fault once it is settled', async () => {
    const u = await buyer();
    const o = await delivered(u);
    await ticket(u, o.parts[0]!, {
      issueCode: 'late',
      status: 'closed',
      closedAt: DAY1,
      closeReason: 'staff',
    });
    await sweep();
    expect(await bells(u)).toHaveLength(1);
  });

  it.each([
    ['WhatsApp', { kind: 'other', channel: 'whatsapp' }],
    ['the website, no order chosen', { kind: 'order_issue' }],
    ['the account page, about something else', { kind: 'account' }],
  ])('waits while any request without an order is open (%s), then asks', async (_from, over) => {
    const u = await buyer();
    await delivered(u);
    const id = await ticket(u, null, over);
    await wrote(id);
    expect(await sweep()).toMatchObject({ waiting: 1, bells: 0 });
    await db
      .update(s.supportTickets)
      .set({ status: 'resolved', resolvedAt: DAY1 })
      .where(eq(s.supportTickets.id, id));
    await sweep(new Date(DAY1.getTime() + 25 * hour));
    expect(await bells(u)).toHaveLength(1);
  });

  it('an old request nobody closed does not silence later orders, until something new is written in it', async () => {
    const u = await buyer();
    const old = await ticket(u, null, { kind: 'other', channel: 'whatsapp' });
    await wrote(old, new Date('2026-10-02T06:00:00Z'));
    // Staff touched it since (assigned, priority): that is not a message about the order.
    await db.update(s.supportTickets).set({ priority: 'low' }).where(eq(s.supportTickets.id, old));
    await delivered(u);
    expect(await sweep()).toMatchObject({ bells: 1, waiting: 0 });

    const again = await buyer();
    const reused = await ticket(again, null, { kind: 'other', channel: 'whatsapp' });
    await wrote(reused, new Date('2026-10-02T06:00:00Z'));
    await delivered(again);
    await wrote(reused);
    expect(await sweep()).toMatchObject({ bells: 0, waiting: 1 });
    expect(await bells(again)).toHaveLength(0);
  });

  it('waits for a guest request from the same phone; another person’s open request holds nobody else', async () => {
    const phone = '+919722200001';
    const guest = await buyer({ phone });
    await delivered(guest);
    await wrote(await ticket(null, null, { kind: 'other', guestPhone: phone, accessKeyHash: 'x' }));
    const other = await buyer();
    await delivered(other);
    expect(await sweep()).toMatchObject({ waiting: 1, bells: 1 });
    expect(await bells(guest)).toHaveLength(0);
    expect(await bells(other)).toHaveLength(1);
  });

  it.each(['wrong_part', 'damaged', 'missing_item'])(
    'a %s report ends it for good, also after the support request is closed',
    async (issueCode) => {
      const u = await buyer();
      const o = await delivered(u);
      await ticket(u, o.parts[0]!, {
        issueCode,
        status: 'closed',
        closedAt: DAY1,
        closeReason: 'staff',
      });
      await sweep();
      expect(await bells(u)).toHaveLength(0);
      expect(await one(u)).toMatchObject({ status: 'closed', closeReason: 'faulty_item' });
    },
  );

  it('a refund between the bell and the email stops the email', async () => {
    const u = await buyer();
    const o = await delivered(u);
    await sweep();
    n += 1;
    await db.insert(s.refunds).values({
      groupId: o.groupId,
      orderId: o.parts[0]!,
      amountPaise: 50_000,
      mode: 'bank_upi',
      destinationEnc: encryptField('x@upi', TEST_KEYRING, 'refunds.destination_enc'),
      idemKey: `rr-refund-${String(n)}`,
      status: 'requested',
      source: 'support_claim',
      reasonCode: 'goodwill',
    });
    await sweep(DAY5);
    expect(await mails(u)).toHaveLength(0);
    expect(await one(u)).toMatchObject({ status: 'closed', closeReason: 'refund' });
    // The bell that already went stops asking too.
    expect((await bells(u))[0]!.resolvedAt).not.toBeNull();
  });

  it('a checkout with a part that was cancelled never gets a request', async () => {
    const u = await buyer();
    const o = await shipped(u, [0, 1]);
    await db
      .update(s.orders)
      .set({ status: 'cancelled', statusReasonCode: 'other' })
      .where(eq(s.orders.id, o.parts[1]!));
    await deliverPart(o.parts[0]!);
    expect(await requests(u)).toHaveLength(0);
  });

  it('a test account (the QA phone range, or the tester list) is never asked', async () => {
    const qa = await buyer({ phone: '+919000001234' });
    await delivered(qa);
    const tester = await buyer();
    await db.insert(s.ustaadPreviewTesters).values({
      userId: tester,
      reasonCode: 'qa_run',
      addedBy: f.staff,
    });
    await delivered(tester);
    await sweep();
    for (const u of [qa, tester]) {
      expect(await bells(u)).toHaveLength(0);
      expect(await one(u)).toMatchObject({ status: 'closed', closeReason: 'test_account' });
    }
  });

  it('everything reviewed before the bell closes it at once', async () => {
    const u = await buyer();
    const o = await delivered(u, [0, 1]);
    const write = (i: number) =>
      submitReview(t(), {
        userId: u,
        purchase: { orderCode: o.code },
        targetType: 'product',
        targetSlug: P[i]!.slug,
        rating: 5,
        body: null,
      });
    await write(0);
    expect((await one(u)).status).toBe('waiting');
    await write(1);
    expect(await one(u)).toMatchObject({ status: 'closed', closeReason: 'reviewed' });
    await sweep();
    expect(await bells(u)).toHaveLength(0);
  });

  it("the person's own switch, and the admin's", async () => {
    const off = await buyer();
    await setReviewRequests(t(), off, false);
    await delivered(off);
    await sweep();
    expect(await bells(off)).toHaveLength(0);
    expect(await one(off)).toMatchObject({ closeReason: 'opted_out' });

    // Both steps off: a delivery leaves no row, so switching them on again asks about new deliveries only.
    await set('notifications.review_request_bell_enabled', false);
    await set('notifications.review_request_email_enabled', false);
    const later = await buyer();
    await delivered(later);
    expect(await requests(later)).toHaveLength(0);
  });

  it('the bell step off leaves the one email', async () => {
    await set('notifications.review_request_bell_enabled', false);
    const u = await buyer();
    await delivered(u);
    await sweep();
    expect(await bells(u)).toHaveLength(0);
    await sweep(DAY5);
    expect(await mails(u)).toHaveLength(1);
    expect((await one(u)).status).toBe('reminded');
  });
});

describe('quiet hours and the shared weekly budget', () => {
  it('does nothing between 21:00 and 09:00 IST; the step is still due in the morning', async () => {
    const u = await buyer();
    await delivered(u);
    expect((await sweep(new Date('2026-12-21T15:30:00Z'))).skipped).toBe('quiet'); // 21:00 IST
    expect((await sweep(new Date('2026-12-21T03:29:00Z'))).skipped).toBe('quiet'); // 08:59 IST
    expect(await bells(u)).toHaveLength(0);
    await sweep(new Date('2026-12-21T03:30:00Z')); // 09:00 IST
    expect(await bells(u)).toHaveLength(1);
  });

  it('counts against the budget with the other messages, and waits for room', async () => {
    await set('notifications.engagement_per_week', 1);
    const u = await buyer();
    await delivered(u);
    await db.insert(s.engagementSends).values({
      dedupeKey: `cart_reminder:${u}:1:1`,
      userId: u,
      kind: 'cart_reminder',
      refId: u,
      step: 1,
      channels: ['in_app'],
      sentAt: new Date(DAY1.getTime() - 5 * 24 * hour),
    });
    expect(await sweep()).toMatchObject({ capped: 1, bells: 0 });
    expect(await bells(u)).toHaveLength(0);
    // Two days later the older message has left the 7-day window.
    await sweep(new Date(DAY1.getTime() + 50 * hour));
    expect(await bells(u)).toHaveLength(1);
  });

  it('several deliveries in one week: one request, the next waits a week, and the same order keeps its email', async () => {
    const u = await buyer();
    const first = await delivered(u);
    const second = await delivered(u, [1]);
    expect(await sweep()).toMatchObject({ bells: 1, capped: 1 });
    const asked = (await bells(u))[0]!.entityId;
    expect([first.groupId, second.groupId]).toContain(asked);
    await sentAt(u, 1, DAY1);
    // Day 5: the ignored order gets its own email; the other order still waits.
    expect(await sweep(DAY5)).toMatchObject({ emails: 1, bells: 0 });
    expect(await mails(u)).toHaveLength(1);
    await sentAt(u, 2, DAY5);
    await sweep(new Date(DAY1.getTime() + 8 * 24 * hour));
    expect(await bells(u)).toHaveLength(1);
    // A week after the last message it is the other order's turn, if it is not too late by then.
    await sweep(new Date('2027-01-01T03:30:00Z'));
    expect(await bells(u)).toHaveLength(1);
    expect((await requests(u)).map((r) => r.status).sort()).toEqual(['reminded', 'waiting']);
  });

  it('once the first order was reviewed, the next one is asked about a week after that bell', async () => {
    const u = await buyer();
    const placed = [await delivered(u), await delivered(u, [1])];
    await sweep();
    await sentAt(u, 1, DAY1);
    const asked = (await bells(u))[0]!.entityId;
    const i = placed.findIndex((o) => o.groupId === asked);
    await submitReview(t(), {
      userId: u,
      purchase: { orderCode: placed[i]!.code },
      targetType: 'product',
      targetSlug: P[i]!.slug,
      rating: 3,
      body: null,
    });
    await sweep(new Date(DAY1.getTime() + 6 * 24 * hour));
    expect(await bells(u)).toHaveLength(1);
    await sweep(new Date(DAY1.getTime() + 7 * 24 * hour));
    expect(await bells(u)).toHaveLength(2);
    expect(await mails(u)).toHaveLength(0);
  });

  it('a request held back too long is closed, not sent weeks late', async () => {
    const u = await buyer();
    await delivered(u);
    await sweep(new Date('2027-01-05T05:00:00Z'));
    expect(await bells(u)).toHaveLength(0);
    expect(await one(u)).toMatchObject({ status: 'closed', closeReason: 'expired' });
  });
});

describe('once only', () => {
  it('two workers at the same moment, and a repeated pass, send one bell and one email', async () => {
    const u = await buyer();
    await delivered(u);
    await Promise.all([sweep(), sweep()]);
    await sweep();
    expect(await bells(u)).toHaveLength(1);
    await Promise.all([sweep(DAY5), sweep(DAY5)]);
    await sweep(DAY5);
    expect(await mails(u)).toHaveLength(1);
    expect(await sends(u)).toHaveLength(2);
  });

  it('a crash after queueing leaves nothing behind, and the next pass sends once', async () => {
    const u = await buyer();
    await delivered(u);
    await db.execute(sql`create function rr_fail() returns trigger language plpgsql as $$
      begin raise exception 'crash'; end $$`);
    await db.execute(
      sql`create trigger rr_fail before update on review_requests for each row when (new.status = 'asked') execute function rr_fail()`,
    );
    const failed: string[] = [];
    const broken = await runReviewRequestSweep(t(), { now: DAY1, onError: (id) => failed.push(id) });
    await db.execute(sql`drop trigger rr_fail on review_requests`);
    await db.execute(sql`drop function rr_fail()`);
    expect(broken).toMatchObject({ failed: 1, bells: 0 });
    expect(failed).toHaveLength(1);
    expect(await bells(u)).toHaveLength(0);
    expect(await sends(u)).toHaveLength(0);
    await sweep();
    expect(await bells(u)).toHaveLength(1);
  });

  it('nothing is spent when no channel takes the message', async () => {
    const u = await buyer();
    await delivered(u);
    await db.insert(s.notificationTemplates).values({
      key: 'review.order',
      channel: 'inapp',
      locale: 'en',
      body: 'x',
      enabled: false,
    });
    expect(await sweep()).toMatchObject({ bells: 0, waiting: 1 });
    expect(await sends(u)).toHaveLength(0);
    expect((await one(u)).status).toBe('waiting');
    await db.delete(s.notificationTemplates).where(eq(s.notificationTemplates.key, 'review.order'));
    await sweep(new Date(DAY1.getTime() + 24 * hour));
    expect(await bells(u)).toHaveLength(1);
  });
});

describe('opened and reviewed', () => {
  it('opening is recorded once, only for the person it was sent to, and a review from it says so', async () => {
    const u = await buyer();
    const o = await delivered(u, [0, 1]);
    const open = (userId: string, code = o.code) =>
      recordReviewRequestOpened(t(), { userId, purchase: { orderCode: code }, from: 'email' });
    expect(await open(u)).toBe(false); // nothing was sent yet
    await sweep();
    expect(await open(await buyer())).toBe(false);
    expect(await open(u, 'MD-RPR-2026-ZZZZZZ')).toBe(false);
    expect(await open(u)).toBe(true);
    expect(await open(u)).toBe(false);
    const r = await one(u);
    expect(r.openedFrom).toBe('email');
    expect(await events('review_request_opened', r.id)).toEqual([
      { requestId: r.id, kind: 'order', from: 'email' },
    ]);

    const review = await submitReview(t(), {
      userId: u,
      purchase: { orderCode: o.code },
      targetType: 'product',
      targetSlug: P[0]!.slug,
      rating: 1,
      body: null,
    });
    const [ev] = rowsOf<{ props: Record<string, unknown> }>(
      await db.execute(
        sql`select props from events where event = 'review_submitted' and props->>'reviewId' = ${review.id}`,
      ),
    );
    expect(ev!.props).toMatchObject({ fromRequest: true, rating: 1 });
    expect(await one(u)).toMatchObject({ status: 'closed', closeReason: 'reviewed' });
    // The bell notice is done: it asked for something that happened.
    expect((await bells(u))[0]!.resolvedAt).not.toBeNull();
  });
});

describe('writing a review never depends on this feature', () => {
  it('is saved even when the review request table cannot be read', async () => {
    const u = await buyer();
    const o = await delivered(u);
    await db.execute(sql`alter table review_requests rename to review_requests_gone`);
    let saved: { id: string } | undefined;
    try {
      saved = await submitReview(t(), {
        userId: u,
        purchase: { orderCode: o.code },
        targetType: 'product',
        targetSlug: P[0]!.slug,
        rating: 4,
        body: null,
      });
    } finally {
      await db.execute(sql`alter table review_requests_gone rename to review_requests`);
    }
    const rows = await db.select().from(s.reviews).where(eq(s.reviews.id, saved.id));
    expect(rows).toHaveLength(1);
  });
});

describe('workshop bookings', () => {
  async function booking(userId: string, status: string): Promise<{ id: string; code: string }> {
    n += 1;
    const code = `SR-RPR-2026-RQ${String(n).padStart(4, '0')}`;
    const [r] = await db
      .insert(s.serviceRequests)
      .values({
        code,
        userId,
        cityId: f.raipur,
        workshopId: workshop.id,
        routingMode: 'chosen',
        vehicleType: '2W',
        vehicleText: 'Honda Activa 6G',
        vehicleKey: 'honda activa 6g',
        services: [],
        pincode: '492001',
        preferredDate: '2026-12-18',
        preferredSlot: 'morning',
        status,
        odometerKm: 12_400,
        receivedAt: new Date(),
        idempotencyKey: `review-request-sr-${String(n).padStart(8, '0')}`,
      })
      .returning();
    return { id: r!.id, code };
  }
  async function moveTo(id: string, to: 'paid' | 'completed', actor: 'system' | 'workshop') {
    const [r] = await db.select().from(s.serviceRequests).where(eq(s.serviceRequests.id, id));
    await db.transaction((tx) =>
      transitionRequest(tx, {
        request: r as never,
        to,
        expectedVersion: r!.version,
        actor: { type: actor, userId: null },
      }),
    );
  }

  it('one request for paid and completed together: the bell names the workshop, the email follows', async () => {
    const u = await buyer();
    const b = await booking(u, 'billed');
    await moveTo(b.id, 'paid', 'system');
    await moveTo(b.id, 'completed', 'system');
    expect(await one(u)).toMatchObject({ kind: 'service', serviceRequestId: b.id });
    await dateIt(u);
    await sweep();
    const [bell] = await bells(u);
    expect(bell).toMatchObject({ kind: 'review.service', title: 'How was the work?' });
    expect(bell!.body).toMatch(/^Workshop \d+: /);
    expect(bell!.link).toMatch(new RegExp(`^/service/${b.code}\\?review=bell&`));
    await sweep(DAY5);
    const [mail] = await mails(u);
    expect(mail).toMatchObject({ templateKey: 'review_request_service' });
    expect(mail!.payload).toMatchObject({ requestCode: b.code });
  });

  it('a visit where no work was approved is not asked about', async () => {
    const u = await buyer();
    const b = await booking(u, 'no_work_approved');
    await moveTo(b.id, 'completed', 'workshop');
    expect(await requests(u)).toHaveLength(0);
  });

  it('a workshop problem or a redo of the work ends it', async () => {
    const u = await buyer();
    const b = await booking(u, 'billed');
    await moveTo(b.id, 'paid', 'system');
    await dateIt(u);
    n += 1;
    await db.insert(s.supportTickets).values({
      code: `REQ-2026-RR${String(n).padStart(4, '0')}`,
      userId: u,
      kind: 'labour_redo',
      serviceRequestId: b.id,
      status: 'resolved',
      resolvedAt: DAY1,
      slaAckDue: DAY1,
      slaResolveDue: DAY5,
    });
    await sweep();
    expect(await bells(u)).toHaveLength(0);
    expect(await one(u)).toMatchObject({ closeReason: 'faulty_item' });
  });
});
