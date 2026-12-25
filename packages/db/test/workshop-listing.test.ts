/**
 * From "approved, but nobody can see it" to live (founder 2026-12-25; specs 07 and 10): who is told what and when, what the
 * owner and staff each do, and that one owner never touches another workshop. The start is the state of the two real
 * workshops: approved from an application without an address and without a place on the map.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, asc, eq, inArray, like } from 'drizzle-orm';
import {
  adminOverviewCounts,
  approveWorkshopApplication,
  decideWorkshopChange,
  getAdminWorkshop,
  getWorkshopProfiles,
  grantRole,
  listingStepDue,
  listWorkshopChanges,
  notifyListingIncomplete,
  proposePlaceFromWhatsApp,
  requestWorkshopChange,
  runWorkshopListingSweep,
  saveNotificationTemplate,
  saveWorkshopProfile,
  setWorkshopStanding,
  submitWorkshopApplication,
  syncRbacCatalogue,
  updateWorkshop,
  type CityScope,
  type Tx,
} from '../src/repo';
import { events } from '../src/repo/events';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
const ALL = { all: true } as const;
const DAY = 86_400_000;
/** 25 December 2026, noon in India. */
const NOON = new Date('2026-12-25T06:30:00Z');
const later = (days: number) => new Date(NOON.getTime() + days * DAY);
const PLACE = { lat: 21.2335, lng: 81.6612 };
const NO_QUEUES = {
  orders: null,
  service: null,
  tickets: null,
  reviews: null,
  applications: null,
  prices: null,
  refunds: null,
  roadside: null,
  analytics: null,
};
let n = 0;

async function person(language: 'en' | 'hi' = 'en') {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `listing-${String(n)}`,
      phone: `+9198600${String(n).padStart(5, '0')}`,
      name: `Malik ${String(n)}`,
      language,
      phoneVerifiedAt: new Date(),
      email: `malik${String(n)}@example.com`,
      emailVerifiedAt: new Date(),
    })
    .returning();
  return { id: u!.id, phone: u!.phone! };
}

/** An approved workshop as the two real ones: applied before the form asked for the place. */
async function invisible(language: 'en' | 'hi' = 'en') {
  const owner = await person(language);
  const { code } = await submitWorkshopApplication(t(), {
    userId: owner.id,
    name: 'Raju Sahu',
    business: 'Sahu Auto Works',
    pincode: '492001',
    addressLine: 'Shop 7, Pachpedi Naka Road',
    location: { ...PLACE, accuracyM: 12, source: 'gps' },
    applicantRole: 'owner',
    vehicles: ['2W'],
    details: 'Pachpedi Naka, 9am to 9 pm, two-wheeler service.',
    labourPromise: true,
    consent: true,
  });
  await db
    .update(s.partnerApplications)
    .set({ addressLine: null, location: null, locationAccuracyM: null, locationSource: null })
    .where(eq(s.partnerApplications.code, code));
  const { workshopId } = await approveWorkshopApplication(t(), {
    scope: ALL,
    code,
    expectedVersion: 2, // the update above counts,
    staffUserId: f.staff,
  });
  return { owner, code, workshopId };
}
const bells = (userId: string, kind = 'workshop.listing_incomplete') =>
  db
    .select()
    .from(s.notifications)
    .where(and(eq(s.notifications.userId, userId), eq(s.notifications.kind, kind)))
    .orderBy(asc(s.notifications.createdAt));
const outbox = (userId: string, channel: 'email' | 'whatsapp', key: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(
      and(
        eq(s.notificationOutbox.recipientUserId, userId),
        eq(s.notificationOutbox.channel, channel),
        eq(s.notificationOutbox.templateKey, key),
      ),
    );
const view = (id: string) => getAdminWorkshop(t(), ALL, id);
const notify = (workshopId: string, now: Date) =>
  db.transaction((tx) => notifyListingIncomplete(tx as unknown as Tx, { workshopId, now }));

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  await syncRbacCatalogue(t());
  await grantRole(t(), { userId: f.staff, role: 'super_admin', grantedBy: null });
});
afterAll(async () => {
  await client.close();
});

