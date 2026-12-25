/**
 * The counts the admin's Home gained on 2026-12-25 (founder: Home must say what waits): cash-on-delivery requests, bulk
 * quotes that wait for our reply, workshops' changes, Mechanic Network verifications and reports, customers' flags on
 * their vehicle records, and unfinished sign-ups. Each one is null without its permission, stays inside the staff member's cities, equals the list its screen opens with, and is served
 * by an index that already existed (every open admin page asks every 60 seconds). The Home switch travels with them.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { listingStage } from '@mechdost/shared/workshop-listing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  adminOverviewCounts,
  adminQueueFeed,
  listAdminWorkshops,
  listAdminQuotes,
  listCodRequests,
  listFlags,
  listUstaadModerationQueue,
  listUstaadVerifications,
  listWorkshopChanges,
  QUOTE_WAITS_FOR_US,
  UNFINISHED_SIGNUP,
  type CityScope,
  type OverviewScopes,
  type Tx,
} from '../src/repo';
import { rowsOf } from '../src/repo/sql-rows';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const ALL: CityScope = { all: true };
let raipur = '';
let bhilai = '';
let n = 0;

const NONE: OverviewScopes = {
  orders: null,
  service: null,
  tickets: null,
  reviews: null,
  applications: null,
  prices: null,
  refunds: null,
  roadside: null,
  cod: null,
  quotes: null,
  workshopChanges: null,
  verifications: null,
  networkReports: null,
  recordFlags: null,
  signups: null,
  analytics: null,
};
const only = (scope: CityScope): OverviewScopes => ({
  ...NONE,
  cod: scope,
  quotes: scope,
  workshopChanges: scope,
  verifications: scope,
  networkReports: scope,
  recordFlags: scope,
  signups: scope,
});
const counts = (scopes: OverviewScopes) => adminOverviewCounts(t(), { now: new Date(), scopes });

async function user(): Promise<string> {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `fb-ovc-${String(n)}`, phone: `+9197000${String(n).padStart(5, '0')}` })
    .returning();
  return u!.id;
}

async function quote(cityId: string, over: Partial<typeof s.quoteRequests.$inferInsert> = {}) {
  n += 1;
  await db.insert(s.quoteRequests).values({
    code: `QT-RPR-2026-${String(n).padStart(6, '0')}`,
    userId: await user(),
    cityId,
    pincode: '492001',
    shippingAddress: {},
    units: 20,
    expiresAt: new Date(Date.now() + 86_400_000),
    idempotencyKey: `ovc-quote-key-${String(n).padStart(8, '0')}`,
    requestHash: 'a'.repeat(64),
    ...over,
  });
}

async function verification(cityId: string, status: 'requested' | 'in_review') {
  const userId = await user();
  const [m] = await db
    .insert(s.ustaadMembers)
    .values({
      userId,
      handle: `ovc_${String(n)}`,
      displayName: 'Ramesh',
      track: 'ustaad',
      level: 'naya',
      verificationState: 'pending_verification',
      cityId,
      areaLabel: 'Pandri',
      pincode: '492001',
      workPlace: 'shop',
    })
    .returning();
  await db.insert(s.ustaadVerifications).values({ memberId: m!.id, status });
}

const signup = (phone: string, over: Partial<typeof s.authCodeAttempts.$inferInsert> = {}) =>
  db.insert(s.authCodeAttempts).values({
    phone,
    kind: 'signup',
    status: 'sent',
    language: 'en',
    deviceKind: 'mobile',
    ...over,
  });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  const [r] = await db
    .select()
    .from(s.cities)
    .where(sql`code = 'RPR'`);
  raipur = r!.id;
  const [b] = await db
    .insert(s.cities)
    .values({ stateId: r!.stateId, code: 'BHI', slug: 'bhilai-ovc', name: 'Bhilai', status: 'live' })
    .returning();
  bhilai = b!.id;

  for (const [cityId, status] of [
    [raipur, 'pending'],
    [raipur, 'withdrawn'],
    [bhilai, 'pending'],
  ] as const)
    await db
      .insert(s.codRequests)
      .values({ userId: await user(), cityId, pincode: '492001', status, reasonCode: 'no_upi_or_card' });

  await quote(raipur);
  await quote(raipur, { status: 'negotiating', lastMessageBy: 'customer' });
  await quote(raipur, { status: 'negotiating', lastMessageBy: 'staff' });
  await quote(bhilai);

  const [w] = await db
    .insert(s.workshops)
    .values({
      cityId: raipur,
      slug: 'ovc-workshop',
      name: 'Ram Garage',
      addressLine: 'GE Road',
      area: 'Shankar Nagar',
      pincode: '492004',
      location: { lng: 81.6612, lat: 21.2621 },
      vehicleTypes: ['2W'],
      hours: { open: '09:00', close: '19:00', days: [1] },
    })
    .returning();
  const pausedBy = await user();
  // Its owner is done, customers do not see it: staff check the pin, then show it. The one of the other city waits there.
  await db.insert(s.workshops).values(
    [
      { slug: 'ovc-check', name: 'Check Garage', cityId: raipur },
      { slug: 'ovc-show', name: 'Show Garage', cityId: raipur, locationVerified: true },
      {
        slug: 'ovc-paused',
        name: 'Paused Garage',
        cityId: raipur,
        status: 'paused' as const,
        statusReason: 'Closed for repairs',
        statusChangedBy: pausedBy,
      },
      { slug: 'ovc-owner', name: 'Owner Garage', cityId: raipur, addressLine: 'PIN 492001' },
      { slug: 'ovc-bhilai', name: 'Bhilai Garage', cityId: bhilai },
    ].map((x) => ({
      addressLine: 'GE Road',
      area: 'Shankar Nagar',
      pincode: '492004',
      location: { lng: 81.67, lat: 21.27 },
      vehicleTypes: ['2W'],
      hours: { open: '09:00', close: '19:00', days: [1] },
      ...x,
    })),
  );
  await db.insert(s.workshopChangeRequests).values([
    { workshopId: w!.id, kind: 'gstin', payload: { gstin: null } },
    { workshopId: w!.id, kind: 'location', payload: { lat: 21.2, lng: 81.6 } },
  ]);

  await verification(raipur, 'in_review');
  await verification(raipur, 'requested');
  await verification(bhilai, 'in_review');

  // A held post is a report too; a decided one waits for nobody, an appeal is a support request.
  for (const [i, [cityId, status, source]] of (
    [
      [raipur, 'open', 'staff'],
      [raipur, 'in_review', 'auto_word'],
      [raipur, 'dismissed', 'staff'],
      [raipur, 'appealed', 'staff'],
      [bhilai, 'open', 'staff'],
    ] as const
  ).entries())
    await db.insert(s.ustaadReports).values({
      code: `UR-RPR-2026-ABCDE${String(i + 2)}`,
      targetType: 'post',
      targetId: randomUUID(),
      cityId,
      source,
      reasonCode: 'spam',
      status,
      dueAt: new Date(Date.now() + 86_400_000),
    });

  const owner = await user();
  const [vehicle] = await db
    .insert(s.vehicles)
    .values({ userId: owner, type: '2W', make: 'Hero', model: 'Splendor', fuel: 'petrol' })
    .returning();
  for (const status of ['open', 'dismissed'])
    await db.insert(s.vehicleRecordFlags).values({
      vehicleId: vehicle!.id,
      userId: owner,
      target: 'part_check',
      targetId: randomUUID(),
      reason: 'wrong_part',
      status,
    });

  // One number twice (one line), one marked as sorted, one that asked for a reset, one whose owner is in (no number left).
  await signup('+919800000001', { open: false });
  await signup('+919800000001');
  await signup('+919800000002');
  await signup('+919800000003', { mark: 'sorted', markNote: 'helped', markedAt: new Date() });
  await signup('+919800000004', { kind: 'reset' });
  await db.insert(s.authCodeAttempts).values({
    phone: null,
    userId: await user(),
    open: false,
    kind: 'signup',
    status: 'finished',
    finishedAt: new Date(),
    language: 'hi',
    deviceKind: 'desktop',
  });
}, 60_000);

afterAll(async () => {
  await client.close();
});

describe('the counts of 2026-12-25', () => {
  it('are null without their permission', async () => {
    expect(await counts(NONE)).toMatchObject({
      codRequestsPending: null,
      quotesWaiting: null,
      workshopChangesPending: null,
      workshopsToFinish: null,
      verificationsPending: null,
      networkReportsOpen: null,
      recordFlagsOpen: null,
      signupsUnfinished: null,
    });
  });

  it('count what waits for a person, in every city', async () => {
    expect(await counts(only(ALL))).toMatchObject({
      codRequestsPending: 2,
      quotesWaiting: 3,
      workshopChangesPending: 2,
      workshopsToFinish: 3,
      verificationsPending: 2,
      networkReportsOpen: 3,
      recordFlagsOpen: 1,
      signupsUnfinished: 2,
    });
  });

  it('stay inside the cities of the staff member; numbers without a city need every city', async () => {
    expect(await counts(only({ all: false, cityIds: [bhilai] }))).toMatchObject({
      codRequestsPending: 1,
      quotesWaiting: 1,
      workshopChangesPending: 0,
      workshopsToFinish: 1,
      verificationsPending: 1,
      networkReportsOpen: 1,
      recordFlagsOpen: null,
      signupsUnfinished: null,
    });
  });

  it.each([
    ['every city', () => ALL],
    ['staff of one city', (): CityScope => ({ all: false, cityIds: [bhilai] })],
  ])('equal the list each screen opens with: %s', async (_name, scopeOf) => {
    const scope = scopeOf();
    const cityIds = scope.all ? null : scope.cityIds;
    const c = await counts(only(scope));
    expect((await listCodRequests(t(), { scope, status: 'pending', limit: 50 })).items).toHaveLength(
      c.codRequestsPending!,
    );
    expect((await listAdminQuotes(t(), scope, 'waiting', { cursor: null }, 'en')).items).toHaveLength(
      c.quotesWaiting!,
    );
    const changes = await listWorkshopChanges(t(), scope);
    expect(changes).toHaveLength(c.workshopChangesPending!);
    // Home lists the same requests one by one, each by its id and with the name of its workshop.
    const feed = await adminQueueFeed(t(), { scopes: only(scope), limit: 5 });
    expect(feed.workshopChanges?.map((x) => [x.code, x.kind])).toEqual(
      changes.map((x) => [x.id, x.workshopName]),
    );
    const finish = (await listAdminWorkshops(t(), scope)).filter((w) =>
      ['check', 'publish'].includes(listingStage({ ...w, ...w.listing! })),
    );
    expect(finish).toHaveLength(c.workshopsToFinish!);
    expect(feed.workshopsToFinish?.map((x) => x.code).sort()).toEqual(finish.map((w) => w.id).sort());
    expect((await listUstaadVerifications(t(), { status: 'in_review', cityIds })).items).toHaveLength(
      c.verificationsPending!,
    );
    const staff = { userId: await user(), scope };
    expect((await listUstaadModerationQueue(t(), staff, { queue: 'open', cityId: null })).items).toHaveLength(
      c.networkReportsOpen!,
    );
    // Vehicles have no city: only staff of every city have this list, and this number.
    if (scope.all) expect((await listFlags(t(), { status: 'open' })).items).toHaveLength(c.recordFlagsOpen!);
    else expect(c.recordFlagsOpen).toBeNull();
  });

  it('counting unfinished sign-ups reads no number, so it writes no audit row', async () => {
    const rows = async () =>
      rowsOf<{ n: number }>(
        await db.execute(
          sql`select count(*)::int as n from audit_log where action = 'code_attempt.numbers_viewed'`,
        ),
      )[0]?.n;
    const before = await rows();
    await counts(only(ALL));
    expect(await rows()).toBe(before);
  });
});

describe('each new count is served by an index that was there', () => {
  const plan = async (query: ReturnType<typeof sql>) =>
    db.transaction(async (tx) => {
      await tx.execute(sql`set local enable_seqscan = off`);
      return rowsOf<Record<string, string>>(await tx.execute(sql`explain ${query}`))
        .map((r) => Object.values(r).join(' '))
        .join(' | ');
    });

  // The planner picks among several that fit; on an empty table the smallest wins.
  it.each([
    ['cod_requests_one_pending_uq', sql`select count(*) from cod_requests r where r.status = 'pending'`],
    ['quote_requests_status_', sql`select count(*) from quote_requests q where ${QUOTE_WAITS_FOR_US}`],
    [
      'workshop_change_requests_',
      sql`select count(*) from workshop_change_requests c where c.status = 'pending'`,
    ],
    [
      'ustaad_verifications_status_created_at_index',
      sql`select count(*) from ustaad_verifications v where v.status = 'in_review'`,
    ],
    [
      'ustaad_reports_status_due_at_index',
      sql`select count(*) from ustaad_reports r where r.status in ('open', 'in_review')`,
    ],
    [
      'vehicle_record_flags_open_idx',
      sql`select count(*) from vehicle_record_flags f where f.status = 'open'`,
    ],
    ['auth_code_attempts_', sql`select count(*) from auth_code_attempts a where ${UNFINISHED_SIGNUP}`],
  ])('%s', async (index, query) => {
    const text = await plan(query);
    expect(text).toContain(index);
    expect(text).not.toContain('Seq Scan');
  });
});

describe('the Home switch travels with the counts', () => {
  it('is on until an admin switches it off', async () => {
    expect((await counts(NONE)).homeToday).toBe(true);
    await db.execute(
      sql`insert into settings (city_id, key, value) values (null, 'ui.admin_home_today', 'false'::jsonb)`,
    );
    expect((await counts(NONE)).homeToday).toBe(false);
    await db.execute(sql`delete from settings where key = 'ui.admin_home_today'`);
  });
  it('the switch of Analytics is its own', async () => {
    expect((await counts(NONE)).analyticsGlance).toBe(true);
    await db.execute(
      sql`insert into settings (city_id, key, value) values (null, 'ui.admin_analytics_glance', 'false'::jsonb)`,
    );
    expect(await counts(NONE)).toMatchObject({ analyticsGlance: false, homeToday: true });
    await db.execute(sql`delete from settings where key = 'ui.admin_analytics_glance'`);
  });
});
