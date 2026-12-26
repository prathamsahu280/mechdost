/**
 * The invited mechanic whose form is still to fill (founder 2026-12-26; spec 23 § 4a-sexies, spec 10 "Form reminder"):
 * who gets the website pop-up, and who gets the one WhatsApp message. Invented people and numbers only.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { NO_DAILY_LIMIT } from '@mechdost/shared/whatsapp-campaign';
import {
  configureNumberIndex,
  createCampaign,
  grantRole,
  importCampaignList,
  MECHANIC_FORM_EVENT,
  mechanicFormVerdict,
  mechanicNudgeFor,
  recordMechanicNudgeShown,
  runMechanicFormReminder,
  saveWhatsAppTemplateStatuses,
  setMarketingOff,
  submitMechanicApplication,
  syncRbacCatalogue,
  type CampaignHealth,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, TEST_KEYRING, type TestDb } from '../src/testing';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let owner = '';
let listKey = '';
let n = 0;
const t = () => db as unknown as Tx;

const HOUR = 3_600_000;
/** 12:00 IST. */
const NOON = new Date('2026-12-28T12:00:00+05:30');
const GREEN: CampaignHealth = { quality: 0, tierLimit: NO_DAILY_LIMIT };
const run = (now = NOON, health: CampaignHealth | null = GREEN) =>
  runMechanicFormReminder(t(), { now, health: () => Promise.resolve(health) });

async function switchReminder(on: boolean) {
  await db.delete(s.settings).where(eq(s.settings.key, 'notifications.mechanic_form_reminder'));
  if (on) await db.insert(s.settings).values({ key: 'notifications.mechanic_form_reminder', value: true });
}

/** An account on the invite list, `ageHours` old at noon. */
async function invited(ageHours = 24, opts: { listed?: boolean; verified?: boolean } = {}) {
  n += 1;
  const phone = `+9198400${String(n).padStart(5, '0')}`;
  if (opts.listed !== false)
    await importCampaignList(t(), { key: listKey, phones: [phone], staffUserId: owner, dryRun: false });
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `form-${String(n)}`,
      phone,
      phoneVerifiedAt: opts.verified === false ? null : NOON,
      createdAt: new Date(NOON.getTime() - ageHours * HOUR),
    })
    .returning({ id: s.users.id });
  return { userId: u!.id, phone };
}

const sentTo = async (phone: string) =>
  db.select().from(s.notificationOutbox).where(eq(s.notificationOutbox.recipient, phone));

const apply = (userId: string) =>
  submitMechanicApplication(t(), {
    userId,
    name: 'Test Mistri',
    pincode: '492001',
    specialities: ['two_wheeler', 'engine'],
    yearsClaimed: 4,
    serviceRadiusKm: 5,
  });

beforeAll(async () => {
  configureNumberIndex(TEST_KEYRING);
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  const [city] = await db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  await db.insert(s.pincodes).values({
    pincode: '492001',
    stateId: state!.id,
    cityId: city!.id,
    centroid: { lng: 81.64, lat: 21.227 },
  });
  const [u] = await db.insert(s.users).values({ firebaseUid: 'form-owner' }).returning();
  owner = u!.id;
  const campaign = await createCampaign(t(), {
    input: {
      title: 'Invite to mechanics',
      template: 'outreach.mechanic_invite',
      templateValues: {},
      audience: 'imported_list',
      consentBasis: 'number_given_to_us',
      consentNote: 'They gave them to us.',
      language: 'hi',
      batchSize: 150,
      windowFromHour: 10,
      windowToHour: 19,
      skipDates: [],
    },
    staffUserId: owner,
  });
  listKey = campaign.key;
});
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  await saveWhatsAppTemplateStatuses(t(), { [MECHANIC_FORM_EVENT]: { hi: 'approved' } });
  await switchReminder(true);
  // Every test starts with nobody waiting: earlier people are made older than the window.
  await db.update(s.users).set({ createdAt: new Date(NOON.getTime() - 90 * 24 * HOUR) });
  await db.delete(s.notificationOutbox);
});

describe('who gets the website pop-up', () => {
  it('only a listed, verified number with no application; never staff, never off the list', async () => {
    const yes = await invited();
    expect(await mechanicNudgeFor(t(), yes, NOON)).toBe('mechanic_form');
    expect(await mechanicNudgeFor(t(), await invited(24, { listed: false }), NOON)).toBeNull();
    expect(await mechanicNudgeFor(t(), await invited(24, { verified: false }), NOON)).toBeNull();
    const staff = await invited();
    await grantRole(t(), { userId: staff.userId, role: 'super_admin', cityId: null, grantedBy: null });
    expect(await mechanicNudgeFor(t(), staff, NOON)).toBeNull();
  });

  it('an application of any status ends it', async () => {
    for (const status of ['new', 'in_review', 'approved', 'rejected'] as const) {
      const p = await invited();
      const { code } = await apply(p.userId);
      await db.update(s.partnerApplications).set({ status }).where(eq(s.partnerApplications.code, code));
      expect([status, await mechanicNudgeFor(t(), p, NOON)]).toEqual([status, null]);
    }
  });

  it('three showings, three days apart, then never', async () => {
    const p = await invited();
    const day = (d: number) => new Date(NOON.getTime() + d * 24 * HOUR);
    expect(await recordMechanicNudgeShown(t(), p, 'mechanic_form', day(0))).toBe(true);
    expect(await mechanicNudgeFor(t(), p, day(2.9))).toBeNull();
    expect(await recordMechanicNudgeShown(t(), p, 'mechanic_form', day(3))).toBe(true);
    expect(await recordMechanicNudgeShown(t(), p, 'mechanic_form', day(6))).toBe(true);
    expect(await mechanicNudgeFor(t(), p, day(30))).toBeNull();
  });
});

