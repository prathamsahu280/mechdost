/**
 * The mechanic form reminder at the sender (founder 2026-12-26; spec 10 "Form reminder"): an unclear or held-back send
 * is never tried again, and nothing goes out to someone who applied in between. Invented numbers only.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from '@mechdost/db/testing';
import {
  createCampaign,
  ensureUser,
  importCampaignList,
  MECHANIC_FORM_EVENT,
  runMechanicFormReminder,
  saveWhatsAppTemplateStatuses,
  submitMechanicApplication,
  type Tx,
} from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { NO_DAILY_LIMIT } from '@mechdost/shared/whatsapp-campaign';
import { ChannelError, dispatchOnce, type ChannelAdapter } from '../src/notify/dispatcher';
import { buildApp } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let owner = '';
let listKey = '';
let n = 0;
const t = () => ctx.db as unknown as Tx;
const NOON = new Date('2026-12-28T12:00:00+05:30');

async function invited() {
  n += 1;
  const phone = `+9198500${String(n).padStart(5, '0')}`;
  await importCampaignList(t(), { key: listKey, phones: [phone], staffUserId: owner, dryRun: false });
  const user = await ensureUser(ctx.db, {
    firebaseUid: `remind-${String(n)}`,
    phone,
    email: `remind-${String(n)}@example.com`,
    emailVerified: true,
  });
  await ctx.db
    .update(s.users)
    .set({ createdAt: new Date(NOON.getTime() - 86_400_000) })
    .where(eq(s.users.id, user.id));
  return { id: user.id, phone };
}

/** An invited account whose reminder is queued and due. */
async function waiting() {
  const { id, phone } = await invited();
  await runMechanicFormReminder(t(), {
    now: NOON,
    health: () => Promise.resolve({ quality: 0, tierLimit: NO_DAILY_LIMIT }),
  });
  // The pretend noon is ahead of the database's clock: make the row due now.
  await ctx.db
    .update(s.notificationOutbox)
    .set({ nextAttemptAt: new Date(Date.now() - 60_000) })
    .where(eq(s.notificationOutbox.recipient, phone));
  return { id, phone };
}

function sender(fail: ChannelError | null) {
  const sent: string[] = [];
  const adapter: ChannelAdapter = {
    channel: 'whatsapp',
    send: (row) => {
      if (fail) return Promise.reject(fail);
      sent.push(String(row.recipient));
      return Promise.resolve({ providerId: `wamid-${String(sent.length)}` });
    },
  };
  return { sent, adapter };
}
const rowOf = async (phone: string) =>
  (await ctx.db.select().from(s.notificationOutbox).where(eq(s.notificationOutbox.recipient, phone)))[0]!;

beforeAll(async () => {
  ctx = await buildApp();
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  const [city] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  await ctx.db.insert(s.pincodes).values({
    pincode: '492001',
    stateId: state!.id,
    cityId: city!.id,
    centroid: { lng: 81.64, lat: 21.227 },
  });
  const [u] = await ctx.db.insert(s.users).values({ firebaseUid: 'remind-owner' }).returning();
  owner = u!.id;
  const c = await createCampaign(t(), {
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
  listKey = c.key;
  await saveWhatsAppTemplateStatuses(t(), { [MECHANIC_FORM_EVENT]: { hi: 'approved' } });
  await ctx.db.insert(s.settings).values({ key: 'notifications.mechanic_form_reminder', value: true });
});

// The sender asks the real clock about the 9-to-9 hours, so it is given noon.
const atNoon = (a: ChannelAdapter) => dispatchOnce(t(), [a], { limit: 50, now: () => NOON });

describe('the mechanic form reminder at the sender', () => {
  it.each([
    ['no answer', new ChannelError('retry', 'network', 503)],
    ['WhatsApp held it back', new ChannelError('later', 'meta_131049')],
    ['held for an experiment', new ChannelError('permanent', 'meta_130472')],
  ])('%s: one try and never again', async (_, error) => {
    const p = await waiting();
    await atNoon(sender(error).adapter);
    expect((await rowOf(p.phone)).status).toBe('failed');
    const up = sender(null);
    await atNoon(up.adapter);
    expect(up.sent).not.toContain(p.phone);
  });

  it('a refusal about us (rate limit) waits a day and holds further reminders', async () => {
    const p = await waiting();
    await atNoon(sender(new ChannelError('retry', 'meta_131048')).adapter);
    const row = await rowOf(p.phone);
    expect(row.status).toBe('pending');
    expect(row.nextAttemptAt.getTime() - Date.now()).toBeGreaterThan(23 * 3_600_000);
    // As if the refusal came 23 hours ago (the test's noon is ahead of the database's clock).
    await ctx.db
      .update(s.notificationOutbox)
      .set({
        createdAt: new Date(NOON.getTime() - 3 * 86_400_000),
        nextAttemptAt: new Date(NOON.getTime() + 3_600_000),
      })
      .where(eq(s.notificationOutbox.recipient, p.phone));
    // Somebody else is due now.
    const next = await invited();
    const sweep = await runMechanicFormReminder(t(), {
      now: NOON,
      health: () => Promise.resolve({ quality: 0, tierLimit: NO_DAILY_LIMIT }),
    });
    expect(sweep).toEqual({ queued: 0, held: 'meta_refused' });
    expect(await rowOf(next.phone)).toBeUndefined();
    // Once the wait is over the sweep goes on.
    await ctx.db
      .update(s.notificationOutbox)
      .set({ nextAttemptAt: new Date(NOON.getTime() - 3_600_000) })
      .where(eq(s.notificationOutbox.recipient, p.phone));
    const later = await runMechanicFormReminder(t(), {
      now: NOON,
      health: () => Promise.resolve({ quality: 0, tierLimit: NO_DAILY_LIMIT }),
    });
    expect(later.queued).toBe(1);
  });

  it('applied between queueing and sending: nothing goes out', async () => {
    const p = await waiting();
    await submitMechanicApplication(t(), {
      userId: p.id,
      name: 'Test Mistri',
      pincode: '492001',
      specialities: ['two_wheeler', 'engine'],
      yearsClaimed: 4,
      serviceRadiusKm: 5,
    });
    const up = sender(null);
    await atNoon(up.adapter);
    expect(up.sent).not.toContain(p.phone);
    expect((await rowOf(p.phone)).lastError).toBe('reminder_not_needed');
  });

  it('otherwise it goes', async () => {
    const p = await waiting();
    const up = sender(null);
    await atNoon(up.adapter);
    expect(up.sent).toContain(p.phone);
  });
});
