/**
 * The daily garage reminder sweep (design 2026-11-29): rules only; sent once per step (unique dedupe key), at most
 * one message per vehicle per week except on a paper's expiry day, only through the channels the owner opted in to, never
 * for a snoozed or ticked-off reminder, in the owner's language, resumable and not run twice a day.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { istDateString } from '@mechdost/shared/time';
import {
  actOnReminder,
  createPaper,
  createVehicle,
  putReminderPrefs,
  runGarageReminderSweep,
  saveNotificationTemplate,
  type Tx,
} from '../src/repo';
import { loadGaragePartsSeed, seedGarageParts } from '../src/garage-parts-seed';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const TODAY = istDateString(new Date());
const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
let n = 0;

/** A user who switched reminders on (in the app, push, email); `optIn: false` leaves the choice unmade (nothing is sent). */
async function freshUser(language = 'en', withEmail = false, optIn = true): Promise<string> {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `gr-${String(n)}`,
      phone: `+9198777000${String(n).padStart(2, '0')}`,
      language,
      ...(withEmail ? { email: `gr-${String(n)}@example.com`, emailVerifiedAt: new Date() } : {}),
    })
    .returning();
  if (optIn)
    await putReminderPrefs(t(), u!.id, { channels: ['in_app', 'push', 'email'], leadDaysOverride: null });
  return u!.id;
}
const vehicleOf = (userId: string) =>
  createVehicle(t(), userId, {
    type: '2W',
    fuel: 'petrol',
    make: 'Hero',
    model: 'Splendor',
    variant: null,
    year: 2023,
    registration: null,
    odometerKm: 14_000,
  });
const paper = (kind: 'insurance_tp' | 'puc' | 'rc', days: number) => ({
  kind,
  validUntil: addDays(TODAY, days),
  issuer: null,
  last4: null,
  insuredValuePaise: null,
  ncbPercent: null,
  premiumPaise: null,
  notNeeded: false,
});
const sweep = () => runGarageReminderSweep(t(), { fromHourIst: 0, batch: 50 });
const resetDay = () => db.delete(s.settings).where(eq(s.settings.key, 'garage.reminders_sweep'));
const noticesOf = (userId: string) =>
  db
    .select()
    .from(s.notifications)
    .where(and(eq(s.notifications.userId, userId), eq(s.notifications.kind, 'garage.paper_due')));

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedServiceFixture(db);
  await seedGarageParts(t(), loadGaragePartsSeed());
});
afterAll(async () => {
  await client.close();
});