describe('the one WhatsApp reminder', () => {
  it('is off until switched on', async () => {
    await switchReminder(false);
    const p = await invited();
    expect(await run()).toEqual({ queued: 0, held: 'off' });
    expect(await sentTo(p.phone)).toHaveLength(0);
  });

  it('goes once ever, between 9 AM and 9 PM, to accounts 3 hours to 7 days old', async () => {
    const [young, ok, edgeNew, edgeOld, old] = [
      await invited(2.9),
      await invited(24),
      await invited(3),
      await invited(7 * 24),
      await invited(7 * 24 + 0.1),
    ];
    const early = new Date('2026-12-28T08:59:00+05:30');
    const late = new Date('2026-12-28T21:00:00+05:30');
    expect((await run(early)).held).toBe('outside_hours');
    expect((await run(late)).held).toBe('outside_hours');
    expect(await run()).toEqual({ queued: 3, held: null });
    for (const p of [ok, edgeNew, edgeOld]) expect(await sentTo(p.phone)).toHaveLength(1);
    for (const p of [young, old]) expect(await sentTo(p.phone)).toHaveLength(0);
    // Again, and even after the outbox row is gone, the number never gets a second one.
    expect(await run()).toEqual({ queued: 0, held: null });
    await db.delete(s.notificationOutbox);
    expect(await run()).toEqual({ queued: 0, held: null });
  });

  it('waits a day after a follow-up of the assistant to the same number', async () => {
    await switchReminder(true);
    const person = await invited();
    const [thread] = await db
      .insert(s.whatsappAiThreads)
      .values({ phone: person.phone, lastInboundAt: new Date(NOON.getTime() - 3 * HOUR) })
      .returning({ id: s.whatsappAiThreads.id });
    await db.insert(s.waFollowUps).values({
      threadId: thread!.id,
      phone: person.phone,
      cycleAt: new Date(NOON.getTime() - 3 * HOUR),
      number: 1,
      status: 'sent',
      claimedAt: new Date(NOON.getTime() - HOUR),
      sentAt: new Date(NOON.getTime() - HOUR),
    });
    await run();
    expect(await sentTo(person.phone)).toEqual([]);
    await run(new Date(NOON.getTime() + 24 * HOUR));
    expect(await sentTo(person.phone)).toHaveLength(1);
  });

  it('never after STOP or marketing off, and not to someone who applied', async () => {
    const stopped = await invited();
    await setMarketingOff(t(), stopped.phone, NOON);
    const applied = await invited();
    await apply(applied.userId);
    expect((await run()).queued).toBe(0);
    expect(await sentTo(stopped.phone)).toHaveLength(0);
  });

  it('waits for Meta, a green number and room under the daily limit', async () => {
    const p = await invited();
    expect((await run(NOON, null)).held).toBe('meta_silent');
    expect((await run(NOON, { quality: 1, tierLimit: NO_DAILY_LIMIT })).held).toBe('quality_drop');
    expect((await run(NOON, { quality: 0, tierLimit: 0 })).held).toBe('daily_limit');
    expect(await sentTo(p.phone)).toHaveLength(0);
    expect((await run()).queued).toBe(1);
  });

  it('a refusal about us in the last day holds everything', async () => {
    const first = await invited();
    await run();
    await db
      .update(s.notificationOutbox)
      .set({ status: 'failed', lastError: 'meta_131048', createdAt: new Date(NOON.getTime() - HOUR) })
      .where(eq(s.notificationOutbox.recipient, first.phone));
    await invited();
    expect((await run()).held).toBe('meta_refused');
  });

  it('asks again right before sending: applied in between, switched off, late at night', async () => {
    const p = await invited();
    await run();
    const [row] = await sentTo(p.phone);
    expect(await mechanicFormVerdict(t(), row!, NOON)).toEqual({ kind: 'send' });
    expect(await mechanicFormVerdict(t(), row!, new Date('2026-12-28T22:00:00+05:30'))).toEqual({
      kind: 'later',
    });
    await apply(p.userId);
    expect(await mechanicFormVerdict(t(), row!, NOON)).toEqual({ kind: 'skip', code: 'reminder_not_needed' });
    await switchReminder(false);
    expect(await mechanicFormVerdict(t(), row!, NOON)).toEqual({ kind: 'skip', code: 'reminder_off' });
  });
});