describe('listingStepDue: at once, 3 days after the first, 10 days after the first', () => {
  it.each([
    [[], 0, 0],
    [[0], 2.9, null],
    [[0], 3, 1],
    [[0, 3], 9.9, null],
    [[0, 3], 10, 2],
    [[0, 3, 10], 400, null],
    // The worker stood still: the late second step goes out, the third waits for its rest.
    [[0], 14, 1],
    [[0, 14], 14.1, null],
    [[0, 14], 17, 2],
  ] as const)('sent on days %o, on day %s: step %s', (days, today, step) => {
    expect(
      listingStepDue(
        days.map((d) => later(d)),
        later(today),
      ),
    ).toBe(step);
  });
});

describe('the owner is told', () => {
  it('with the approval, once: bell and email, in their language, with the link to the block', async () => {
    const { owner, workshopId } = await invisible('hi');
    const [bell, ...more] = await bells(owner.id);
    expect(more).toEqual([]);
    expect(bell).toMatchObject({ link: '/hi/partner/workshop?listing=finish', priority: 'action' });
    expect(bell!.title).toBe('ग्राहक अभी आपका वर्कशॉप नहीं देख सकते');
    const mails = await outbox(owner.id, 'email', 'workshop_listing_incomplete');
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ locale: 'hi', payload: { workshop: 'Sahu Auto Works' } });
    // The same moment again, and the worker's pass an hour later: nothing more.
    expect(await notify(workshopId, new Date())).toBe(false);
    expect(await bells(owner.id)).toHaveLength(1);
  });

  it('not when the application said where the workshop is', async () => {
    const owner = await person();
    const { code } = await submitWorkshopApplication(t(), {
      userId: owner.id,
      name: 'Raju Sahu',
      business: 'Known Place',
      pincode: '492001',
      addressLine: 'Shop 7, Pachpedi Naka Road',
      location: { ...PLACE, accuracyM: 12, source: 'gps' },
      applicantRole: 'owner',
      vehicles: ['2W'],
      details: 'Two-wheeler service and repair, twelve years.',
      labourPromise: true,
      consent: true,
    });
    await approveWorkshopApplication(t(), { scope: ALL, code, expectedVersion: 1, staffUserId: f.staff });
    expect(await bells(owner.id)).toEqual([]);
  });

  it('by the worker for workshops approved before: two in the live state get one first notice each, then on day 3 and 10', async () => {
    const two = await Promise.all([person(), person('hi')]);
    const ids: string[] = [];
    for (const owner of two) {
      const w = await addWorkshop(db, f, {
        name: `Old ${owner.id.slice(0, 4)}`,
        addressLine: 'PIN 492001',
        published: false,
        locationVerified: false,
      });
      await grantRole(t(), {
        userId: owner.id,
        role: 'workshop_owner',
        workshopId: w.id,
        grantedBy: f.staff,
      });
      ids.push(w.id);
    }
    const counts = async () => Promise.all(two.map(async (o) => (await bells(o.id)).length));
    await runWorkshopListingSweep(t(), new Date('2026-12-25T18:00:00Z')); // half past eleven at night in India
    expect(await counts()).toEqual([0, 0]);
    for (const [day, each] of [
      [0, 1],
      [0.1, 1],
      [2, 1],
      [3, 2],
      [9, 2],
      [10, 3],
      [40, 3],
    ] as const) {
      await runWorkshopListingSweep(t(), later(day));
      expect(await counts(), `day ${String(day)}`).toEqual([each, each]);
    }
    const audit = await db
      .select()
      .from(s.auditLog)
      .where(and(inArray(s.auditLog.entityId, ids), eq(s.auditLog.action, 'workshop.listing_notice')));
    expect(audit).toHaveLength(6);
  });

  it('two workers at once say it once', async () => {
    const { owner, workshopId } = await invisible();
    await Promise.all([notify(workshopId, later(4)), notify(workshopId, later(4))]);
    expect(await bells(owner.id)).toHaveLength(2); // the approval's and one reminder
  });

  it('only the owners of that workshop: not its staff, not another owner, not a deleted account', async () => {
    const { owner, workshopId } = await invisible();
    const [helper, stranger, second] = [await person(), await invisible(), await person()];
    await grantRole(t(), { userId: helper.id, role: 'workshop_staff', workshopId, grantedBy: f.staff });
    await grantRole(t(), { userId: second.id, role: 'workshop_owner', workshopId, grantedBy: f.staff });
    await db
      .update(s.users)
      .set({ status: 'deleted', deletedAt: new Date() })
      .where(eq(s.users.id, second.id));
    expect(await notify(workshopId, later(4))).toBe(true);
    expect(await bells(owner.id)).toHaveLength(2);
    expect(await bells(helper.id)).toEqual([]);
    expect(await bells(second.id)).toEqual([]);
    expect(await bells(stranger.owner.id)).toHaveLength(1);
  });

  it('stops while the workshop is paused, and the open notice asks for nothing then', async () => {
    const { owner, workshopId } = await invisible();
    const w = await view(workshopId);
    await setWorkshopStanding(t(), {
      scope: ALL,
      staffUserId: f.staff,
      workshopId,
      status: 'paused',
      reason: 'Closed for repairs',
      expectedVersion: w.version,
    });
    expect((await bells(owner.id))[0]!.resolvedAt).not.toBeNull();
    expect(await notify(workshopId, later(5))).toBe(false);
  });

  it('the admin switch turns bell and email off; WhatsApp follows its own switch and carries the code only', async () => {
    await db.insert(s.settings).values({ key: 'notifications.workshop_listing_enabled', value: false });
    const quiet = await invisible();
    expect(await bells(quiet.owner.id)).toEqual([]);
    expect(await outbox(quiet.owner.id, 'email', 'workshop_listing_incomplete')).toEqual([]);
    for (const locale of ['en', 'hi'] as const)
      await saveNotificationTemplate(t(), {
        key: 'workshop.listing_incomplete',
        channel: 'whatsapp',
        locale,
        body: 'x {{1}}',
        enabled: true,
        expectedVersion: null,
        staffUserId: f.staff,
      });
    const { owner, code, workshopId } = await invisible();
    const [wa, ...rest] = await outbox(owner.id, 'whatsapp', 'workshop.listing_incomplete');
    expect(rest).toEqual([]);
    expect(wa).toMatchObject({ recipient: owner.phone, locale: 'en', payload: { code } });
    expect(await notify(workshopId, later(1))).toBe(false);
    // Nothing went out for the first one, so its first step is still open: once the switch is on, it is told.
    await db.delete(s.settings).where(eq(s.settings.key, 'notifications.workshop_listing_enabled'));
    expect(await notify(quiet.workshopId, later(1))).toBe(true);
    expect(await bells(quiet.owner.id)).toHaveLength(1);
  });
});