describe('garage reminder sweep', () => {
  it('sends nothing to an owner who never switched a channel on (simulation B6: off by default, as the screen says)', async () => {
    const u = await freshUser('en', true, false);
    const v = await vehicleOf(u);
    await createPaper(t(), u, v.id, paper('puc', 3), TODAY);
    await resetDay();
    await sweep();
    const notes = await db.select().from(s.notifications).where(eq(s.notifications.userId, u));
    expect(notes).toHaveLength(0);
  });

  it('sends a due paper once, in the owner language, and never again for the same step', async () => {
    const u = await freshUser('hi');
    const v = await vehicleOf(u);
    await createPaper(t(), u, v.id, paper('insurance_tp', 5), TODAY);
    await resetDay();
    const first = await sweep();
    expect(first).toMatchObject({ sent: 1, finished: true });
    const rows = await noticesOf(u);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.title).toMatch(/[ऀ-ॿ]/);
    expect(rows[0]?.body).toContain('Hero Splendor');
    expect(rows[0]?.link).toContain(`/account/garage?vehicle=${v.id}`);
    // Same day again: not run twice. After clearing the day marker the dedupe key still blocks a resend.
    expect(await sweep()).toMatchObject({ skipped: 'done_today' });
    await resetDay();
    const again = await sweep();
    expect(again.sent).toBe(0);
    expect(await noticesOf(u)).toHaveLength(1);
    expect(await db.$count(s.garageReminderSends, eq(s.garageReminderSends.vehicleId, v.id))).toBe(1);
  });

  it('keeps to one message per vehicle per week, but an expired paper always goes out', async () => {
    const u = await freshUser();
    const v = await vehicleOf(u);
    await createPaper(t(), u, v.id, paper('insurance_tp', 20), TODAY);
    await createPaper(t(), u, v.id, paper('puc', 10), TODAY);
    await resetDay();
    const first = await sweep();
    expect(first.capped).toBeGreaterThanOrEqual(1);
    expect(await db.$count(s.garageReminderSends, eq(s.garageReminderSends.vehicleId, v.id))).toBe(1);
    await createPaper(t(), u, v.id, paper('rc', -2), TODAY);
    await resetDay();
    await sweep();
    expect(await db.$count(s.garageReminderSends, eq(s.garageReminderSends.vehicleId, v.id))).toBe(2);
    const sent = await db
      .select()
      .from(s.garageReminderSends)
      .where(eq(s.garageReminderSends.vehicleId, v.id));
    expect(sent.filter((x) => x.expiryDay)).toHaveLength(1);
  });

  it('respects the opted-in channels and snooze/tick-off', async () => {
    const u = await freshUser();
    const v = await vehicleOf(u);
    await createPaper(t(), u, v.id, paper('puc', 3), TODAY);
    // WhatsApp only, while staff have not switched the garage WhatsApp events on: nothing goes out.
    await putReminderPrefs(t(), u, { channels: ['whatsapp'], leadDaysOverride: null });
    await resetDay();
    await sweep();
    expect(await noticesOf(u)).toHaveLength(0);
    expect(
      await db
        .select()
        .from(s.notificationOutbox)
        .where(
          and(eq(s.notificationOutbox.recipientUserId, u), eq(s.notificationOutbox.channel, 'whatsapp')),
        ),
    ).toHaveLength(0);
    await putReminderPrefs(t(), u, { channels: ['in_app'], leadDaysOverride: null });
    await actOnReminder(t(), u, v.id, 'paper:puc', { type: 'snooze', days: 5 }, TODAY);
    await resetDay();
    expect((await sweep()).sent).toBe(0);
    expect(await noticesOf(u)).toHaveLength(0);
    await actOnReminder(t(), u, v.id, 'paper:puc', { type: 'done' }, TODAY);
    await resetDay();
    expect((await sweep()).sent).toBe(0);
  });

  describe('email', () => {
    const emailsOf = (userId: string) =>
      db
        .select()
        .from(s.notificationOutbox)
        .where(
          and(eq(s.notificationOutbox.recipientUserId, userId), eq(s.notificationOutbox.channel, 'email')),
        );

    it('queues one email per step in the owner language, with the same words as the bell, and never twice', async () => {
      const u = await freshUser('hi', true);
      const v = await vehicleOf(u);
      await createPaper(t(), u, v.id, paper('insurance_tp', 5), TODAY);
      await resetDay();
      expect((await sweep()).sent).toBe(1);
      const rows = await emailsOf(u);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ templateKey: 'garage_paper_due', locale: 'hi' });
      expect(rows[0]?.recipient).toContain('@');
      expect(rows[0]?.payload).toMatchObject({ vehicle: 'Hero Splendor', vehicleId: v.id });
      expect(String((rows[0]?.payload as Record<string, unknown>).item)).toMatch(/[ऀ-ॿ]/);
      await resetDay();
      await sweep();
      expect(await emailsOf(u)).toHaveLength(1);
    });

    it('sends no email to an owner who has not opted in to email', async () => {
      const u = await freshUser('en', true);
      const v = await vehicleOf(u);
      await createPaper(t(), u, v.id, paper('puc', 4), TODAY);
      await putReminderPrefs(t(), u, { channels: ['in_app', 'push'], leadDaysOverride: null });
      await resetDay();
      expect((await sweep()).sent).toBe(1);
      expect(await noticesOf(u)).toHaveLength(1);
      expect(await emailsOf(u)).toHaveLength(0);
    });

    it('honours an email-only choice: no bell row, one email', async () => {
      const u = await freshUser('en', true);
      const v = await vehicleOf(u);
      await createPaper(t(), u, v.id, paper('puc', 4), TODAY);
      await putReminderPrefs(t(), u, { channels: ['email'], leadDaysOverride: null });
      await resetDay();
      await sweep();
      expect(await noticesOf(u)).toHaveLength(0);
      expect(await emailsOf(u)).toHaveLength(1);
    });

    it('sends nothing by email when the account has no address or an unverified one', async () => {
      const a = await freshUser('en', false);
      const va = await vehicleOf(a);
      await createPaper(t(), a, va.id, paper('puc', 4), TODAY);
      await resetDay();
      await sweep();
      expect(await noticesOf(a)).toHaveLength(1);
      expect(await emailsOf(a)).toHaveLength(0);
    });

    it('counts an email inside the weekly cap: a second reminder in the week sends neither', async () => {
      const u = await freshUser('en', true);
      const v = await vehicleOf(u);
      await createPaper(t(), u, v.id, paper('insurance_tp', 20), TODAY);
      await createPaper(t(), u, v.id, paper('puc', 10), TODAY);
      await resetDay();
      await sweep();
      expect(await emailsOf(u)).toHaveLength(1);
      await resetDay();
      await sweep();
      expect(await emailsOf(u)).toHaveLength(1);
    });

    it('stays silent when staff have switched the email template off', async () => {
      await db.insert(s.notificationTemplates).values({
        key: 'garage_paper_due',
        channel: 'email',
        locale: 'en',
        subject: '',
        body: '',
        enabled: false,
      });
      const u = await freshUser('en', true);
      const v = await vehicleOf(u);
      await createPaper(t(), u, v.id, paper('puc', 4), TODAY);
      await resetDay();
      await sweep();
      expect(await noticesOf(u)).toHaveLength(1);
      expect(await emailsOf(u)).toHaveLength(0);
      await db.delete(s.notificationTemplates).where(eq(s.notificationTemplates.key, 'garage_paper_due'));
    });
  });

  it('sends the monthly km reminder once a month when the last reading is 30 days old (founder 2026-11-30)', async () => {
    await resetDay();
    const u = await freshUser();
    // A vehicle saved without km, then one owner reading 40 days ago (the log is append-only).
    const v = await createVehicle(t(), u, {
      type: '2W',
      fuel: 'petrol',
      make: 'Hero',
      model: 'Splendor',
      variant: null,
      year: 2023,
      registration: null,
      odometerKm: null,
    });
    await db
      .insert(s.vehicleOdometerLog)
      .values({ vehicleId: v.id, km: 14_000, source: 'owner', readOn: addDays(TODAY, -40), recordedBy: u });
    const kmNotices = () =>
      db
        .select()
        .from(s.notifications)
        .where(and(eq(s.notifications.userId, u), eq(s.notifications.kind, 'garage.km_update')));
    await sweep();
    expect(await kmNotices()).toHaveLength(1);
    const [sent] = await db
      .select()
      .from(s.garageReminderSends)
      .where(and(eq(s.garageReminderSends.vehicleId, v.id), eq(s.garageReminderSends.kind, 'km')));
    expect(sent?.refCode).toBe(TODAY.slice(0, 7));
    await resetDay();
    await sweep();
    expect(await kmNotices()).toHaveLength(1);
  });

  // Founder 2026-11-30 (Q-GAR-2): reminders also go on WhatsApp, only to owners who picked it, only for events staff
  // switched on (and Meta approved), never with the vehicle's name; the same weekly cap and once-per-step rule apply.
  describe('whatsapp', () => {
    const waOf = (userId: string, key: string) =>
      db
        .select()
        .from(s.notificationOutbox)
        .where(
          and(
            eq(s.notificationOutbox.recipientUserId, userId),
            eq(s.notificationOutbox.channel, 'whatsapp'),
            eq(s.notificationOutbox.templateKey, key),
          ),
        );
    const switchOn = async (key: string) => {
      const [staff] = await db
        .insert(s.users)
        .values({ firebaseUid: `gr-staff-${key}` })
        .returning();
      for (const locale of ['en', 'hi'] as const)
        await saveNotificationTemplate(t(), {
          key,
          channel: 'whatsapp',
          locale,
          body: key === 'garage.paper_due' ? 'Reminder {{1}} {{2}}.' : 'Reminder {{1}}.',
          enabled: true,
          expectedVersion: null,
          staffUserId: staff!.id,
        });
    };

    it('a due paper goes once to an owner who picked WhatsApp, in their language, with the paper and the end date', async () => {
      await switchOn('garage.paper_due');
      await resetDay();
      const u = await freshUser('hi');
      await putReminderPrefs(t(), u, { channels: ['whatsapp'], leadDaysOverride: null });
      const v = await vehicleOf(u);
      await createPaper(t(), u, v.id, paper('puc', 3), TODAY);
      await sweep();
      const rows = await waOf(u, 'garage.paper_due');
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ locale: 'hi', payload: { vehicleId: v.id } });
      const payload = rows[0]!.payload as Record<string, string>;
      expect(payload.paper).toMatch(/[ऀ-ॿ]/); // the paper's Hindi name
      expect(payload.when).toMatch(/2026|2027/);
      expect(JSON.stringify(payload)).not.toContain('Splendor'); // never the vehicle name
      await resetDay();
      await sweep();
      expect(await waOf(u, 'garage.paper_due')).toHaveLength(1);
    });

    it('an owner who did not pick WhatsApp gets none', async () => {
      await resetDay();
      const u = await freshUser();
      const v = await vehicleOf(u);
      await createPaper(t(), u, v.id, paper('rc', 3), TODAY);
      await sweep();
      expect(await waOf(u, 'garage.paper_due')).toHaveLength(0);
    });

    it('the monthly km reminder goes on WhatsApp with the last reading date', async () => {
      await switchOn('garage.km_update');
      await resetDay();
      const u = await freshUser();
      await putReminderPrefs(t(), u, { channels: ['whatsapp'], leadDaysOverride: null });
      const v = await createVehicle(t(), u, {
        type: '2W',
        fuel: 'petrol',
        make: 'Hero',
        model: 'Splendor',
        variant: null,
        year: 2023,
        registration: null,
        odometerKm: null,
      });
      await db
        .insert(s.vehicleOdometerLog)
        .values({ vehicleId: v.id, km: 14_000, source: 'owner', readOn: addDays(TODAY, -40), recordedBy: u });
      await sweep();
      const rows = await waOf(u, 'garage.km_update');
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ locale: 'en', payload: { vehicleId: v.id } });
      expect((rows[0]!.payload as Record<string, string>).when).toMatch(/[0-9]{4}/);
    });
  });

  it('sends no km reminder while the last reading is fresh', async () => {
    await resetDay();
    const u = await freshUser();
    await vehicleOf(u);
    await sweep();
    const rows = await db
      .select()
      .from(s.notifications)
      .where(and(eq(s.notifications.userId, u), eq(s.notifications.kind, 'garage.km_update')));
    expect(rows).toHaveLength(0);
  });

  it('does nothing before the morning hour', async () => {
    await resetDay();
    const res = await runGarageReminderSweep(t(), { now: new Date('2026-11-29T00:30:00Z') });
    expect(res.skipped).toBe('early');
  });
});
