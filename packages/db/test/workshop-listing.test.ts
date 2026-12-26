/**
 * From "approved, but nobody can see it" to live (founder 2026-12-25; specs 07 and 10): who is told what and when, what the
 * owner and staff each do, and that one owner never touches another workshop. The start is the state of the two real
 * workshops: approved from an application without an address and without a place on the map.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listingStage } from '@mechdost/shared/workshop-listing';
import { and, asc, eq, inArray, like, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import {
  approveWorkshopApplication,
  decideWorkshopChange,
  getAdminWorkshop,
  getWorkshopProfiles,
  grantRole,
  isWorkshopPlaceMessage,
  listingStepDue,
  listWorkshopChanges,
  notifyListingIncomplete,
  proposePlaceFromWhatsApp,
  requestWorkshopChange,
  runWorkshopListingSweep,
  saveNotificationTemplate,
  saveWhatsAppTemplateStatuses,
  saveWorkshopProfile,
  setWorkshopStanding,
  submitWorkshopApplication,
  syncRbacCatalogue,
  updateWorkshop,
  type Tx,
} from '../src/repo';
import { events } from '../src/repo/events';
import { rowsOf } from '../src/repo/sql-rows';
import { OWNER_HAS_TO_ACT, STAFF_HAVE_TO_FINISH } from '../src/repo/workshop-listing';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
const ALL = { all: true } as const;
const DAY = 86_400_000;
/** Noon in India today: an approval in these tests is written at the real time, so a fixed date would drift away from it. */
const IST = 330 * 60_000;
const NOON = new Date(Math.floor((Date.now() + IST) / DAY) * DAY - IST + DAY / 2);
const later = (days: number) => new Date(NOON.getTime() + days * DAY);
const PLACE = { lat: 21.2335, lng: 81.6612 };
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
  db.transaction((tx) => notifyListingIncomplete(tx, { workshopId, now }));
const sweep = (now: Date) => runWorkshopListingSweep(t(), { now });
const SWITCH = 'notifications.workshop_listing_enabled';
const switchTo = async (value: boolean) => {
  await db.delete(s.settings).where(eq(s.settings.key, SWITCH));
  await db.insert(s.settings).values({ key: SWITCH, value });
};
const whatsAppOn = async (enabled = true) => {
  for (const locale of ['en', 'hi'] as const) {
    const [row] = await db
      .select({ version: s.notificationTemplates.version })
      .from(s.notificationTemplates)
      .where(
        and(
          eq(s.notificationTemplates.key, 'workshop.listing_incomplete'),
          eq(s.notificationTemplates.channel, 'whatsapp'),
          eq(s.notificationTemplates.locale, locale),
        ),
      );
    await saveNotificationTemplate(t(), {
      key: 'workshop.listing_incomplete',
      channel: 'whatsapp',
      locale,
      body: 'x {{1}}',
      enabled,
      expectedVersion: row?.version ?? null,
      staffUserId: f.staff,
    });
  }
};
/** A workshop as staff add one by hand, in the state of the two real ones, with its owner's account. */
async function placeholder(over: Parameters<typeof addWorkshop>[2] = {}, language: 'en' | 'hi' = 'en') {
  const owner = await person(language);
  const w = await addWorkshop(db, f, {
    addressLine: 'PIN 492001',
    published: false,
    locationVerified: false,
    ...over,
  });
  await grantRole(t(), { userId: owner.id, role: 'workshop_owner', workshopId: w.id, grantedBy: f.staff });
  return { owner, workshopId: w.id };
}
const stage = async (id: string) => {
  const w = await view(id);
  return listingStage({ ...w, ...w.listing! });
};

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