describe('the owner sends the place, staff decide', () => {
  const file = (w: { workshopId: string; owner: { id: string } }) =>
    requestWorkshopChange(t(), {
      workshopIds: [w.workshopId],
      workshopId: w.workshopId,
      userId: w.owner.id,
      change: { kind: 'location', ...PLACE, accuracyM: 8, source: 'gps' },
    });
  const decide = async (id: string, approve: boolean, note: string | null = null) =>
    decideWorkshopChange(t(), {
      scope: ALL,
      changeId: id,
      approve,
      note,
      version: (await listWorkshopChanges(t(), ALL)).find((c) => c.id === id)!.version,
      staffUserId: f.staff,
    });

  it('address, place, hours: each step shows, and the notices stop when the owner has done their part', async () => {
    const w = await invisible();
    const own = { workshopIds: [w.workshopId], workshopId: w.workshopId, userId: w.owner.id };
    await saveWorkshopProfile(t(), {
      ...own,
      edit: { version: (await view(w.workshopId)).version, addressLine: 'Shop 7, Pachpedi Naka' },
    });
    expect((await bells(w.owner.id))[0]!.resolvedAt).toBeNull(); // the place is still missing
    const { id } = await file(w);
    expect((await view(w.workshopId)).listing).toEqual({
      addressMissing: false,
      pinAtPinCentre: true,
      pinWaiting: true,
      hoursConfirmed: false,
    });
    expect((await bells(w.owner.id))[0]!.resolvedAt).not.toBeNull();
    expect(await notify(w.workshopId, later(5))).toBe(false);
    await saveWorkshopProfile(t(), {
      ...own,
      edit: {
        version: (await view(w.workshopId)).version,
        hours: { open: '09:00', close: '21:00', days: [0, 1, 2, 3, 4, 5, 6] },
      },
    });
    expect((await view(w.workshopId)).listing?.hoursConfirmed).toBe(true);
    // Staff heard of it, with the old pin beside the new one.
    expect(await bells(f.staff, 'staff.workshop_change')).toContainEqual(
      expect.objectContaining({ entityId: id, resolvedAt: null, link: '/admin/partners?tab=changes' }),
    );
    // Home counts it for whoever may decide it, in their own cities.
    const home = async (workshopChanges: CityScope | null) =>
      (await adminOverviewCounts(t(), { scopes: { ...NO_QUEUES, workshopChanges }, now: NOON }))
        .workshopChangesPending;
    const all = (await listWorkshopChanges(t(), ALL)).length;
    expect(await home(ALL)).toBe(all);
    expect(await home({ all: false, cityIds: [f.raipur] })).toBe(all);
    expect(await home({ all: false, cityIds: [f.bhilai] })).toBe(0);
    expect(await home(null)).toBeNull();
    const waiting = (await listWorkshopChanges(t(), ALL)).find((c) => c.id === id)!;
    expect(waiting.payload).toMatchObject({ ...PLACE, accuracyM: 8, source: 'gps' });
    expect(waiting.current.lat).toBeCloseTo(21.2514, 4);
  });

  it('approving moves the pin and nothing else; checked and shown are steps of their own; the owner hears once', async () => {
    const w = await invisible();
    const { id } = await file(w);
    await decide(id, true);
    let now = await view(w.workshopId);
    expect(now).toMatchObject({ locationVerified: false, published: false });
    expect(now.lat).toBeCloseTo(PLACE.lat, 5);
    expect(
      (await bells(f.staff, 'staff.workshop_change')).find((b) => b.entityId === id)!.resolvedAt,
    ).not.toBeNull();
    const patch = async (p: { locationVerified?: boolean; published?: boolean }) => {
      await updateWorkshop(t(), {
        scope: ALL,
        approveScope: ALL,
        staffUserId: f.staff,
        workshopId: w.workshopId,
        patch: { version: (await view(w.workshopId)).version, ...p },
      });
      now = await view(w.workshopId);
    };
    await patch({ locationVerified: true });
    expect(now).toMatchObject({ locationVerified: true, published: false });
    expect(await bells(w.owner.id, 'workshop.listed')).toEqual([]);
    await patch({ published: true });
    expect(await bells(w.owner.id, 'workshop.listed')).toHaveLength(1);
    await patch({ published: false });
    await patch({ published: true });
    expect(await bells(w.owner.id, 'workshop.listed')).toHaveLength(1);
    expect(await outbox(w.owner.id, 'email', 'workshop_listed')).toHaveLength(1);
  });

  it('a live workshop that moves its pin stays live', async () => {
    const owner = await person();
    const w = await addWorkshop(db, f);
    await grantRole(t(), { userId: owner.id, role: 'workshop_owner', workshopId: w.id, grantedBy: f.staff });
    const { id } = await file({ workshopId: w.id, owner });
    await decide(id, true);
    expect(await view(w.id)).toMatchObject({ locationVerified: true, published: true });
    expect(await bells(owner.id, 'workshop.listed')).toEqual([]);
  });

  it('turning it down tells the owner why, in the bell, the email and the portal, until a new place is sent', async () => {
    const w = await invisible();
    const { id } = await file(w);
    await decide(id, false, 'The pin lies in the river.');
    expect(await bells(w.owner.id, 'workshop.place_declined')).toHaveLength(1);
    const [mail] = await outbox(w.owner.id, 'email', 'workshop_place_declined');
    expect(mail!.payload).toMatchObject({ reason: 'The pin lies in the river.' });
    const declined = async () => (await getWorkshopProfiles(t(), [w.workshopId]))[0]!.declined;
    expect(await declined()).toBe('The pin lies in the river.');
    await file(w);
    expect(await declined()).toBeNull();
  });

  it('a place outside Chhattisgarh is refused and tells nobody', async () => {
    const w = await invisible();
    await expect(
      requestWorkshopChange(t(), {
        workshopIds: [w.workshopId],
        workshopId: w.workshopId,
        userId: w.owner.id,
        change: { kind: 'location', lat: 28.61, lng: 77.2 },
      }),
    ).rejects.toMatchObject({ code: 'LOCATION_OUTSIDE_REGION' });
    expect((await view(w.workshopId)).listing?.pinWaiting).toBe(false);
  });
});

