/**
 * Five-level ladder with unlocks (founder 2026-12-08; spec 23 § 9.2, spec 07 § Mechanic price): the mechanic price at
 * checkout (server-side, off by default, floored at the shop's price, snapshot with `price_source = 'mechanic'`), a
 * Garage Malik posting a job as themselves, applying for jobs from Karigar, the pre-filled workshop application, and
 * migration 0149 renaming the seeded level rows. Runs on the Raipur demo catalogue.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, isNull } from 'drizzle-orm';
import type { Join } from '@mechdost/shared/ustaad/dto/members';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  applyToUstaadJob,
  applyUstaadWorkshop,
  couponGroupsOf,
  groupDiscountHeadroom,
  lineDiscountHeadroom,
  quoteInternal,
  ensureUser,
  joinUstaad,
  mechanicPriceStatus,
  placeCodOrder,
  previewCoupon,
  postUstaadJob,
  quoteCheckout,
  syncRbacCatalogue,
  ustaadMyCard,
  ustaadWorkshopPath,
  type PostUstaadJobInput,
  type ShippingAddress,
  type Tx,
} from '../src/repo';
import { events as eventsTable } from '../src/repo/events';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let raipur = '';
let malik: { userId: string; memberId: string };
let chhotu: { userId: string; memberId: string };
let customer = '';

const OIL = 'CAS-ACT4T-0900'; // ₹440 at the first shop (its approved price = the floor)
const address: ShippingAddress = {
  contactName: 'Ravi Sahu',
  contactPhone: '+919876543210',
  line1: 'House 12, Pandri',
  line2: null,
  landmark: null,
  pincode: '492004',
};

const join = (name: string): Join => ({
  track: 'ustaad',
  specialities: ['two_wheeler'],
  displayName: name,
  garageName: `${name} Auto Works`,
  showGarage: false,
  pincode: '492001',
  areaLabel: 'Pandri',
  yearsClaimed: 12,
  workPlace: 'shop',
  verifyMethods: [],
  consents: { ustaad_profile: true, ustaad_directory: false, ustaad_training: false, ustaad_offers: false },
  turnstileToken: 'human-token-123',
});

const job = (over: Partial<PostUstaadJobInput> = {}): PostUstaadJobInput => ({
  roleCode: 'mechanic_2w',
  title: 'Two-wheeler mechanic',
  description: 'Bike servicing and repair at our Pandri garage.',
  areaLabel: 'Pandri',
  areaLabelHi: 'पंडरी',
  payMinPaiseMonth: 1_500_000,
  payMaxPaiseMonth: 2_000_000,
  timing: '10am to 7pm',
  experienceMinYears: 1,
  segmentCodes: [],
  adultAttested: true,
  idemKey: null,
  ...over,
});

async function member(n: number, name: string, level: string, verified: boolean) {
  const u = await ensureUser(db, {
    firebaseUid: `ladder-${String(n)}`,
    phone: `+91973100${String(n).padStart(4, '0')}`,
    email: `ladder-${String(n)}@example.com`,
    emailVerified: true,
  });
  await db.update(s.users).set({ phoneVerifiedAt: new Date() }).where(eq(s.users.id, u.id));
  const m = await joinUstaad(t(), { userId: u.id }, join(name), { via: 'ustaad' });
  await db
    .update(s.ustaadMembers)
    .set({
      level,
      track: level === 'apprentice' ? 'apprentice' : 'ustaad',
      verificationState: verified ? 'verified' : 'unverified',
    })
    .where(eq(s.ustaadMembers.id, m.id));
  return { userId: u.id, memberId: m.id };
}

async function setGlobal(key: string, value: unknown) {
  await db
    .insert(s.settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: [s.settings.cityId, s.settings.key], set: { value } });
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  await syncRbacCatalogue(t());
  const [city] = await db.select({ id: s.cities.id }).from(s.cities).where(eq(s.cities.code, 'RPR'));
  raipur = city?.id ?? '';
  await db.insert(s.ustaadReachCities).values({ cityId: raipur });
  malik = await member(1, 'Vijay', 'master', true);
  chhotu = await member(2, 'Raju', 'apprentice', false);
  customer = (await db.insert(s.users).values({ firebaseUid: 'ladder-customer' }).returning())[0]?.id ?? '';
  // An admin city price above the shop's price, so there is room for a mechanic price.
  const [v] = await db
    .select({ id: s.productVariants.id })
    .from(s.productVariants)
    .where(eq(s.productVariants.sku, OIL));
  await db.insert(s.adminPrices).values({
    variantId: v?.id ?? '',
    cityId: raipur,
    pincode: null,
    sellingPaise: 50_000,
    updatedBy: customer,
  });
});

afterAll(async () => {
  await client.close();
});

describe('mechanic price on parts (closes PENDING #27)', () => {
  const quote = (userId: string | null) =>
    quoteCheckout(t(), { pincode: '492004', lines: [{ sku: OIL, qty: 2 }], locale: 'en' }, { userId });

  it('is off by default: nobody gets it and the quote says nothing', async () => {
    const q = await quote(malik.userId);
    expect(q.lines[0]).toMatchObject({ unitPaise: 50_000, listUnitPaise: null });
    expect(q.mechanicPrice).toBeNull();
  });

  it('switched on: a verified Bada Ustaad and up pays 5 % less, in whole paise; others pay the regular price', async () => {
    await setGlobal('checkout.mechanic_price_enabled', true);
    const q = await quote(malik.userId);
    expect(q.lines[0]).toMatchObject({ unitPaise: 47_500, listUnitPaise: 50_000, totalPaise: 95_000 });
    expect(q.mechanicPrice).toMatchObject({
      applied: true,
      savedPaise: 5_000,
      discountBp: 500,
      problem: null,
    });
    const low = await quote(chhotu.userId);
    expect(low.lines[0]).toMatchObject({ unitPaise: 50_000, listUnitPaise: null });
    expect(low.mechanicPrice).toMatchObject({ applied: false, problem: 'not_verified' });
    expect((await quote(customer)).mechanicPrice?.problem).toBe('not_member');
    expect((await quote(null)).mechanicPrice?.problem).toBe('signed_out');
  });

  it('never goes below what the shop is paid', async () => {
    await setGlobal('checkout.mechanic_price_discount_bp', 3000);
    const q = await quote(malik.userId);
    // 30 % off ₹500 would be ₹350; the shop is paid ₹440, so ₹440.
    expect(q.lines[0]).toMatchObject({ unitPaise: 44_000, listUnitPaise: 50_000 });
    await setGlobal('checkout.mechanic_price_discount_bp', 500);
  });

  it('follows the admin level and a city switch off', async () => {
    await setGlobal('ustaad.perks.mechanic_price_min_level', 'master');
    expect((await mechanicPriceStatus(t(), { userId: malik.userId, cityId: raipur })).problem).toBeNull();
    await db
      .insert(s.settings)
      .values({ key: 'checkout.mechanic_price_enabled', cityId: raipur, value: false });
    expect((await quote(malik.userId)).mechanicPrice).toBeNull();
    await db
      .delete(s.settings)
      .where(and(eq(s.settings.key, 'checkout.mechanic_price_enabled'), eq(s.settings.cityId, raipur)));
    await setGlobal('ustaad.perks.mechanic_price_min_level', 'bada');
  });

  it('is re-checked when the order is placed and snapshotted on the line with its basis', async () => {
    const placed = await placeCodOrder(t(), {
      userId: malik.userId,
      idempotencyKey: 'ladder-order-000001',
      address,
      lines: [{ sku: OIL, qty: 2 }],
      expectedTotalPaise: (await quote(malik.userId)).totalPaise,
      note: null,
      locale: 'en',
    });
    const [order] = await db
      .select()
      .from(s.orders)
      .where(eq(s.orders.code, placed.orders[0]?.code ?? ''));
    const [item] = await db
      .select()
      .from(s.orderItems)
      .where(eq(s.orderItems.orderId, order?.id ?? ''));
    expect(item).toMatchObject({
      priceSource: 'mechanic',
      unitPaise: 47_500,
      listUnitPaise: 50_000,
      shopUnitPaise: 44_000,
      costCeilingPaise: null,
    });
    const events = await db.select().from(eventsTable).where(eq(eventsTable.event, 'mechanic_price_applied'));
    expect(events).toHaveLength(1);
    expect(events[0]?.props).toMatchObject({ lines: 1, savedPaise: 5_000, discountBp: 500 });
  });

  it('coupons and Coins stop at the margin above the shop price (review L6)', async () => {
    const internal = await quoteInternal(t(), {
      pincode: '492004',
      lines: [{ sku: OIL, qty: 2 }],
      locale: 'en',
      userId: malik.userId,
    });
    const line = internal.priced[0];
    if (!line) throw new Error('no line');
    expect(line).toMatchObject({ priceSource: 'mechanic', unitPaise: 47_500, shopUnitPaise: 44_000 });
    expect(lineDiscountHeadroom(line)).toBe(7_000); // (475 − 440) × 2
    expect(couponGroupsOf(internal)[0]?.lineCaps).toEqual([7_000]);
    expect(internal.quote.discountablePaise).toBe(7_000);
    expect(groupDiscountHeadroom(internal)).toEqual([7_000]);
    // A customer without the mechanic price: whole lines, no caps.
    const plain = await quoteInternal(t(), {
      pincode: '492004',
      lines: [{ sku: OIL, qty: 2 }],
      locale: 'en',
      userId: customer,
    });
    expect(couponGroupsOf(plain)[0]?.lineCaps).toBeUndefined();
    expect(plain.quote.discountablePaise).toBe(plain.quote.subtotalPaise);
  });

  // Review of feat/checkout-signin-first-offer (2026-12-24): the preview priced the cart without the person, the order with
  // them, so a mechanic was shown an offer the order did not give and every press ended in PRICE_CHANGED.
  it.each([
    ['at the shop price nothing is left to take off', 3_000, 5, 0],
    ['below the minimum once the mechanic price is off', 500, 4, 0],
    ['with room above the shop price', 500, 5, 10_000],
  ])('the offer shown is the offer given: %s', async (_name, discountBp, qty, discountPaise) => {
    await setGlobal('checkout.mechanic_price_discount_bp', discountBp);
    await db
      .update(s.coupons)
      .set({ active: true, pausedReason: null })
      .where(eq(s.coupons.code, 'FIRSTORDER')); // 100 rupees off a first order of 2,000 or more
    const buyer = await member(10 + discountPaise / 10_000 + qty * 10 + discountBp, 'Salim', 'master', true);
    const cart = { pincode: '492004', lines: [{ sku: OIL, qty }], locale: 'en' } as const;
    const shown = await previewCoupon(t(), { ...cart, userId: buyer.userId, code: null });
    expect(shown.ok ? shown.discountPaise : 0).toBe(discountPaise);
    const priced = await quoteCheckout(t(), cart, { userId: buyer.userId });
    const placed = await placeCodOrder(t(), {
      ...cart,
      userId: buyer.userId,
      idempotencyKey: `ladder-offer-${String(discountBp)}-${String(qty)}`,
      address,
      expectedTotalPaise: shown.ok ? shown.totalPaise : priced.totalPaise,
      note: null,
    });
    expect(placed.couponDiscountPaise).toBe(discountPaise);
    expect(placed.totalPaise).toBe(priced.totalPaise - discountPaise);
    await db
      .update(s.coupons)
      .set({ active: false, pausedReason: 'test over' })
      .where(eq(s.coupons.code, 'FIRSTORDER'));
    await setGlobal('checkout.mechanic_price_discount_bp', 500);
  });

  it('a verification taken away removes it at the next quote', async () => {
    await db
      .update(s.ustaadMembers)
      .set({ verificationState: 'revoked' })
      .where(eq(s.ustaadMembers.id, malik.memberId));
    const q = await quote(malik.userId);
    expect(q.lines[0]?.listUnitPaise).toBeNull();
    expect(q.mechanicPrice?.problem).toBe('not_verified');
    await db
      .update(s.ustaadMembers)
      .set({ verificationState: 'verified' })
      .where(eq(s.ustaadMembers.id, malik.memberId));
  });
});

describe('jobs on the ladder', () => {
  it('a Garage Malik posts a job as themselves: a verified mechanic, never a verified garage, never their name', async () => {
    const j = await postUstaadJob(t(), malik, job());
    // Security review M1/M2: kind `member`; the garage name is hidden on their card, so no name at all.
    expect(j.employer).toEqual({ kind: 'member', name: '', nameHi: null, verified: true });
    expect(JSON.stringify(j.employer)).not.toContain('Vijay');
    await db.update(s.ustaadMembers).set({ showGarage: true }).where(eq(s.ustaadMembers.id, malik.memberId));
    const shown = await postUstaadJob(t(), malik, job({ title: 'Denter wanted' }));
    expect(shown.employer).toEqual({
      kind: 'member',
      name: 'Vijay Auto Works',
      nameHi: null,
      verified: true,
    });
    await db.update(s.ustaadMembers).set({ showGarage: false }).where(eq(s.ustaadMembers.id, malik.memberId));
    const [row] = await db.select().from(s.ustaadJobs).where(eq(s.ustaadJobs.code, j.code));
    expect(row).toMatchObject({ workshopId: null, tradeAccountId: null, employerMemberId: malik.memberId });
  });

  it('member jobs switched off, or a lower level → USTAAD_EMPLOYER_REQUIRED', async () => {
    await setGlobal('ustaad.perks.member_jobs_enabled', false);
    await expect(postUstaadJob(t(), malik, job({ title: 'Welder' }))).rejects.toMatchObject({
      code: 'USTAAD_EMPLOYER_REQUIRED',
    });
    await setGlobal('ustaad.perks.member_jobs_enabled', true);
    await expect(postUstaadJob(t(), chhotu, job({ title: 'Helper' }))).rejects.toMatchObject({
      code: 'USTAAD_EMPLOYER_REQUIRED',
    });
  });

  it('a Chhotu cannot apply (USTAAD_LEVEL_REQUIRED); a verified Karigar can', async () => {
    const j = await postUstaadJob(t(), malik, job({ title: 'Painter' }));
    await expect(
      applyToUstaadJob(t(), chhotu, j.code, { sharePhone: false, voiceIntroMediaId: null }),
    ).rejects.toMatchObject({ code: 'USTAAD_LEVEL_REQUIRED' });
    const karigar = await member(3, 'Sonu', 'naya', true);
    const r = await applyToUstaadJob(t(), karigar, j.code, { sharePhone: false, voiceIntroMediaId: null });
    expect(r.status).toBeTruthy();
    // Review L2: a member blocked by the employer gets the 404 first, even below the level (no existence leak).
    await db.insert(s.ustaadBlocks).values({ memberId: malik.memberId, targetId: chhotu.memberId });
    await expect(
      applyToUstaadJob(t(), chhotu, j.code, { sharePhone: false, voiceIntroMediaId: null }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('Garage Malik: open your workshop on MechDost', () => {
  it('below the level: the path explains, sending is refused', async () => {
    const p = await ustaadWorkshopPath(t(), chhotu);
    expect(p.problem).toBe('not_verified');
    await expect(
      applyUstaadWorkshop(t(), chhotu, {
        garageName: 'Raju Garage',
        pincode: '492001',
        applicantRole: 'owner',
        consent: true,
      }),
    ).rejects.toMatchObject({ code: 'USTAAD_LEVEL_REQUIRED' });
  });

  it('pre-fills from the card, sends a fast-track workshop application once', async () => {
    const p = await ustaadWorkshopPath(t(), malik);
    expect(p).toMatchObject({
      problem: null,
      minLevel: 'master',
      prefill: { name: 'Vijay', garageName: 'Vijay Auto Works', pincode: '492001' },
      existing: null,
    });
    const sent = await applyUstaadWorkshop(t(), malik, {
      garageName: 'Vijay Auto Works',
      pincode: '492001',
      applicantRole: 'owner',
      consent: true,
    });
    const [row] = await db
      .select()
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.code, sent.code));
    expect(row).toMatchObject({
      kind: 'garage',
      source: 'ustaad',
      status: 'new',
      applicantUserId: malik.userId,
      applicantRole: 'owner',
      shopName: 'Vijay Auto Works',
    });
    await expect(
      applyUstaadWorkshop(t(), malik, {
        garageName: 'Vijay Auto Works',
        pincode: '492001',
        applicantRole: 'owner',
        consent: true,
      }),
    ).rejects.toMatchObject({ code: 'APPLICATION_OPEN' });
    expect((await ustaadWorkshopPath(t(), malik)).existing?.code).toBe(sent.code);
  });

  it('the partial unique index refuses a second open workshop application for one account (review L3)', async () => {
    const [first] = await db
      .select()
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.applicantUserId, malik.userId));
    if (!first) throw new Error('no application');
    const { id: _id, code: _code, version: _v, createdAt: _c, updatedAt: _u, ...rest } = first;
    await expect(
      db.insert(s.partnerApplications).values({ ...rest, code: 'PA-RPR-2026-ZZZZZZ' }),
    ).rejects.toMatchObject({ cause: { code: '23505' } });
  });
});

describe('the card lists the unlocks; migration 0149 renamed the seeded levels', () => {
  it('unlock rows carry the admin levels and switches', async () => {
    const card = await ustaadMyCard(t(), malik.userId, 'en');
    const by = Object.fromEntries((card.unlocks ?? []).map((u) => [u.unlock, u]));
    expect(by.answer).toMatchObject({ level: 'naya', on: true });
    expect(by.mechanic_price).toMatchObject({ level: 'bada', on: true });
    expect(by.credit).toMatchObject({ level: 'bada', on: false });
    expect(by.open_workshop).toMatchObject({ level: 'master', on: true });
    expect(card.mechanicDiscountBp).toBe(500);
  });

  it('the seeded rows read Karigar … Garage Malik in both languages', async () => {
    const rows = await db
      .select({
        level: s.ustaadLevelRules.level,
        en: s.ustaadLevelRules.nameEn,
        hi: s.ustaadLevelRules.nameHi,
      })
      .from(s.ustaadLevelRules)
      .where(isNull(s.ustaadLevelRules.updatedBy));
    const name = (l: string) => rows.find((r) => r.level === l);
    expect(name('naya')).toMatchObject({ en: 'Karigar', hi: 'कारीगर' });
    expect(name('pakka')).toMatchObject({ en: 'Ustaad', hi: 'उस्ताद' });
    expect(name('bada')).toMatchObject({ en: 'Bada Ustaad', hi: 'बड़ा उस्ताद' });
    expect(name('master')).toMatchObject({ en: 'Garage Malik', hi: 'गैराज मालिक' });
  });
});
