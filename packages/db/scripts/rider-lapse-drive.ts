/**
 * Rider offer-lapse live test, the order part (Q-DC-B11-RUN, founder approved 2026-11-29 "tell me when to pay and ill
 * pay the 1 ruppee fee"). Companion of `rider-lapse-test.ts` (the on/off switch). Moves the founder's ₹1 Racer4 order
 * through the real state machines with the repository functions the API handlers call, in the same order:
 *
 *   admin  POST /admin/orders/{code}/route        → routeOrder         (QA Admin, audited)
 *   shop   POST /shop/assignments/{id}/accept     → acceptShopOffer    (Sharma's owner)
 *   shop   POST /shop/orders/{code}/advance       → advanceShopOrder   packed, then ready_for_pickup (job opens)
 *   admin  POST /admin/delivery/jobs/{id}/offer   → offerDeliveryJob   (QA Admin offers the job to the test rider)
 *   worker every 30 s                             → expireDueDeliveryOffers (offer lapses, job back to needs_agent)
 *   admin  POST /admin/orders/{code}/cancel       → cancelOrderAsStaff (refund requested in the same transaction)
 *   admin  POST /admin/refunds/{id}/approve       → approveRefund      (the worker then sends it to Razorpay)
 *
 *   pnpm --filter @mechdost/db exec tsx scripts/rider-lapse-drive.ts find
 *   pnpm --filter @mechdost/db exec tsx scripts/rider-lapse-drive.ts drive  <orderCode> [--dry-run]
 *   pnpm --filter @mechdost/db exec tsx scripts/rider-lapse-drive.ts check  <orderCode>
 *   pnpm --filter @mechdost/db exec tsx scripts/rider-lapse-drive.ts refund <orderCode> [--dry-run] [--no-approve]
 *
 * `drive` resumes from wherever the order is (re-running it is safe). `find` and `check` only read. Never prints
 * connection strings, phone numbers, codes or decrypted values.
 */
import { fileURLToPath } from 'node:url';
import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { orderMachine, type OrderStatus } from '@mechdost/shared';
import { createDb } from '../src/client';
import { decryptField, loadKeyring, type Keyring } from '../src/crypto';
import {
  cities,
  deliveryAgentDocuments,
  deliveryAgents,
  deliveryJobOffers,
  deliveryJobs,
  orderAssignments,
  orderGroups,
  orderItems,
  orders,
  payments,
  productVariants,
  products,
  refunds,
  settings,
  shopUsers,
  shops,
  users,
} from '../src/schema';
import {
  acceptShopOffer,
  advanceShopOrder,
  approveRefund,
  cancelOrderAsStaff,
  listAdminJobs,
  offerDeliveryJob,
  rankShopsForOrder,
  rejectOrder,
  routeOrder,
  suggestAgents,
  type CityScope,
} from '../src/repo';

const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
try {
  process.loadEnvFile(rootEnv);
} catch {
  // env from the shell
}
const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) throw new Error('DATABASE_URL is missing');

const SHOP = 'Sharma Auto Parts';
const PRODUCT_SLUG = 'hp-racer4-20w40-900ml';
const CUSTOMER_PHONE_SUFFIX = '000001'; // test account 01 (customer)
const RIDER_PHONE_SUFFIX = '000006'; // Raju QA (bike), test account 06
const STAFF_NAME = 'QA Admin';
const REFUND_NOTE =
  'This was a MechDost delivery test order. It is cancelled and the full amount goes back to your payment method.';

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const [mode = 'find', code] = args.filter((a) => !a.startsWith('--'));
const dryRun = flags.has('--dry-run');