describe('the owner is told, once staff have switched it on', () => {
  beforeAll(() => switchTo(true));

  it('with the approval, once: bell and email, in their language, with the link to the block', async () => {
    const { owner, workshopId } = await invisible('hi');
    const [bell, ...more] = await bells(owner.id);
    expect(more).toEqual([]);
    expect(bell).toMatchObject({ link: '/hi/partner/workshop?listing=finish', priority: 'action' });
    expect(bell!.title).toBe('ग्राहक अभी आपकी वर्कशॉप नहीं देख सकते');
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
    await sweep(new Date('2026-12-25T18:00:00Z')); // half past eleven at night in India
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
      await sweep(later(day));
      expect(await counts(), `day ${String(day)}`).toEqual([each, each]);
    }
    const audit = await db
      .select()
      .from(s.auditLog)
      .where(and(inArray(s.auditLog.entityId, ids), eq(s.auditLog.action, 'workshop.listing_notice')));
    expect(audit).toHaveLength(6);
  });

  it('a repeated pass says it once, and the row is locked while it decides', async () => {
    const { owner, workshopId } = await invisible();
    await Promise.all([notify(workshopId, later(4)), notify(workshopId, later(4))]);
    expect(await bells(owner.id)).toHaveLength(2); // the approval's and one reminder
    // The test database has one connection, so two workers cannot meet here. What keeps them apart is asserted as SQL.
    const asked: string[] = [];
    const loud = drizzle(client, { casing: 'snake_case', logger: { logQuery: (q) => void asked.push(q) } });
    await notifyListingIncomplete(loud, { workshopId, now: later(4) });
    expect(asked[0]).toMatch(/from "workshops" where .* for update$/);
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

  it('each channel has its own switch and its own three steps', async () => {
    await switchTo(false);
    const quiet = await invisible();
    expect(await bells(quiet.owner.id)).toEqual([]);
    expect(await outbox(quiet.owner.id, 'email', 'workshop_listing_incomplete')).toEqual([]);
    // Bell and email first, all three; WhatsApp only on day 11: it starts at its own beginning.
    await switchTo(true);
    for (const day of [0, 3, 10]) expect(await notify(quiet.workshopId, later(day)), String(day)).toBe(true);
    expect(await notify(quiet.workshopId, later(11))).toBe(false);
    await whatsAppOn();
    const chats = () => outbox(quiet.owner.id, 'whatsapp', 'workshop.listing_incomplete');
    for (const [day, count] of [
      [11, 1],
      [12, 1],
      [14, 2],
      [21, 3],
      [40, 3],
    ] as const) {
      await notify(quiet.workshopId, later(day));
      expect(await chats(), `day ${String(day)}`).toHaveLength(count);
    }
    expect(await bells(quiet.owner.id)).toHaveLength(3);
    expect((await chats())[0]).toMatchObject({
      recipient: quiet.owner.phone,
      locale: 'en',
      payload: { code: quiet.code },
    });
    // WhatsApp alone.
    await switchTo(false);
    const { owner } = await invisible();
    expect(await outbox(owner.id, 'whatsapp', 'workshop.listing_incomplete')).toHaveLength(1);
    expect(await bells(owner.id)).toEqual([]);
    await switchTo(true);
  });

  it('WhatsApp stays silent after STOP NOTIFICATIONS and while Meta has not approved the template; no step is spent', async () => {
    const chats = (id: string) => outbox(id, 'whatsapp', 'workshop.listing_incomplete');
    await switchTo(false);
    await whatsAppOn(false); // approved first, switched on afterwards
    const [stopped, waiting] = [await invisible(), await invisible()];
    await whatsAppOn();
    await db.insert(s.notificationPreferences).values({
      userId: stopped.owner.id,
      channel: 'whatsapp',
      category: 'transactional',
      enabled: false,
    });
    expect(await notify(stopped.workshopId, later(1))).toBe(false);
    expect(await chats(stopped.owner.id)).toEqual([]);

    await saveWhatsAppTemplateStatuses(t(), {
      'workshop.listing_incomplete': { en: 'pending', hi: 'rejected' },
    });
    expect(await notify(waiting.workshopId, later(1))).toBe(false);
    expect(await chats(waiting.owner.id)).toEqual([]);
    expect(await sweep(later(1))).toMatchObject({ waiting: 0 });
    await db.delete(s.settings).where(eq(s.settings.key, 'notifications.whatsapp_template_status'));
    expect(await notify(waiting.workshopId, later(1))).toBe(true);
    expect(await chats(waiting.owner.id)).toHaveLength(1);
    await whatsAppOn(false);
    await switchTo(true);
  });

  it('finished workshops never fill the pass, and one that fails does not stop the others', async () => {
    const [done, broken, next] = [await placeholder(), await placeholder(), await placeholder()];
    for (const day of [0, 3, 10]) await notify(done.workshopId, later(day));
    // A name that breaks the message: the queue refuses the row, only this workshop's transaction fails.
    await db.execute(sql`create function pg_temp.refuse() returns trigger language plpgsql as $$
      begin if new.user_id = '${sql.raw(broken.owner.id)}'::uuid then raise exception 'boom'; end if; return new; end $$`);
    await db.execute(
      sql`create trigger refuse_one before insert on notifications for each row execute function pg_temp.refuse()`,
    );
    const errors: unknown[] = [];
    const r = await runWorkshopListingSweep(t(), { now: later(20), onError: (e) => void errors.push(e) });
    await db.execute(sql`drop trigger refuse_one on notifications`);
    expect(r.failed).toBe(1);
    expect(errors).toHaveLength(1);
    expect(await bells(next.owner.id)).toHaveLength(1);
    expect(await bells(done.owner.id)).toHaveLength(3);
    expect(await bells(broken.owner.id)).toEqual([]);
    expect((await sweep(later(20))).sent).toBe(1); // the one that failed gets its first
  });

  it('the email names our chat by its link; without one it names the page that has both ways', async () => {
    const body = async (chatLink: string | null, language: 'en' | 'hi') => {
      const w = await placeholder({}, language);
      await db.transaction((tx) =>
        notifyListingIncomplete(tx, { workshopId: w.workshopId, now: later(0), chatLink }),
      );
      const [mail] = await outbox(w.owner.id, 'email', 'workshop_listing_incomplete');
      return (mail!.payload as { chat?: string }).chat;
    };
    expect(await body('https://wa.me/919800000000', 'en')).toBe('https://wa.me/919800000000');
    expect(await body(null, 'en')).toBe('https://mechdost.com/partner/workshop?listing=finish');
    expect(await body(null, 'hi')).toBe('https://mechdost.com/hi/partner/workshop?listing=finish');
  });
});

describe('what counts as a placeholder', () => {
  beforeAll(() => switchTo(false));

  it('staff correct only the PIN code: the address and the pin are still placeholders', async () => {
    const { workshopId } = await placeholder();
    await updateWorkshop(t(), {
      scope: ALL,
      approveScope: ALL,
      staffUserId: f.staff,
      workshopId,
      patch: { version: (await view(workshopId)).version, pincode: '492004' },
    });
    expect((await view(workshopId)).listing).toMatchObject({ addressMissing: true, pinAtPinCentre: true });
    expect(await stage(workshopId)).toBe('owner');
  });

  it('a workshop that really stands 20 m from the centre: once its place was approved, staff go on', async () => {
    const near = { lat: 21.2514 + 0.00015, lng: 81.6296 };
    const { owner, workshopId } = await placeholder({ addressLine: 'Shop 7, Main Road' });
    expect(await stage(workshopId)).toBe('owner');
    await proposePlaceFromWhatsApp(t(), { phone: owner.phone, place: near, sentAt: new Date() });
    const [c] = (await listWorkshopChanges(t(), ALL)).filter((x) => x.workshopId === workshopId);
    await decideWorkshopChange(t(), {
      scope: ALL,
      changeId: c!.id,
      approve: true,
      note: null,
      version: c!.version,
      staffUserId: f.staff,
    });
    expect(await stage(workshopId)).toBe('check');
  });

  it('nor is a pin the application carried, or one staff typed, a placeholder, wherever it lies', async () => {
    const near = { lat: 21.2514, lng: 81.6296 };
    const applied = await person();
    const { code } = await submitWorkshopApplication(t(), {
      userId: applied.id,
      name: 'Raju Sahu',
      business: 'Centre Works',
      pincode: '492001',
      addressLine: 'Shop 7, Main Road',
      location: { ...near, accuracyM: 9, source: 'gps' },
      applicantRole: 'owner',
      vehicles: ['2W'],
      details: 'Two-wheeler service and repair, twelve years.',
      labourPromise: true,
      consent: true,
    });
    const a = await approveWorkshopApplication(t(), {
      scope: ALL,
      code,
      expectedVersion: 1,
      staffUserId: f.staff,
    });
    expect(await stage(a.workshopId)).toBe('check');
    const typed = await placeholder({ addressLine: 'Shop 9, Main Road' });
    await updateWorkshop(t(), {
      scope: ALL,
      approveScope: ALL,
      staffUserId: f.staff,
      workshopId: typed.workshopId,
      patch: { version: (await view(typed.workshopId)).version, ...near },
    });
    expect(await stage(typed.workshopId)).toBe('check');
  });

  it('an application may give only one of the two: the other is asked for', async () => {
    const apply = async (given: {
      addressLine?: string;
      location?: { lat: number; lng: number; accuracyM: number; source: 'pin' };
    }) => {
      const who = await person();
      const { code } = await submitWorkshopApplication(t(), {
        userId: who.id,
        name: 'Raju Sahu',
        business: 'Half Works',
        pincode: '492001',
        ...given,
        applicantRole: 'owner',
        vehicles: ['2W'],
        details: 'Two-wheeler service and repair, twelve years.',
        labourPromise: true,
        consent: true,
      });
      const [row] = await db
        .select({ accuracy: s.partnerApplications.locationAccuracyM })
        .from(s.partnerApplications)
        .where(eq(s.partnerApplications.code, code));
      const { workshopId } = await approveWorkshopApplication(t(), {
        scope: ALL,
        code,
        expectedVersion: 1,
        staffUserId: f.staff,
      });
      return { ...(await view(workshopId)).listing, accuracy: row!.accuracy };
    };
    expect(await apply({ addressLine: 'Shop 7, Main Road' })).toMatchObject({
      addressMissing: false,
      pinAtPinCentre: true,
    });
    // Set by hand: the form's "10 m" is a guess and is not kept.
    expect(await apply({ location: { ...PLACE, accuracyM: 10, source: 'pin' } })).toMatchObject({
      addressMissing: true,
      pinAtPinCentre: false,
      accuracy: null,
    });
  });

  it('the count on Home and the list for the worker follow the same rule as the screens, for every workshop there is', async () => {
    await addWorkshop(db, f); // one customers see
    const all = rowsOf<{ id: string; owner: boolean; staff: boolean }>(
      await db.execute(
        sql`select w.id, ${OWNER_HAS_TO_ACT} as owner, ${STAFF_HAVE_TO_FINISH} as staff from workshops w`,
      ),
    );
    expect(all.length).toBeGreaterThan(20);
    const seen = new Set<string>();
    for (const row of all) {
      const at = await stage(row.id);
      seen.add(at);
      expect({ id: row.id, owner: row.owner, staff: row.staff }).toEqual({
        id: row.id,
        owner: at === 'owner',
        staff: at === 'check' || at === 'publish',
      });
    }
    expect([...seen]).toEqual(expect.arrayContaining(['owner', 'check', 'live']));
  });
});

describe('the owner sends the place, staff decide', () => {
  beforeAll(() => switchTo(true));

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
      expect.objectContaining({
        entityId: id,
        resolvedAt: null,
        link: `/admin/partners?tab=changes&open=${id}`,
      }),
    );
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

  it("a pin set by hand carries no accuracy, whatever the form sent; a phone's own is kept", async () => {
    const seen = async (source: 'pin' | 'search' | 'gps', accuracyM: number) => {
      const w = await invisible();
      const { id } = await requestWorkshopChange(t(), {
        workshopIds: [w.workshopId],
        workshopId: w.workshopId,
        userId: w.owner.id,
        change: { kind: 'location', ...PLACE, accuracyM, source },
      });
      const c = (await listWorkshopChanges(t(), ALL)).find((x) => x.id === id)!;
      return (c.payload as { accuracyM: number | null }).accuracyM;
    };
    expect(await seen('pin', 10)).toBeNull();
    expect(await seen('search', 100)).toBeNull();
    expect(await seen('gps', 8)).toBe(8);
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
  let clock = Date.parse('2026-12-26T06:00:00Z');
  /** One message; each one a minute after the last, unless the test says when it was sent. */
  const send = (
    phone: string,
    place: { lat: number; lng: number } | null = PLACE,
    sentAt = new Date((clock += 60_000)),
  ) => proposePlaceFromWhatsApp(t(), { phone, place, sentAt });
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
    expect(c!.payload).toEqual({
      ...PLACE,
      pincode: null,
      accuracyM: null,
      source: 'whatsapp',
      sentAt: new Date(clock).toISOString(),
    });
    expect(c!.live).toBe(false);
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
    // Both leave a trace: who, when, and that the second took the place of the first.
    const trace = await db
      .select({ after: s.auditLog.after })
      .from(s.auditLog)
      .where(and(eq(s.auditLog.entityId, w.workshopId), eq(s.auditLog.action, 'workshop.change_requested')))
      .orderBy(asc(s.auditLog.createdAt));
    expect(trace.map((x) => x.after)).toEqual([
      { kind: 'location', via: 'whatsapp' },
      { kind: 'location', via: 'whatsapp', replaced: true },
    ]);
    const told = await db.select().from(events).where(eq(events.event, 'workshop_change_requested'));
    expect(told.filter((e) => (e.props as { workshopId: string }).workshopId === w.workshopId)).toHaveLength(
      2,
    );
  });

  it('keeps the PIN code of a request from the website that it replaces', async () => {
    const w = await invisible();
    await requestWorkshopChange(t(), {
      workshopIds: [w.workshopId],
      workshopId: w.workshopId,
      userId: w.owner.id,
      change: { kind: 'location', lat: 21.24, lng: 81.64, pincode: '492004', accuracyM: 5, source: 'gps' },
    });
    await send(w.owner.phone, PLACE, new Date(Date.now() + 60_000));
    expect((await changesOf(w.workshopId))[0]!.payload).toMatchObject({
      ...PLACE,
      pincode: '492004',
      accuracyM: null,
      source: 'whatsapp',
    });
  });

  it('an old message that comes late changes nothing, also after staff decided the newer one', async () => {
    const w = await invisible();
    const [sent, earlier] = [new Date('2027-01-05T06:00:00Z'), new Date('2027-01-05T05:59:00Z')];
    await send(w.owner.phone, PLACE, sent);
    expect((await send(w.owner.phone, { lat: 21.3, lng: 81.7 }, earlier)).result).toEqual({ kind: 'older' });
    const [c] = await changesOf(w.workshopId);
    expect(c!.payload).toMatchObject(PLACE);
    await decideWorkshopChange(t(), {
      scope: ALL,
      changeId: c!.id,
      approve: false,
      note: 'This is another street.',
      version: c!.version,
      staffUserId: f.staff,
    });
    expect((await send(w.owner.phone, { lat: 21.3, lng: 81.7 }, earlier)).result).toEqual({ kind: 'older' });
    expect(await changesOf(w.workshopId)).toEqual([]);
    const later1 = new Date('2027-01-05T07:00:00Z');
    expect((await send(w.owner.phone, { lat: 21.25, lng: 81.66 }, later1)).result.kind).toBe('saved');
  });

  it('two at the same moment: one request, the last one written, and both are told the truth', async () => {
    const w = await invisible();
    const at = new Date('2027-01-06T06:00:00Z');
    const both = await Promise.all([
      send(w.owner.phone, { lat: 21.24, lng: 81.64 }, at),
      send(w.owner.phone, { lat: 21.25, lng: 81.65 }, at),
    ]);
    expect(both.map((r) => r.result.kind)).toEqual(['saved', 'saved']);
    const mine = await changesOf(w.workshopId);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.payload).toMatchObject({ lat: 21.25 });
  });

  it('the website files one in the same moment: ours replaces it, it is never "received" and thrown away', async () => {
    const w = await invisible();
    // The moment between "nothing waits" and our insert: the first update finds nothing, then the portal is quicker.
    let raced = false;
    const db2 = new Proxy<Tx>(db, {
      get(target, key) {
        const v = Reflect.get(target, key) as unknown;
        if (key === 'transaction' && !raced)
          return async (...a: unknown[]) => {
            raced = true;
            await requestWorkshopChange(t(), {
              workshopIds: [w.workshopId],
              workshopId: w.workshopId,
              userId: w.owner.id,
              change: { kind: 'location', lat: 21.27, lng: 81.67 },
            });
            return (target.transaction as (...x: unknown[]) => unknown)(...a);
          };
        return typeof v === 'function' ? (v as (...x: unknown[]) => unknown).bind(target) : v;
      },
    });
    const r = await proposePlaceFromWhatsApp(db2, {
      phone: w.owner.phone,
      place: PLACE,
      sentAt: new Date('2027-02-01T06:00:00Z'),
    });
    expect(raced).toBe(true);
    expect(r.result.kind).toBe('saved');
    const mine = await changesOf(w.workshopId);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.payload).toMatchObject({ ...PLACE, source: 'whatsapp' });
  });

  it('a paused or suspended workshop takes none, and its owner is told that it is stopped', async () => {
    for (const status of ['paused', 'suspended'] as const) {
      const w = await invisible();
      await setWorkshopStanding(t(), {
        scope: ALL,
        staffUserId: f.staff,
        workshopId: w.workshopId,
        status,
        reason: 'Closed for repairs',
        expectedVersion: (await view(w.workshopId)).version,
      });
      expect((await send(w.owner.phone)).result, status).toEqual({ kind: 'stopped' });
      expect(await changesOf(w.workshopId)).toEqual([]);
    }
  });

  it('latitude and longitude the wrong way round are refused, like a place in another state', async () => {
    const w = await invisible();
    for (const place of [
      { lat: PLACE.lng, lng: PLACE.lat },
      { lat: 19.07, lng: 72.87 },
    ])
      expect((await send(w.owner.phone, place)).result).toEqual({ kind: 'outside' });
    expect(await changesOf(w.workshopId)).toEqual([]);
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
    expect((await send(live.phone)).result).toEqual({ kind: 'live' });
    const almost = await placeholder({ addressLine: 'Shop 7', locationVerified: true });
    expect((await send(almost.owner.phone)).result).toEqual({ kind: 'checked' });
    expect((await send(w.owner.phone, { lat: 28.61, lng: 77.2 })).result).toEqual({ kind: 'outside' });
    expect((await send(w.owner.phone, null)).result).toEqual({ kind: 'unreadable' });
    expect((await listWorkshopChanges(t(), ALL)).length).toBe(before);
  });
});