describe('a location sent on WhatsApp', () => {
  const send = (phone: string, place: { lat: number; lng: number } | null = PLACE) =>
    proposePlaceFromWhatsApp(t(), { phone, place });
  const changesOf = async (workshopId: string) =>
    (await listWorkshopChanges(t(), ALL)).filter((c) => c.workshopId === workshopId);

  it('of the owner of one workshop that is not checked: a change request marked "whatsapp", nothing public', async () => {
    const w = await invisible('hi');
    expect(await send(w.owner.phone)).toEqual({
      result: { kind: 'saved', needsAddress: true },
      locale: 'hi',
    });
    const [c, ...more] = await changesOf(w.workshopId);
    expect(more).toEqual([]);
    expect(c!.payload).toEqual({ ...PLACE, pincode: null, accuracyM: null, source: 'whatsapp' });
    expect(await view(w.workshopId)).toMatchObject({ locationVerified: false, published: false });
    expect((await bells(f.staff, 'staff.workshop_change')).some((b) => b.entityId === c!.id)).toBe(true);
  });

  it('a second one replaces the first, and a decision on the old pin is refused', async () => {
    const w = await invisible();
    await send(w.owner.phone);
    const [old] = await changesOf(w.workshopId);
    await send(w.owner.phone, { lat: 21.24, lng: 81.65 });
    const [now, ...more] = await changesOf(w.workshopId);
    expect(more).toEqual([]);
    expect(now!.payload).toMatchObject({ lat: 21.24 });
    await expect(
      decideWorkshopChange(t(), {
        scope: ALL,
        changeId: old!.id,
        approve: true,
        note: null,
        version: old!.version,
        staffUserId: f.staff,
      }),
    ).rejects.toMatchObject({ code: 'STALE_REQUEST' });
  });

  it('never touches another workshop, and anybody else gets a plain answer and leaves nothing', async () => {
    const before = (await listWorkshopChanges(t(), ALL)).length;
    const [customer, helper, w] = [await person(), await person(), await invisible()];
    await grantRole(t(), {
      userId: helper.id,
      role: 'workshop_staff',
      workshopId: w.workshopId,
      grantedBy: f.staff,
    });
    const unverified = await invisible();
    await db.update(s.users).set({ phoneVerifiedAt: null }).where(eq(s.users.id, unverified.owner.id));
    for (const phone of [customer.phone, helper.phone, unverified.owner.phone, '+919000000001'])
      expect((await send(phone)).result, phone).toEqual({ kind: 'unknown' });

    const two = await invisible();
    const second = await addWorkshop(db, f, { published: false, locationVerified: false });
    await grantRole(t(), {
      userId: two.owner.id,
      role: 'workshop_owner',
      workshopId: second.id,
      grantedBy: f.staff,
    });
    expect((await send(two.owner.phone)).result).toEqual({ kind: 'several' });

    const live = await person();
    const checked = await addWorkshop(db, f);
    await grantRole(t(), {
      userId: live.id,
      role: 'workshop_owner',
      workshopId: checked.id,
      grantedBy: f.staff,
    });
    expect((await send(live.phone)).result).toEqual({ kind: 'verified' });
    expect((await send(w.owner.phone, { lat: 28.61, lng: 77.2 })).result).toEqual({ kind: 'outside' });
    expect((await send(w.owner.phone, null)).result).toEqual({ kind: 'unreadable' });
    expect((await listWorkshopChanges(t(), ALL)).length).toBe(before);
  });
});

it('no coordinate, name or number of an owner stands in an event', async () => {
  const rows = await db.select().from(events).where(like(events.event, 'workshop_change%'));
  expect(rows.length).toBeGreaterThan(0);
  expect(JSON.stringify(rows.map((e) => e.props))).not.toMatch(/21\.2|81\.6|Malik|\+91/);
});