const { db, sql } = createDb(url, { max: 1 });
const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);
const say = (label: string, value: unknown) => {
  console.log(`${label}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
};

let keyring: Keyring | null = null;
try {
  keyring = loadKeyring(process.env);
} catch {
  keyring = null;
}

try {
  const [city] = await db.select({ id: cities.id }).from(cities).where(eq(cities.code, 'RPR'));
  if (!city) throw new Error('Raipur not found');
  const scope: CityScope = { all: false, cityIds: [city.id] };
  const [staff] = await db.select({ id: users.id }).from(users).where(eq(users.name, STAFF_NAME));
  if (!staff) throw new Error('QA Admin not found');
  const [shop] = await db
    .select({ id: shops.id, mode: shops.deliveryMode, status: shops.status })
    .from(shops)
    .where(eq(shops.name, SHOP));
  if (!shop) throw new Error('shop not found');
  const [owner] = await db
    .select({ userId: shopUsers.userId })
    .from(shopUsers)
    .where(and(eq(shopUsers.shopId, shop.id), eq(shopUsers.role, 'owner')))
    .limit(1);
  if (!owner) throw new Error('shop owner not found');
  const riders = await db
    .select({ id: deliveryAgents.id, online: deliveryAgents.online, phone: users.phone })
    .from(deliveryAgents)
    .innerJoin(users, eq(users.id, deliveryAgents.userId));
  const rider = riders.find((r) => (r.phone ?? '').endsWith(RIDER_PHONE_SUFFIX));
  if (!rider) throw new Error('test rider not found');

  const setting = async (key: string) => {
    const [row] = await db
      .select({ value: settings.value })
      .from(settings)
      .where(and(eq(settings.key, key), eq(settings.cityId, city.id)));
    return row?.value ?? null;
  };

  /** Does the local keyring open what production wrote? (the rider's document numbers; nothing is printed). */
  const keyringMatches = async (): Promise<'yes' | 'no' | 'unknown' | 'missing'> => {
    if (!keyring) return 'missing';
    const [doc] = await db
      .select({ enc: deliveryAgentDocuments.numberEnc })
      .from(deliveryAgentDocuments)
      .where(eq(deliveryAgentDocuments.agentId, rider.id))
      .limit(1);
    if (!doc) return 'unknown';
    try {
      decryptField(doc.enc, keyring, 'delivery_agent_documents.number_enc');
      return 'yes';
    } catch {
      return 'no';
    }
  };

  const loadOrder = async (orderCode: string) => {
    const [o] = await db
      .select({
        id: orders.id,
        code: orders.code,
        status: orders.status,
        version: orders.version,
        shopId: orders.shopId,
        cityId: orders.cityId,
        deliveryMode: orders.deliveryMode,
        totalPaise: orders.totalPaise,
        placedAt: orders.placedAt,
        paymentMethod: orderGroups.paymentMethod,
        paymentStatus: orderGroups.paymentStatus,
        groupId: orders.groupId,
      })
      .from(orders)
      .innerJoin(orderGroups, eq(orderGroups.id, orders.groupId))
      .where(eq(orders.code, orderCode))
      .limit(1);
    if (!o) throw new Error(`order ${orderCode} not found`);
    if (o.cityId !== city.id) throw new Error('order is not in Raipur');
    return o;
  };

  const jobsOf = (orderId: string) =>
    db
      .select({
        id: deliveryJobs.id,
        status: deliveryJobs.status,
        version: deliveryJobs.version,
        seq: deliveryJobs.seq,
        createdAt: deliveryJobs.createdAt,
        updatedAt: deliveryJobs.updatedAt,
      })
      .from(deliveryJobs)
      .where(eq(deliveryJobs.orderId, orderId))
      .orderBy(desc(deliveryJobs.createdAt));

  const offersOf = (jobId: string) =>
    db
      .select({
        id: deliveryJobOffers.id,
        status: deliveryJobOffers.status,
        agentId: deliveryJobOffers.agentId,
        offeredAt: deliveryJobOffers.offeredAt,
        expiresAt: deliveryJobOffers.expiresAt,
        respondedAt: deliveryJobOffers.respondedAt,
      })
      .from(deliveryJobOffers)
      .where(eq(deliveryJobOffers.jobId, jobId))
      .orderBy(desc(deliveryJobOffers.offeredAt));

  const refundsOf = (orderId: string) =>
    db
      .select({
        id: refunds.id,
        status: refunds.status,
        mode: refunds.mode,
        source: refunds.source,
        amountPaise: refunds.amountPaise,
        version: refunds.version,
        requestedBy: refunds.requestedBy,
        providerRefundId: refunds.providerRefundId,
        decidedAt: refunds.decidedAt,
        initiatedAt: refunds.initiatedAt,
        settledAt: refunds.settledAt,
        failureCode: refunds.failureCode,
      })
      .from(refunds)
      .where(eq(refunds.orderId, orderId));

  const showRefunds = async (orderId: string) => {
    const rows = await refundsOf(orderId);
    if (rows.length === 0) say('refunds', 'none');
    for (const r of rows)
      say('refund', {
        id: r.id,
        status: r.status,
        mode: r.mode,
        source: r.source,
        amountPaise: r.amountPaise,
        sentToRazorpay: r.providerRefundId !== null,
        decidedAt: iso(r.decidedAt),
        initiatedAt: iso(r.initiatedAt),
        settledAt: iso(r.settledAt),
        failureCode: r.failureCode,
      });
    return rows;
  };

  const showOrder = (o: Awaited<ReturnType<typeof loadOrder>>) => {
    say('order', {
      code: o.code,
      status: o.status,
      version: o.version,
      atSharma: o.shopId === shop.id,
      deliveryMode: o.deliveryMode,
      totalPaise: o.totalPaise,
      payment: `${o.paymentMethod}/${o.paymentStatus}`,
      placedAt: iso(o.placedAt),
    });
  };

  if (mode === 'find') {
    const since = new Date(Date.now() - 60 * 60_000);
    const customers = (await db.select({ id: users.id, phone: users.phone }).from(users)).filter((u) =>
      (u.phone ?? '').endsWith(`9000${CUSTOMER_PHONE_SUFFIX}`),
    );
    if (customers.length !== 1) throw new Error(`test customer 01 found ${customers.length} times`);
    const [customer] = customers;
    if (!customer) throw new Error('test customer 01 not found');
    const rows = await db
      .selectDistinct({
        code: orders.code,
        status: orders.status,
        shopId: orders.shopId,
        deliveryMode: orders.deliveryMode,
        totalPaise: orders.totalPaise,
        placedAt: orders.placedAt,
        paymentMethod: orderGroups.paymentMethod,
        paymentStatus: orderGroups.paymentStatus,
      })
      .from(orders)
      .innerJoin(orderGroups, eq(orderGroups.id, orders.groupId))
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .innerJoin(productVariants, eq(productVariants.id, orderItems.variantId))
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(
        and(eq(orders.userId, customer.id), eq(products.slug, PRODUCT_SLUG), gte(orders.placedAt, since)),
      )
      .orderBy(desc(orders.placedAt));
    say('since', since.toISOString());
    if (rows.length === 0) console.log('no Racer4 order from test customer 01 in the last hour');
    for (const r of rows)
      say('order', {
        code: r.code,
        status: r.status,
        paid: r.paymentMethod === 'online' && r.paymentStatus === 'paid',
        payment: `${r.paymentMethod}/${r.paymentStatus}`,
        shop: r.shopId === null ? 'not routed yet' : r.shopId === shop.id ? SHOP : 'another shop',
        deliveryMode: r.deliveryMode,
        totalPaise: r.totalPaise,
        placedAt: iso(r.placedAt),
      });
    say('keyring opens production data', await keyringMatches());
  } else if (mode === 'drive') {
    if (!code) throw new Error('usage: drive <orderCode> [--dry-run]');
    let o = await loadOrder(code);
    showOrder(o);
    const agentsEnabled = await setting('delivery.agents_enabled');
    const timeoutMin = await setting('delivery.offer_timeout_min');
    const keys = await keyringMatches();
    say('preflight', {
      agentsEnabled,
      offerTimeoutMin: timeoutMin,
      shopMode: shop.mode,
      shopStatus: shop.status,
      riderOnline: rider.online,
      keyringOpensProduction: keys,
    });
    if (o.paymentMethod !== 'online' || o.paymentStatus !== 'paid')
      throw new Error('the order is not paid online: stop (agents deliver prepaid orders only)');
    if (agentsEnabled !== true || shop.mode !== 'agents' || !rider.online)
      throw new Error('run "rider-lapse-test.ts on" first');
    if (keys !== 'yes')
      throw new Error(
        `the local DATA_ENCRYPTION_* keys do not match production (${keys}): the pickup code could not be issued`,
      );
    if (o.status === 'placed' || o.status === 'needs_rerouting') {
      const ranked = (await rankShopsForOrder(db, o.id, 'en')).find((s) => s.shopId === shop.id);
      say('Sharma eligible', ranked?.eligible ?? false);
      if (!ranked?.eligible) throw new Error('Sharma Auto Parts cannot take this order now');
    }
    if (dryRun) {
      console.log('DRY RUN: nothing changed. Steps that would run from here:');
      const steps: Partial<Record<OrderStatus, string>> = {
        placed: 'route → accept → packed → ready_for_pickup → offer',
        needs_rerouting: 'route → accept → packed → ready_for_pickup → offer',
        awaiting_shop: 'accept → packed → ready_for_pickup → offer',
        confirmed: 'packed → ready_for_pickup → offer',
        packed: 'ready_for_pickup → offer',
        ready_for_pickup: 'offer (when the job needs an agent)',
      };
      console.log(steps[o.status as OrderStatus] ?? `nothing: the order is ${o.status}`);
    } else {
      const shopIds = [shop.id];
      if (o.status === 'placed' || o.status === 'needs_rerouting') {
        const r = await routeOrder(db, {
          scope,
          code,
          shopId: shop.id,
          expectedVersion: o.version,
          staffUserId: staff.id,
        });
        say('routed (admin)', { assignmentId: r.assignmentId, acceptBy: iso(r.expiresAt) });
        o = await loadOrder(code);
        if (o.deliveryMode !== 'agent')
          throw new Error(`routed with delivery mode ${o.deliveryMode}, not agent: stop and refund`);
      }
      if (o.status === 'awaiting_shop') {
        const [a] = await db
          .select({ id: orderAssignments.id })
          .from(orderAssignments)
          .where(
            and(
              eq(orderAssignments.orderId, o.id),
              eq(orderAssignments.shopId, shop.id),
              eq(orderAssignments.status, 'offered'),
            ),
          )
          .limit(1);
        if (!a) throw new Error('no open offer to Sharma Auto Parts');
        const r = await acceptShopOffer(db, { shopIds, assignmentId: a.id, staffUserId: owner.userId });
        say('accepted (shop)', r);
        o = await loadOrder(code);
      }
      if (o.status === 'confirmed') {
        const r = await advanceShopOrder(db, {
          shopIds,
          code,
          expectedVersion: o.version,
          step: { to: 'packed' },
          staffUserId: owner.userId,
          keyring,
        });
        say('packed (shop)', r);
        o = await loadOrder(code);
      }
      if (o.status === 'packed') {
        const r = await advanceShopOrder(db, {
          shopIds,
          code,
          expectedVersion: o.version,
          step: { to: 'ready_for_pickup' },
          staffUserId: owner.userId,
          keyring,
        });
        say('ready for pickup (shop)', r);
        o = await loadOrder(code);
      }
      if (o.status !== 'ready_for_pickup') throw new Error(`order is ${o.status}: nothing to offer`);
      const [job] = await jobsOf(o.id);
      if (!job) throw new Error('no delivery job');
      say('job', { id: job.id, status: job.status, version: job.version });
      if (job.status === 'needs_agent') {
        const [row] = await db.select().from(deliveryJobs).where(eq(deliveryJobs.id, job.id));
        if (!row) throw new Error('job vanished');
        const pick = (await suggestAgents(db, row)).find((s) => s.agentId === rider.id);
        say(
          'rider suggestion',
          pick ? { eligible: pick.eligible, carriesLoad: pick.carriesLoad } : 'not listed',
        );
        const out = await offerDeliveryJob(db, {
          scope,
          staffUserId: staff.id,
          jobId: job.id,
          agentId: rider.id,
          expectedVersion: job.version,
        });
        say('offered (admin) to the test rider', { offerId: out.offerId, expiresAt: iso(out.expiresAt) });
        console.log(
          'The worker expires it within 30 s after expiresAt; then run "check" (job back in Needs an agent).',
        );
      } else {
        const [offer] = await offersOf(job.id);
        say(
          'latest offer',
          offer ? { ...offer, offeredAt: iso(offer.offeredAt), expiresAt: iso(offer.expiresAt) } : null,
        );
      }
    }
  } else if (mode === 'check') {
    if (!code) throw new Error('usage: check <orderCode>');
    const o = await loadOrder(code);
    showOrder(o);
    const [now] = (await sql`select now() as now`) as unknown as { now: Date }[];
    say('db time', iso(now?.now));
    for (const job of await jobsOf(o.id)) {
      say('job', {
        id: job.id,
        seq: job.seq,
        status: job.status,
        version: job.version,
        createdAt: iso(job.createdAt),
        updatedAt: iso(job.updatedAt),
      });
      for (const f of await offersOf(job.id))
        say('  offer', {
          id: f.id,
          status: f.status,
          toTestRider: f.agentId === rider.id,
          offeredAt: iso(f.offeredAt),
          expiresAt: iso(f.expiresAt),
          respondedAt: iso(f.respondedAt),
          lapseSeconds:
            f.respondedAt && f.status === 'expired'
              ? Math.round((new Date(f.respondedAt).getTime() - new Date(f.expiresAt).getTime()) / 1000)
              : null,
        });
    }
    // The same read as the admin console's Delivery → Jobs → "Needs an agent" queue.
    const queue = await listAdminJobs(db, { scope, view: 'needs_agent', limit: 20, orderCode: o.code });
    say('admin queue "Needs an agent" shows this order', queue.items.length > 0);
    for (const j of queue.items)
      say('  queue row', {
        jobId: j.jobId,
        status: j.status,
        waitingMin: j.waitingMin,
        agent: j.agent?.name ?? null,
      });
    await showRefunds(o.id);
    const [pay] = await db
      .select({ status: payments.status, refundedPaise: payments.refundedPaise })
      .from(payments)
      .where(
        and(
          eq(payments.groupId, o.groupId),
          inArray(payments.status, ['paid', 'partially_refunded', 'refunded']),
        ),
      )
      .limit(1);
    say('payment', pay ? { status: pay.status, refundedPaise: pay.refundedPaise } : 'none');
  } else if (mode === 'refund') {
    if (!code) throw new Error('usage: refund <orderCode> [--dry-run] [--no-approve]');
    const o = await loadOrder(code);
    showOrder(o);
    const status = o.status as OrderStatus;
    const reject = status === 'placed' || status === 'needs_rerouting';
    const cancel = !reject && orderMachine.canActor(status, 'cancelled', 'admin');
    if (!reject && !cancel) throw new Error(`a ${o.status} order cannot be closed by admin`);
    say(
      'closing as',
      reject ? 'admin reject (reason other, customer message)' : 'admin cancel (reason other)',
    );
    if (dryRun) {
      console.log(
        'DRY RUN: nothing changed. A paid online order gets a refund request of its total in the same',
      );
      console.log('transaction; QA Admin then approves it and the worker sends it to Razorpay within 30 s.');
      await showRefunds(o.id);
    } else {
      if (reject)
        say(
          'rejected',
          await rejectOrder(db, {
            scope,
            code,
            reasonCode: 'other',
            message: REFUND_NOTE,
            expectedVersion: o.version,
            staffUserId: staff.id,
          }),
        );
      else
        say(
          'cancelled',
          await cancelOrderAsStaff(db, {
            cityIds: [city.id],
            code,
            reasonCode: 'other',
            expectedVersion: o.version,
            staffUserId: staff.id,
          }),
        );
      const rows = await refundsOf(o.id);
      const waiting = rows.find((r) => r.status === 'requested');
      if (!waiting) say('refund', 'no refund request was made (check the payment)');
      else if (flags.has('--no-approve'))
        say('refund waiting for approval in Admin → Refunds', { id: waiting.id });
      else {
        const r = await approveRefund(db, {
          scope,
          staffUserId: staff.id,
          refundId: waiting.id,
          expectedVersion: waiting.version,
        });
        say('refund approved (QA Admin)', { id: r.id, status: r.status });
        console.log('The worker sends it to Razorpay within 30 s; run "check" to see it sent and processed.');
      }
      await showRefunds(o.id);
    }
  } else throw new Error('use find | drive <code> | check <code> | refund <code>');
} finally {
  await sql.end();
}