describe('whose message a location is', () => {
  const ours = (phone: string) => isWorkshopPlaceMessage(t(), phone);
  const ticket = (over: Partial<typeof s.supportTickets.$inferInsert>) =>
    db.insert(s.supportTickets).values({
      code: `REQ-RPR-2026-L${String((n += 1)).padStart(5, '0')}`,
      kind: 'other',
      slaAckDue: new Date(),
      slaResolveDue: new Date(),
      status: 'awaiting_customer',
      ...over,
    } as typeof s.supportTickets.$inferInsert);

  it('the owner of a workshop without a checked place: always about the workshop, also with an open ticket', async () => {
    const w = await invisible();
    await ticket({ userId: w.owner.id });
    expect(await ours(w.owner.phone)).toBe(true);
  });

  it('anybody else with an open ticket or a conversation with staff: it belongs to the person who answers them', async () => {
    const [customer, checked, quiet, chatting] = [
      await person(),
      await placeholder({ locationVerified: true }),
      await person(),
      '+919000000771',
    ];
    await ticket({ userId: customer.id });
    await ticket({ userId: checked.owner.id });
    await ticket({ userId: quiet.id, status: 'closed' });
    await db
      .insert(s.whatsappAiThreads)
      .values({ phone: chatting, lastInboundAt: new Date(), pausedUntil: new Date(Date.now() + 3_600_000) });
    expect(await ours(customer.phone)).toBe(false);
    expect(await ours(checked.owner.phone)).toBe(false);
    expect(await ours(chatting)).toBe(false);
    // Nobody is listening there: the plain answer.
    expect(await ours(quiet.phone)).toBe(true);
    expect(await ours('+919000000772')).toBe(true);
  });
});

it('no coordinate, name or number of an owner stands in an event', async () => {
  const rows = await db.select().from(events).where(like(events.event, 'workshop_change%'));
  expect(rows.length).toBeGreaterThan(0);
  expect(JSON.stringify(rows.map((e) => e.props))).not.toMatch(/21\.2|81\.6|Malik|\+91/);
});
