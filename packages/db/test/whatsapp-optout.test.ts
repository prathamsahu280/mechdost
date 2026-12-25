/**
 * The WhatsApp updates switch and the welcome message (founder 2026-12-15; spec 10). One stored value (the
 * `notification_preferences` row) is read and written by the website switch and by the WhatsApp message "STOP NOTIFICATIONS";
 * a number with no account keeps only a digest; a sign-up with that verified number starts switched off; the welcome goes once,
 * only when Meta approved it as utility and its admin switch is on.
 */
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import {
  adoptNumberOptOut,
  setWhatsAppUpdates,
  websiteTime,
  grantRole,
  syncRbacCatalogue,
  isWelcomeEvent,
  opsOutboxFailedLastHour,
  partnerIdentity,
  opsWhatsAppSkipStats,
  reportOptOutCode,
  resetOptOutReportThrottle,
  whatsAppUsage,
  applyWhatsAppOptMessage,
  ensureUser,
  getNoticePreferences,
  NumberIndexKeyMissing,
  numberIndex,
  configureNumberIndex,
  maskWhatsAppNumber,
  numberOptedOut,
  queueWhatsApp,
  saveWhatsAppTemplateStatuses,
  setNoticePreferences,
  updateProfile,
  welcomeStillAllowed,
  whatsAppRowStillWanted,
  type Tx,
} from '../src/repo';
import { WELCOME_TEMPLATE_KEYS } from '@mechdost/shared/account-welcome';
import * as s from '../src/schema';
import { createTestDb, TEST_KEYRING, type TestDb } from '../src/testing';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let n = 0;

async function person(opts: { verified?: boolean } = {}) {
  n += 1;
  const phone = `+9197200${String(10_000 + n)}`;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `fb-opt-${randomUUID()}`,
      phone,
      phoneVerifiedAt: opts.verified === false ? null : new Date(),
    })
    .returning();
  return { userId: u!.id, phone };
}

const enable = (key: string, locale: 'en' | 'hi' = 'en') =>
  db
    .insert(s.notificationTemplates)
    .values({ key, channel: 'whatsapp', locale, body: 'x {{1}}', enabled: true })
    .onConflictDoNothing();

const queued = (key: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(and(eq(s.notificationOutbox.channel, 'whatsapp'), eq(s.notificationOutbox.templateKey, key)));

const events = (name: string, userId?: string) =>
  db.execute(
    userId
      ? sql`select props from events where event = ${name} and user_id = ${userId} order by occurred_at`
      : sql`select props from events where event = ${name} order by occurred_at`,
  ) as unknown as Promise<{ rows: { props: Record<string, unknown> }[] }>;

const prefRow = async (userId: string) =>
  (
    await db
      .select()
      .from(s.notificationPreferences)
      .where(
        and(
          eq(s.notificationPreferences.userId, userId),
          eq(s.notificationPreferences.channel, 'whatsapp'),
          eq(s.notificationPreferences.category, 'transactional'),
        ),
      )
  )[0];

const send = (to: Parameters<typeof queueWhatsApp>[1]['to']) =>
  queueWhatsApp(t(), {
    event: 'quote.message',
    dedupeKey: `quote.message:${randomUUID()}:whatsapp`,
    to,
    payload: { quoteCode: 'Q-1' },
  });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await enable('quote.message');
});
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  await db.execute(sql`delete from notification_outbox`);
  await db.execute(sql`delete from whatsapp_optouts`);
  await db.execute(
    sql`delete from settings where key in ('notifications.whatsapp_template_status','notifications.welcome_email')`,
  );
});

describe('one stored value for the website switch and the WhatsApp phrases', () => {
  it('"stop notifications" from a verified number turns the account switch off; queueWhatsApp follows; "start" turns it on', async () => {
    const p = await person();
    expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(true);
    expect(await send({ userId: p.userId, phone: p.phone, locale: 'en' })).toBe(true);

    const off = await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'stop_notifications' });
    expect(off).toMatchObject({ scope: 'account', on: false, changed: true });
    expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(false);
    expect((await prefRow(p.userId))?.enabled).toBe(false);
    expect(await send({ userId: p.userId, phone: p.phone, locale: 'en' })).toBe(false);

    const on = await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'start_notifications' });
    expect(on).toMatchObject({ scope: 'account', on: true, changed: true });
    expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(true);
    expect(await send({ userId: p.userId, phone: p.phone, locale: 'en' })).toBe(true);
  });

  it('switching on in the website then "stop notifications" still works, and no second flag exists', async () => {
    const p = await person();
    await setNoticePreferences(t(), p.userId, { whatsappUpdates: false }, 'v1');
    expect(await send({ userId: p.userId, phone: p.phone, locale: 'en' })).toBe(false);
    await setNoticePreferences(t(), p.userId, { whatsappUpdates: true }, 'v1');
    expect(await send({ userId: p.userId, phone: p.phone, locale: 'en' })).toBe(true);
    await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'stop_notifications' });
    expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(false);
    const rows = await db
      .select()
      .from(s.notificationPreferences)
      .where(
        and(
          eq(s.notificationPreferences.userId, p.userId),
          eq(s.notificationPreferences.channel, 'whatsapp'),
        ),
      );
    expect(rows).toHaveLength(1);
  });

  it('is idempotent: a repeat changes nothing and writes one event per real change', async () => {
    const p = await person();
    await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'stop_notifications' });
    const again = await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'stop_notifications' });
    expect(again).toMatchObject({ scope: 'account', on: false, changed: false });
    await setNoticePreferences(t(), p.userId, { whatsappUpdates: true }, 'v1');
    const e = (await events('notification_preference_changed', p.userId)).rows.map((r) => r.props);
    expect(e).toEqual([
      { channel: 'whatsapp', enabled: false, source: 'whatsapp' },
      { channel: 'whatsapp', enabled: true, source: 'account' },
    ]);
  });

  it('a bare stop word leaves the updates on and reports the state (offers: marketing-stop.test.ts)', async () => {
    const p = await person();
    expect(await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'bare_stop' })).toMatchObject({
      scope: 'account',
      on: true,
      changed: false,
    });
    expect(await prefRow(p.userId)).toBeUndefined();
    await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'stop_notifications' });
    expect((await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'bare_stop' })).on).toBe(false);
  });

  it('only the verified account of the sending number: an unverified phone never touches an account', async () => {
    const p = await person({ verified: false });
    const r = await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'stop_notifications' });
    expect(r.scope).toBe('number');
    expect(await prefRow(p.userId)).toBeUndefined();
  });
});

describe('a number with no account', () => {
  const phone = '+919720099001';
  it('keeps only a digest; queueWhatsApp skips it; start clears it', async () => {
    const r = await applyWhatsAppOptMessage(t(), { phone, message: 'stop_notifications' });
    expect(r).toMatchObject({ scope: 'number', on: false, changed: true });
    const rows = await db.select().from(s.whatsappOptouts);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.numberIndex).toBe(numberIndex(phone));
    // A keyed index (43 base64url characters), not an unkeyed SHA-256 of the number that could be reversed offline.
    expect(rows[0]?.numberIndex).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(rows[0]?.numberIndex).not.toBe(createHash('sha256').update(phone.slice(1)).digest('hex'));
    expect(JSON.stringify(rows)).not.toContain('9720099001');
    expect(await numberOptedOut(t(), phone)).toBe(true);
    expect(await send({ userId: null, phone, locale: 'en' })).toBe(false);
    await applyWhatsAppOptMessage(t(), { phone, message: 'start_notifications' });
    expect(await numberOptedOut(t(), phone)).toBe(false);
    expect(await send({ userId: null, phone, locale: 'en' })).toBe(true);
  });
});

describe('a message already queued when the person opts out is not sent', () => {
  it('the send-time check follows the preference, the digest list, and spares a support-thread reply', async () => {
    const p = await person();
    await enable('ticket.replied');
    expect(await send({ userId: p.userId, phone: p.phone, locale: 'en' })).toBe(true);
    await queueWhatsApp(t(), {
      event: 'ticket.replied',
      dedupeKey: `ticket.replied:${randomUUID()}:whatsapp`,
      to: { userId: p.userId, phone: p.phone, locale: 'en', supportThread: true },
      payload: { ticketCode: 'REQ-1' },
    });
    const rows = await db
      .select()
      .from(s.notificationOutbox)
      .where(eq(s.notificationOutbox.recipientUserId, p.userId));
    const pick = (key: string) => rows.find((r) => r.templateKey === key)!;
    const as = (r: (typeof rows)[number]) => ({
      templateKey: r.templateKey,
      locale: 'en' as const,
      recipientUserId: r.recipientUserId,
      recipient: r.recipient,
      payload: r.payload as Record<string, unknown>,
    });
    expect(await whatsAppRowStillWanted(t(), as(pick('quote.message')))).toBe(true);
    await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'stop_notifications' });
    expect(await whatsAppRowStillWanted(t(), as(pick('quote.message')))).toBe(false);
    expect(await whatsAppRowStillWanted(t(), as(pick('ticket.replied')))).toBe(true);
    // No account: the digest list.
    const row = {
      templateKey: 'quote.message',
      locale: 'en' as const,
      recipientUserId: null,
      recipient: '+919720099002',
      payload: {},
    };
    expect(await whatsAppRowStillWanted(t(), row)).toBe(true);
    await applyWhatsAppOptMessage(t(), { phone: '+919720099002', message: 'stop_notifications' });
    expect(await whatsAppRowStillWanted(t(), row)).toBe(false);
  });
});

describe('sign-up and the welcome message', () => {
  const identity = (phone: string, email: string | null = null, verified = false) => ({
    firebaseUid: `fb-new-${randomUUID()}`,
    phone,
    email,
    emailVerified: verified,
  });
  const statuses = (category: string | null) =>
    saveWhatsAppTemplateStatuses(
      t(),
      {
        'account.welcome': { en: 'approved', hi: 'approved' },
        'quote.message': { en: 'approved', hi: 'approved' },
      },
      new Date(),
      category === null ? undefined : { 'account.welcome': { en: category, hi: category } },
    );
  const welcomes = () => queued('account.welcome');
  const signUp = async (phone: string, name = 'Ravi Sahu', opts: { language?: 'en' | 'hi' } = {}) => {
    const u = await ensureUser(t(), identity(phone));
    if (opts.language) await db.update(s.users).set({ language: opts.language }).where(eq(s.users.id, u.id));
    const fresh = (await db.select().from(s.users).where(eq(s.users.id, u.id)))[0]!;
    await updateProfile(t(), { userId: u.id, expectedVersion: fresh.version, patch: { name } });
    return u;
  };

  beforeAll(async () => {
    await enable('account.welcome', 'en');
    await enable('account.welcome', 'hi');
  });
  beforeEach(async () => {
    await db.execute(sql`delete from notification_outbox`);
    await statuses('utility');
  });

  it('a number that said "stop notifications" with no account signs up with the switch OFF and gets no welcome', async () => {
    const phone = '+919730011001';
    await applyWhatsAppOptMessage(t(), { phone, message: 'stop_notifications' });
    const u = await signUp(phone);
    expect((await getNoticePreferences(t(), u.id)).whatsappUpdates).toBe(false);
    expect(await numberOptedOut(t(), phone)).toBe(true);
    expect(await welcomes()).toHaveLength(0);
    const e = (await events('notification_preference_changed', u.id)).rows.map((r) => r.props);
    expect(e.at(-1)).toEqual({ channel: 'whatsapp', enabled: false, source: 'signup' });
  });

  it('queues one welcome at the end of sign-up with the first name, once ever', async () => {
    const u = await signUp('+919730011002', 'Ravi Sahu');
    const rows = await welcomes();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipientUserId: u.id, locale: 'en' });
    expect(rows[0]?.payload).toMatchObject({ name: 'Ravi' });
    expect(rows[0]?.dedupeKey).toBe(`account.welcome:${u.id}:whatsapp`);
    // A second sign-in and a later name change never send it again.
    await ensureUser(t(), {
      ...identity('+919730011002'),
      firebaseUid: (await db.select().from(s.users).where(eq(s.users.id, u.id)))[0]!.firebaseUid,
    });
    const fresh = (await db.select().from(s.users).where(eq(s.users.id, u.id)))[0]!;
    await updateProfile(t(), { userId: u.id, expectedVersion: fresh.version, patch: { name: 'Ravi K' } });
    expect(await welcomes()).toHaveLength(1);
    expect((await events('account_welcome_queued', u.id)).rows.map((r) => r.props)).toEqual([
      { channel: 'whatsapp', template: 'account.welcome' },
    ]);
  });

  it('uses a neutral word that reads naturally when there is no usable name, in Hindi too', async () => {
    const u = await ensureUser(t(), identity('+919730011003'));
    await db.update(s.users).set({ language: 'hi' }).where(eq(s.users.id, u.id));
    const fresh = (await db.select().from(s.users).where(eq(s.users.id, u.id)))[0]!;
    await updateProfile(t(), { userId: u.id, expectedVersion: fresh.version, patch: { name: '  ' } });
    const rows = await welcomes();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.locale).toBe('hi');
    expect(rows[0]?.payload).toMatchObject({ name: 'जी' });
  });

  it('never for an existing account (it already has a name) or one made long ago', async () => {
    const old = await person();
    await db.update(s.users).set({ name: 'Already Named' }).where(eq(s.users.id, old.userId));
    const [row] = await db.select().from(s.users).where(eq(s.users.id, old.userId));
    await updateProfile(t(), {
      userId: old.userId,
      expectedVersion: row!.version,
      patch: { name: 'Old Hand' },
    });
    expect(await welcomes()).toHaveLength(0);
    const u = await ensureUser(t(), identity('+919730011004'));
    await db.execute(sql`update users set created_at = now() - interval '3 days' where id = ${u.id}`);
    const fresh = (await db.select().from(s.users).where(eq(s.users.id, u.id)))[0]!;
    await updateProfile(t(), { userId: u.id, expectedVersion: fresh.version, patch: { name: 'Late Name' } });
    expect(await welcomes()).toHaveLength(0);
  });

  it('nothing for someone who only verified the phone and left (no name saved)', async () => {
    await ensureUser(t(), identity('+919730011005'));
    expect(await welcomes()).toHaveLength(0);
  });

  it('is off by default: no enabled event, no welcome', async () => {
    await db.execute(sql`update notification_templates set enabled = false where key = 'account.welcome'`);
    await signUp('+919730011006');
    expect(await welcomes()).toHaveLength(0);
    await db.execute(sql`update notification_templates set enabled = true where key = 'account.welcome'`);
  });

  it('fails closed when Meta recategorised it to MARKETING, or the category was never saved', async () => {
    await statuses('marketing');
    await signUp('+919730011007');
    expect(await welcomes()).toHaveLength(0);
    await statuses(null);
    await signUp('+919730011008');
    expect(await welcomes()).toHaveLength(0);
    // With the person's marketing consent a marketing message is allowed (a brand-new account has none).
    await statuses('marketing');
    const u = await ensureUser(t(), identity('+919730011009'));
    await db.insert(s.consents).values({
      userId: u.id,
      purpose: 'marketing',
      granted: true,
      noticeVersion: 'v',
      source: 'account_privacy',
    });
    const fresh = (await db.select().from(s.users).where(eq(s.users.id, u.id)))[0]!;
    await updateProfile(t(), { userId: u.id, expectedVersion: fresh.version, patch: { name: 'Asha' } });
    expect(await welcomes()).toHaveLength(1);
  });

  it("waits for Meta approval in the person's language", async () => {
    await saveWhatsAppTemplateStatuses(
      t(),
      { 'account.welcome': { en: 'pending', hi: 'approved' } },
      new Date(),
      {
        'account.welcome': { en: 'utility', hi: 'utility' },
      },
    );
    await signUp('+919730011010');
    expect(await welcomes()).toHaveLength(0);
  });

  it('the welcome email: own switch (default off), verified address only, once', async () => {
    const emailRows = () =>
      db.select().from(s.notificationOutbox).where(eq(s.notificationOutbox.templateKey, 'account_welcome'));
    // Switch off: no email even for a verified address.
    const a = await ensureUser(t(), identity('+919730011011', 'a@example.com', true));
    let fresh = (await db.select().from(s.users).where(eq(s.users.id, a.id)))[0]!;
    await updateProfile(t(), { userId: a.id, expectedVersion: fresh.version, patch: { name: 'Aman' } });
    expect(await emailRows()).toHaveLength(0);
    // Switch on: a verified address gets one, an unverified one none.
    await db.insert(s.settings).values({ key: 'notifications.welcome_email', value: true });
    const b = await ensureUser(t(), identity('+919730011012', 'b@example.com', true));
    fresh = (await db.select().from(s.users).where(eq(s.users.id, b.id)))[0]!;
    await updateProfile(t(), { userId: b.id, expectedVersion: fresh.version, patch: { name: 'Bina' } });
    const c = await ensureUser(t(), identity('+919730011013', 'c@example.com', false));
    fresh = (await db.select().from(s.users).where(eq(s.users.id, c.id)))[0]!;
    await updateProfile(t(), { userId: c.id, expectedVersion: fresh.version, patch: { name: 'Chitra' } });
    let rows = await emailRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipientUserId: b.id, recipient: 'b@example.com' });
    // The address verified a day later (the usual order): the email follows, once.
    await ensureUser(t(), {
      firebaseUid: (await db.select().from(s.users).where(eq(s.users.id, c.id)))[0]!.firebaseUid,
      phone: null,
      email: 'c@example.com',
      emailVerified: true,
    });
    rows = await emailRows();
    expect(rows.map((r) => r.recipientUserId).sort()).toEqual([b.id, c.id].sort());
    await ensureUser(t(), {
      firebaseUid: (await db.select().from(s.users).where(eq(s.users.id, c.id)))[0]!.firebaseUid,
      phone: null,
      email: 'c@example.com',
      emailVerified: true,
    });
    expect(await emailRows()).toHaveLength(2);
  });
});

describe('maskWhatsAppNumber', () => {
  it('shows the country code and the last three digits only', () => {
    expect(maskWhatsAppNumber('+919876543210')).toBe('+91 ••••• ••210');
    expect(maskWhatsAppNumber('+919876543210')).not.toContain('9876');
  });
});

describe('every path that gives an account a number, and the number as the last guard', () => {
  const idOf = (firebaseUid: string, phone: string | null) => ({
    firebaseUid,
    phone,
    email: null,
    emailVerified: false,
  });

  it('an existing account that gets its verified number AFTER the number opted out starts switched off', async () => {
    const phone = '+919740022001';
    await applyWhatsAppOptMessage(t(), { phone, message: 'stop_notifications' });
    const [a] = await db.insert(s.users).values({ firebaseUid: 'fb-late-phone', phone: null }).returning();
    await ensureUser(t(), idOf('fb-late-phone', phone));
    expect((await getNoticePreferences(t(), a!.id)).whatsappUpdates).toBe(false);
  });

  it('an existing account that changes to a number that opted out is switched off; an unverified match too', async () => {
    const mine = '+919740022002';
    const theirs = '+919740022003';
    const [a] = await db
      .insert(s.users)
      .values({ firebaseUid: 'fb-change-phone', phone: mine, phoneVerifiedAt: new Date() })
      .returning();
    await applyWhatsAppOptMessage(t(), { phone: theirs, message: 'stop_notifications' });
    expect((await getNoticePreferences(t(), a!.id)).whatsappUpdates).toBe(true);
    await ensureUser(t(), idOf('fb-change-phone', theirs));
    expect((await getNoticePreferences(t(), a!.id)).whatsappUpdates).toBe(false);
  });

  it("a number that moves to another account: the number's stop follows the number; the new holder can switch on", async () => {
    const phone = '+919740022004';
    const first = await ensureUser(t(), idOf('fb-mover-a', phone));
    await applyWhatsAppOptMessage(t(), { phone, message: 'stop_notifications' });
    expect((await getNoticePreferences(t(), first.id)).whatsappUpdates).toBe(false);
    // The first account gives the number up, and a second account takes it.
    await db.execute(sql`update users set phone = null, phone_verified_at = null where id = ${first.id}`);
    const second = await ensureUser(t(), idOf('fb-mover-b', phone));
    expect((await getNoticePreferences(t(), second.id)).whatsappUpdates).toBe(false);
    expect(await send({ userId: second.id, phone, locale: 'en' })).toBe(false);
    // The new holder switches on in Account: both records are cleared and messages flow.
    await setNoticePreferences(t(), second.id, { whatsappUpdates: true }, 'v1');
    expect(await numberOptedOut(t(), phone)).toBe(false);
    expect(await send({ userId: second.id, phone, locale: 'en' })).toBe(true);
  });

  it('queueWhatsApp and the send-time check read the number as well as the account (either record alone blocks)', async () => {
    const p = await person();
    // Only the number's entry: account preference row absent (on).
    await applyWhatsAppOptMessage(t(), { phone: '+919740022005', message: 'stop_notifications' });
    await db.execute(sql`update users set phone = '+919740022005' where id = ${p.userId}`);
    expect(await send({ userId: p.userId, phone: '+919740022005', locale: 'en' })).toBe(false);
    expect(
      await whatsAppRowStillWanted(t(), {
        templateKey: 'quote.message',
        locale: 'en',
        recipientUserId: p.userId,
        recipient: '+919740022005',
        payload: {},
      }),
    ).toBe(false);
    // Only the account preference.
    const q = await person();
    await db
      .insert(s.notificationPreferences)
      .values({ userId: q.userId, channel: 'whatsapp', category: 'transactional', enabled: false });
    expect(await send({ userId: q.userId, phone: q.phone, locale: 'en' })).toBe(false);
    expect(
      await whatsAppRowStillWanted(t(), {
        templateKey: 'quote.message',
        locale: 'en',
        recipientUserId: q.userId,
        recipient: q.phone,
        payload: {},
      }),
    ).toBe(false);
  });

  it('"start notifications" from a number with both records clears both, and from a stale single record too', async () => {
    const p = await person();
    await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'stop_notifications' });
    expect(await numberOptedOut(t(), p.phone)).toBe(true);
    expect((await prefRow(p.userId))?.enabled).toBe(false);
    await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'start_notifications' });
    expect(await numberOptedOut(t(), p.phone)).toBe(false);
    expect((await prefRow(p.userId))?.enabled).toBe(true);
    // A stale entry with the preference already on is cleared by START too (the reply says it is on, so it must be).
    await db
      .insert(s.whatsappOptouts)
      .values({ numberIndex: numberIndex(p.phone), off: true, decidedAt: new Date(Date.now() - 1000) })
      .onConflictDoUpdate({
        target: s.whatsappOptouts.numberIndex,
        set: { off: true, decidedAt: new Date(Date.now() - 1000) },
      });
    const r = await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'start_notifications' });
    expect(r.on).toBe(true);
    expect(await numberOptedOut(t(), p.phone)).toBe(false);
    expect(await send({ userId: p.userId, phone: p.phone, locale: 'en' })).toBe(true);
  });

  it('the website switch writes and clears the number entry with the preference', async () => {
    const p = await person();
    await setNoticePreferences(t(), p.userId, { whatsappUpdates: false }, 'v1');
    expect(await numberOptedOut(t(), p.phone)).toBe(true);
    await setNoticePreferences(t(), p.userId, { whatsappUpdates: true }, 'v1');
    expect(await numberOptedOut(t(), p.phone)).toBe(false);
  });

  it('with no index key it fails closed: nothing is queued except a support reply, and a number-only stop cannot be recorded', async () => {
    const p = await person();
    await enable('ticket.replied');
    configureNumberIndex(null, () => undefined);
    try {
      expect(await send({ userId: p.userId, phone: p.phone, locale: 'en' })).toBe(false);
      expect(await send({ userId: null, phone: '+919740022006', locale: 'en' })).toBe(false);
      expect(
        await queueWhatsApp(t(), {
          event: 'ticket.replied',
          dedupeKey: `ticket.replied:${randomUUID()}:whatsapp`,
          to: { userId: p.userId, phone: p.phone, locale: 'en', supportThread: true },
          payload: { ticketCode: 'REQ-9' },
        }),
      ).toBe(true);
      await expect(
        applyWhatsAppOptMessage(t(), { phone: '+919740022007', message: 'stop_notifications' }),
      ).rejects.toBeInstanceOf(NumberIndexKeyMissing);
      await expect(
        whatsAppRowStillWanted(t(), {
          templateKey: 'quote.message',
          locale: 'en',
          recipientUserId: null,
          recipient: '+919740022008',
          payload: {},
        }),
      ).rejects.toBeInstanceOf(NumberIndexKeyMissing);
      // The account switch itself still works without the key.
      await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'stop_notifications' });
      expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(false);
    } finally {
      configureNumberIndex(TEST_KEYRING);
    }
  });
});

describe('ordering: a late or redelivered message can never undo a newer choice', () => {
  const at = (secondsAgo: number) => new Date(Date.now() - secondsAgo * 1000);
  const say = (phone: string, message: 'stop_notifications' | 'start_notifications', when: Date) =>
    applyWhatsAppOptMessage(t(), { phone, message, at: when });

  it('stop, then an older start redelivered late: still off, stale, no event', async () => {
    const p = await person();
    expect((await say(p.phone, 'stop_notifications', at(10))).stale).toBe(false);
    const late = await say(p.phone, 'start_notifications', at(60));
    expect(late).toMatchObject({ stale: true, on: false, changed: false });
    expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(false);
    expect(await numberOptedOut(t(), p.phone)).toBe(true);
    expect((await events('notification_preference_changed', p.userId)).rows).toHaveLength(1);
  });

  it('start, then an older stop redelivered late: still on', async () => {
    const p = await person();
    await say(p.phone, 'stop_notifications', at(100));
    await say(p.phone, 'start_notifications', at(10));
    const late = await say(p.phone, 'stop_notifications', at(50));
    expect(late).toMatchObject({ stale: true, on: true });
    expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(true);
    expect(await numberOptedOut(t(), p.phone)).toBe(false);
  });

  it('website off now, then an older WhatsApp start: still off', async () => {
    const p = await person();
    await setNoticePreferences(t(), p.userId, { whatsappUpdates: false }, 'v1');
    const late = await say(p.phone, 'start_notifications', at(30));
    expect(late.stale).toBe(true);
    expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(false);
    // A start made in a later second than the website choice does apply (same second: off wins).
    await new Promise((r) => setTimeout(r, 1100));
    expect((await say(p.phone, 'start_notifications', new Date())).stale).toBe(false);
    expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(true);
  });

  it('two choices in the same second: off wins, in either order', async () => {
    const when = new Date(Math.floor((Date.now() - 20_000) / 1000) * 1000);
    const a = await person();
    await say(a.phone, 'stop_notifications', when);
    expect((await say(a.phone, 'start_notifications', when)).stale).toBe(true);
    expect((await getNoticePreferences(t(), a.userId)).whatsappUpdates).toBe(false);
    const b = await person();
    await say(b.phone, 'start_notifications', when);
    expect((await say(b.phone, 'stop_notifications', when)).stale).toBe(false);
    expect((await getNoticePreferences(t(), b.userId)).whatsappUpdates).toBe(false);
  });

  it('a time in the future is capped at the server clock and cannot pin the choice', async () => {
    const p = await person();
    const hour = new Date(Date.now() + 3_600_000);
    await say(p.phone, 'stop_notifications', hour);
    const [row] = await db
      .select()
      .from(s.notificationPreferences)
      .where(eq(s.notificationPreferences.userId, p.userId));
    expect(row!.decidedAt!.getTime()).toBeLessThanOrEqual(Date.now());
    await new Promise((r) => setTimeout(r, 1100));
    // A later honest start (and a future-dated one too) still wins.
    expect((await say(p.phone, 'start_notifications', new Date())).stale).toBe(false);
    expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(true);
  });

  it('the same message twice: the second is stale and changes nothing', async () => {
    const p = await person();
    const when = at(5);
    expect((await say(p.phone, 'stop_notifications', when)).changed).toBe(true);
    expect(await say(p.phone, 'stop_notifications', when)).toMatchObject({ stale: true, changed: false });
    expect((await events('notification_preference_changed', p.userId)).rows).toHaveLength(1);
  });

  it('two at once (same second) end off whichever runs first; and a number with no account orders the same way', async () => {
    const when = at(15);
    for (const order of [0, 1]) {
      const p = await person();
      const calls = [
        () => say(p.phone, 'stop_notifications', when),
        () => say(p.phone, 'start_notifications', when),
      ];
      await Promise.all((order === 0 ? calls : [...calls].reverse()).map((f) => f()));
      expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(false);
    }
    const phone = '+919740033001';
    await say(phone, 'stop_notifications', at(5));
    expect((await say(phone, 'start_notifications', at(30))).stale).toBe(true);
    expect(await numberOptedOut(t(), phone)).toBe(true);
    expect((await say(phone, 'start_notifications', at(1))).stale).toBe(false);
    expect(await numberOptedOut(t(), phone)).toBe(false);
    expect((await say(phone, 'stop_notifications', at(20))).stale).toBe(true);
    expect(await numberOptedOut(t(), phone)).toBe(false);
  });

  it("adopting a number's choice follows the same rule: the newest of the number and the account wins, both end equal", async () => {
    // The number said stop yesterday-ish; the account switched on after that: the account stays on and the entry flips on.
    const phone1 = '+919740033002';
    await say(phone1, 'stop_notifications', at(100));
    const [a] = await db.insert(s.users).values({ firebaseUid: 'fb-adopt-new', phone: null }).returning();
    await db.insert(s.notificationPreferences).values({
      userId: a!.id,
      channel: 'whatsapp',
      category: 'transactional',
      enabled: true,
      decidedAt: at(10),
    });
    await db.update(s.users).set({ phone: phone1, phoneVerifiedAt: new Date() }).where(eq(s.users.id, a!.id));
    expect(await adoptNumberOptOut(t(), a!.id, phone1)).toBe(true);
    expect((await getNoticePreferences(t(), a!.id)).whatsappUpdates).toBe(true);
    expect(await numberOptedOut(t(), phone1)).toBe(false);
    // The number's stop is newer than the account's old choice: the account goes off.
    const phone2 = '+919740033003';
    await say(phone2, 'stop_notifications', at(5));
    const [b] = await db
      .insert(s.users)
      .values({ firebaseUid: 'fb-adopt-old', phone: phone2, phoneVerifiedAt: new Date() })
      .returning();
    await db.insert(s.notificationPreferences).values({
      userId: b!.id,
      channel: 'whatsapp',
      category: 'transactional',
      enabled: true,
      decidedAt: at(500),
    });
    await adoptNumberOptOut(t(), b!.id, phone2);
    expect((await getNoticePreferences(t(), b!.id)).whatsappUpdates).toBe(false);
    expect(await numberOptedOut(t(), phone2)).toBe(true);
  });
});

describe('linking a number may only turn updates off; same-second ordering at whole seconds', () => {
  const at = (secondsAgo: number) => new Date(Date.now() - secondsAgo * 1000);

  it('a number whose entry says ON never turns an account that is OFF on; the entry is aligned to the account', async () => {
    const phone = '+919740044001';
    await applyWhatsAppOptMessage(t(), { phone, message: 'stop_notifications', at: at(200) });
    await applyWhatsAppOptMessage(t(), { phone, message: 'start_notifications', at: at(100) });
    expect(await numberOptedOut(t(), phone)).toBe(false);
    const [a] = await db.insert(s.users).values({ firebaseUid: 'fb-link-off', phone: null }).returning();
    await db.insert(s.notificationPreferences).values({
      userId: a!.id,
      channel: 'whatsapp',
      category: 'transactional',
      enabled: false,
      decidedAt: at(300),
    });
    await db.update(s.users).set({ phone, phoneVerifiedAt: new Date() }).where(eq(s.users.id, a!.id));
    expect(await adoptNumberOptOut(t(), a!.id, phone)).toBe(false);
    expect((await getNoticePreferences(t(), a!.id)).whatsappUpdates).toBe(false);
    expect(await numberOptedOut(t(), phone)).toBe(true);
    expect(await send({ userId: a!.id, phone, locale: 'en' })).toBe(false);
  });

  it('an entry saying ON with no account preference changes nothing', async () => {
    const phone = '+919740044002';
    await applyWhatsAppOptMessage(t(), { phone, message: 'start_notifications', at: at(50) });
    const u = await ensureUser(t(), { firebaseUid: 'fb-link-on', phone, email: null, emailVerified: false });
    expect((await getNoticePreferences(t(), u.id)).whatsappUpdates).toBe(true);
    expect(await prefRow(u.id)).toBeUndefined();
  });

  it('a stop in the same second as a website "on" is not dropped, and an older start cannot beat it afterwards', async () => {
    const p = await person();
    await setNoticePreferences(t(), p.userId, { whatsappUpdates: false }, 'v1');
    await new Promise((r) => setTimeout(r, 1100));
    await setNoticePreferences(t(), p.userId, { whatsappUpdates: true }, 'v1');
    const [pref] = await db
      .select()
      .from(s.notificationPreferences)
      .where(eq(s.notificationPreferences.userId, p.userId));
    const onAt = pref!.decidedAt!;
    // Meta's stop carries the whole second of that moment (the website time has milliseconds).
    const stopAt = new Date(Math.floor(onAt.getTime() / 1000) * 1000);
    expect(
      (await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'stop_notifications', at: stopAt }))
        .stale,
    ).toBe(false);
    expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(false);
    // The stored time is the later of the two, so a start from that same second (or older) is stale.
    const [after] = await db
      .select()
      .from(s.notificationPreferences)
      .where(eq(s.notificationPreferences.userId, p.userId));
    expect(after!.decidedAt!.getTime()).toBeGreaterThanOrEqual(onAt.getTime());
    expect(
      (await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'start_notifications', at: stopAt }))
        .stale,
    ).toBe(true);
    expect(
      (
        await applyWhatsAppOptMessage(t(), {
          phone: p.phone,
          message: 'start_notifications',
          at: new Date(stopAt.getTime() - 5000),
        })
      ).stale,
    ).toBe(true);
    expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(false);
    expect(await numberOptedOut(t(), p.phone)).toBe(true);
    const [num] = await db
      .select()
      .from(s.whatsappOptouts)
      .where(eq(s.whatsappOptouts.numberIndex, numberIndex(p.phone)));
    expect(num!.decidedAt.getTime()).toBeGreaterThanOrEqual(onAt.getTime());
  });
});

describe('the welcome is a MARKETING message when Meta says so (live category, also at send time)', () => {
  it('a row queued while the category was utility is dropped if Meta has since made it marketing and there is no consent', async () => {
    await enable('account.welcome');
    await saveWhatsAppTemplateStatuses(
      t(),
      { 'account.welcome': { en: 'approved', hi: 'approved' } },
      new Date(),
      {
        'account.welcome': { en: 'utility', hi: 'utility' },
      },
    );
    const p = await person();
    expect(
      await welcomeStillAllowed(t(), {
        recipientUserId: p.userId,
        locale: 'en',
        templateKey: 'account.welcome',
      }),
    ).toBe(true);
    await saveWhatsAppTemplateStatuses(
      t(),
      { 'account.welcome': { en: 'approved', hi: 'approved' } },
      new Date(),
      {
        'account.welcome': { en: 'marketing', hi: 'marketing' },
      },
    );
    expect(
      await welcomeStillAllowed(t(), {
        recipientUserId: p.userId,
        locale: 'en',
        templateKey: 'account.welcome',
      }),
    ).toBe(false);
    await db.insert(s.consents).values({
      userId: p.userId,
      purpose: 'marketing',
      granted: true,
      noticeVersion: 'v',
      source: 'account_privacy',
    });
    expect(
      await welcomeStillAllowed(t(), {
        recipientUserId: p.userId,
        locale: 'en',
        templateKey: 'account.welcome',
      }),
    ).toBe(true);
    // Any other event is not affected.
    expect(
      await welcomeStillAllowed(t(), {
        recipientUserId: p.userId,
        locale: 'en',
        templateKey: 'quote.message',
      }),
    ).toBe(true);
  });
});

describe('the welcome is re-checked against the admin switch and Meta approval at send time (2026-12-17)', () => {
  const row = (userId: string, key: string) => ({ recipientUserId: userId, locale: 'en', templateKey: key });
  it.each(['account.welcome', 'account.welcome_photo', 'account.mechanic_welcome'])(
    '%s: allowed only while the switch is on and Meta approved it',
    async (key) => {
      await enable(key);
      await saveWhatsAppTemplateStatuses(t(), { [key]: { en: 'approved', hi: 'approved' } }, new Date(), {
        [key]: { en: 'utility', hi: 'utility' },
      });
      const p = await person();
      expect(await welcomeStillAllowed(t(), row(p.userId, key))).toBe(true);
      // The admin switches it off after the row was queued.
      await db
        .update(s.notificationTemplates)
        .set({ enabled: false })
        .where(and(eq(s.notificationTemplates.key, key), eq(s.notificationTemplates.channel, 'whatsapp')));
      expect(await welcomeStillAllowed(t(), row(p.userId, key))).toBe(false);
      await db
        .update(s.notificationTemplates)
        .set({ enabled: true })
        .where(and(eq(s.notificationTemplates.key, key), eq(s.notificationTemplates.channel, 'whatsapp')));
      expect(await welcomeStillAllowed(t(), row(p.userId, key))).toBe(true);
      // Meta no longer approves it (paused, rejected).
      await saveWhatsAppTemplateStatuses(t(), { [key]: { en: 'paused', hi: 'paused' } }, new Date(), {
        [key]: { en: 'utility', hi: 'utility' },
      });
      expect(await welcomeStillAllowed(t(), row(p.userId, key))).toBe(false);
    },
  );
});

describe('at most one welcome: the fuller account.welcome, then the utility picture welcome, else the plain account.ready', () => {
  interface Cfg {
    welcome: 'off' | 'utility' | 'marketing' | 'pending';
    ready: 'off' | 'utility' | 'marketing' | 'pending';
    /** The utility picture welcome `account.ready_photo` (default off in these cases). */
    photo?: 'off' | 'utility' | 'marketing' | 'pending';
    consent: boolean;
  }
  let seq = 0;

  async function configure(c: Cfg) {
    const statuses: Record<string, { en: string; hi: string }> = {};
    const categories: Record<string, { en: string; hi: string }> = {};
    for (const [key, v] of [
      ['account.welcome', c.welcome],
      ['account.ready', c.ready],
      ['account.ready_photo', c.photo ?? 'off'],
    ] as const) {
      for (const locale of ['en', 'hi'] as const)
        await db
          .insert(s.notificationTemplates)
          .values({ key, channel: 'whatsapp', locale, body: 'x {{1}}', enabled: v !== 'off' })
          .onConflictDoUpdate({
            target: [
              s.notificationTemplates.key,
              s.notificationTemplates.channel,
              s.notificationTemplates.locale,
            ],
            set: { enabled: v !== 'off' },
          });
      statuses[key] = {
        en: v === 'pending' ? 'pending' : 'approved',
        hi: v === 'pending' ? 'pending' : 'approved',
      };
      const cat = v === 'marketing' ? 'marketing' : 'utility';
      categories[key] = { en: cat, hi: cat };
    }
    await saveWhatsAppTemplateStatuses(t(), statuses, new Date(), categories);
  }

  async function signUpWith(c: Cfg) {
    await configure(c);
    await db.execute(sql`delete from notification_outbox`);
    seq += 1;
    const phone = `+91975005${String(1000 + seq)}`;
    const u = await ensureUser(t(), {
      firebaseUid: `fb-combo-${String(seq)}`,
      phone,
      email: null,
      emailVerified: false,
    });
    if (c.consent)
      await db.insert(s.consents).values({
        userId: u.id,
        purpose: 'marketing',
        granted: true,
        noticeVersion: 'v',
        source: 'account_privacy',
      });
    const fresh = (await db.select().from(s.users).where(eq(s.users.id, u.id)))[0]!;
    await updateProfile(t(), {
      userId: u.id,
      expectedVersion: fresh.version,
      patch: { name: 'Combo Person' },
    });
    const rows = await db
      .select()
      .from(s.notificationOutbox)
      .where(
        and(
          eq(s.notificationOutbox.channel, 'whatsapp'),
          sql`${s.notificationOutbox.templateKey} in ('account.welcome','account.ready','account.ready_photo')`,
        ),
      );
    return rows.map((r) => r.templateKey);
  }

  const cases: [string, Cfg, string[]][] = [
    [
      'both on, fuller one is marketing and no consent: the plain one',
      { welcome: 'marketing', ready: 'utility', consent: false },
      ['account.ready'],
    ],
    [
      'both on, fuller one is marketing and consent given: only the fuller one',
      { welcome: 'marketing', ready: 'utility', consent: true },
      ['account.welcome'],
    ],
    ['fuller one off, plain one on', { welcome: 'off', ready: 'utility', consent: false }, ['account.ready']],
    ['both off', { welcome: 'off', ready: 'off', consent: false }, []],
    [
      'plain one recategorised to marketing, fuller off, no consent',
      { welcome: 'off', ready: 'marketing', consent: false },
      [],
    ],
    [
      'plain one marketing, fuller off, consent given',
      { welcome: 'off', ready: 'marketing', consent: true },
      ['account.ready'],
    ],
    ['both marketing, no consent', { welcome: 'marketing', ready: 'marketing', consent: false }, []],
    [
      'fuller one back to utility: it goes, the plain one does not also go',
      { welcome: 'utility', ready: 'utility', consent: false },
      ['account.welcome'],
    ],
    [
      'fuller one not approved yet (marketing), plain one approved',
      { welcome: 'pending', ready: 'utility', consent: true },
      ['account.ready'],
    ],
    [
      'plain one not approved yet, fuller one marketing without consent',
      { welcome: 'marketing', ready: 'pending', consent: false },
      [],
    ],
    ['neither approved', { welcome: 'pending', ready: 'pending', consent: true }, []],
    [
      'fuller one marketing, no consent, utility picture welcome on: the utility picture welcome (not the plain one)',
      { welcome: 'marketing', ready: 'utility', photo: 'utility', consent: false },
      ['account.ready_photo'],
    ],
    [
      'the picture welcome is marketing too (Meta), no consent: the utility picture welcome',
      { welcome: 'off', ready: 'utility', photo: 'utility', consent: false },
      ['account.ready_photo'],
    ],
    [
      'utility picture welcome off: falls back to the plain one',
      { welcome: 'marketing', ready: 'utility', photo: 'off', consent: false },
      ['account.ready'],
    ],
    [
      'utility picture welcome not approved yet: the plain one',
      { welcome: 'off', ready: 'utility', photo: 'pending', consent: false },
      ['account.ready'],
    ],
    [
      'utility picture welcome recategorised to marketing, no consent: the plain one',
      { welcome: 'off', ready: 'utility', photo: 'marketing', consent: false },
      ['account.ready'],
    ],
    [
      'fuller one marketing with consent: it still wins over the utility picture welcome',
      { welcome: 'marketing', ready: 'utility', photo: 'utility', consent: true },
      ['account.welcome'],
    ],
    [
      'all four on and utility: only the first (picture welcome rules the order)',
      { welcome: 'utility', ready: 'utility', photo: 'utility', consent: false },
      ['account.welcome'],
    ],
  ];
  it.each(cases)('%s', async (_name, cfg, expected) => {
    expect(await signUpWith(cfg)).toEqual(expected);
  });

  it('a number that opted out gets neither, and the plain one is also re-checked at send time', async () => {
    await configure({ welcome: 'off', ready: 'utility', consent: false });
    await db.execute(sql`delete from notification_outbox`);
    const phone = '+919750099001';
    await applyWhatsAppOptMessage(t(), { phone, message: 'stop_notifications' });
    const u = await ensureUser(t(), {
      firebaseUid: 'fb-combo-optout',
      phone,
      email: null,
      emailVerified: false,
    });
    const fresh = (await db.select().from(s.users).where(eq(s.users.id, u.id)))[0]!;
    await updateProfile(t(), { userId: u.id, expectedVersion: fresh.version, patch: { name: 'No Thanks' } });
    expect(
      await db.select().from(s.notificationOutbox).where(eq(s.notificationOutbox.recipientUserId, u.id)),
    ).toHaveLength(0);
    // Send time: Meta moves it to marketing after it was queued.
    await configure({ welcome: 'off', ready: 'utility', consent: false });
    const v = await person();
    expect(
      await welcomeStillAllowed(t(), {
        recipientUserId: v.userId,
        locale: 'en',
        templateKey: 'account.ready',
      }),
    ).toBe(true);
    await configure({ welcome: 'off', ready: 'marketing', consent: false });
    expect(
      await welcomeStillAllowed(t(), {
        recipientUserId: v.userId,
        locale: 'en',
        templateKey: 'account.ready',
      }),
    ).toBe(false);
  });
});

describe('each welcome is judged by ITS OWN live category (the two templates in different categories)', () => {
  const events = ['account.welcome', 'account.ready'] as const;
  const cats = ['utility', 'marketing', 'unknown'] as const;
  let n2 = 0;

  async function setUp(event: (typeof events)[number], cat: (typeof cats)[number]) {
    const other = events.find((e) => e !== event)!;
    // The OTHER template gets a category that would give the opposite answer if it were used by mistake.
    const otherCat = cat === 'utility' ? 'marketing' : 'utility';
    const statuses: Record<string, { en: string; hi: string }> = {
      [event]: { en: 'approved', hi: 'approved' },
      [other]: { en: 'approved', hi: 'approved' },
    };
    const categories: Record<string, { en: string; hi: string }> = {
      [other]: { en: otherCat, hi: otherCat },
      ...(cat === 'unknown' ? {} : { [event]: { en: cat, hi: cat } }),
    };
    for (const key of events)
      for (const locale of ['en', 'hi'] as const)
        await db
          .insert(s.notificationTemplates)
          .values({ key, channel: 'whatsapp', locale, body: 'x {{1}}', enabled: key === event })
          .onConflictDoUpdate({
            target: [
              s.notificationTemplates.key,
              s.notificationTemplates.channel,
              s.notificationTemplates.locale,
            ],
            set: { enabled: key === event },
          });
    await saveWhatsAppTemplateStatuses(t(), statuses, new Date(), categories);
  }

  const table = events.flatMap((e) =>
    cats.flatMap((c) => [true, false].map((consent) => [e, c, consent] as const)),
  );
  it.each(table)(
    '%s, category %s, consent %s: queue and send agree with its own category',
    async (event, cat, consent) => {
      await setUp(event, cat);
      const allowed = cat === 'utility' || consent;
      // Send time.
      const v = await person();
      if (consent)
        await db.insert(s.consents).values({
          userId: v.userId,
          purpose: 'marketing',
          granted: true,
          noticeVersion: 'v',
          source: 'account_privacy',
        });
      expect(
        await welcomeStillAllowed(t(), { recipientUserId: v.userId, locale: 'en', templateKey: event }),
      ).toBe(allowed);
      expect(
        await welcomeStillAllowed(t(), { recipientUserId: v.userId, locale: 'hi', templateKey: event }),
      ).toBe(allowed);
      // Queue time: a new sign-up.
      await db.execute(sql`delete from notification_outbox`);
      n2 += 1;
      const u = await ensureUser(t(), {
        firebaseUid: `fb-own-${String(n2)}`,
        phone: `+91976006${String(1000 + n2)}`,
        email: null,
        emailVerified: false,
      });
      if (consent)
        await db.insert(s.consents).values({
          userId: u.id,
          purpose: 'marketing',
          granted: true,
          noticeVersion: 'v',
          source: 'account_privacy',
        });
      const fresh = (await db.select().from(s.users).where(eq(s.users.id, u.id)))[0]!;
      await updateProfile(t(), {
        userId: u.id,
        expectedVersion: fresh.version,
        patch: { name: 'Own Category' },
      });
      const rows = await db
        .select()
        .from(s.notificationOutbox)
        .where(sql`${s.notificationOutbox.templateKey} in ('account.welcome','account.ready')`);
      expect(rows.map((r) => r.templateKey)).toEqual(allowed ? [event] : []);
    },
  );
});

describe('skipped opt-out rows are not delivery failures; only welcomes get the extra send-time check', () => {
  it('opsOutboxFailedLastHour and the usage failed count leave out recipient_opted_out', async () => {
    const p = await person();
    await db.execute(sql`delete from notification_outbox`);
    const base = {
      channel: 'whatsapp',
      recipientUserId: p.userId,
      recipient: p.phone,
      templateKey: 'quote.message',
      locale: 'en',
      payload: {},
      status: 'failed',
    } as const;
    await db.insert(s.notificationOutbox).values([
      { ...base, dedupeKey: `skip:${randomUUID()}`, lastError: 'recipient_opted_out' },
      { ...base, dedupeKey: `real:${randomUUID()}`, lastError: 'meta_131026' },
    ]);
    expect(await opsOutboxFailedLastHour(t(), new Date())).toBe(1);
    expect((await whatsAppUsage(t(), { since: new Date(Date.now() - 3_600_000) })).failed).toBe(1);
  });

  it('isWelcomeEvent names exactly the two welcomes', () => {
    expect(isWelcomeEvent('account.welcome')).toBe(true);
    expect(isWelcomeEvent('account.ready')).toBe(true);
    expect(isWelcomeEvent('order.confirmed')).toBe(false);
  });

  it('a staff member with orders:route gets one notice when a rider switches off on the website; the audit row has no number', async () => {
    await syncRbacCatalogue(t());
    const mgr = await person();
    await grantRole(t(), { userId: mgr.userId, role: 'ops_manager', grantedBy: null });
    const rider = await person();
    await grantRole(t(), { userId: rider.userId, role: 'delivery_agent', grantedBy: null });
    await setNoticePreferences(t(), rider.userId, { whatsappUpdates: false }, 'v1');
    const got = (
      await db.select().from(s.notifications).where(eq(s.notifications.userId, mgr.userId))
    ).filter((n) => n.kind === 'staff.partner_whatsapp_off');
    expect(got.length).toBeGreaterThanOrEqual(1);
    const audit = await db
      .select()
      .from(s.auditLog)
      .where(sql`entity_id = ${rider.userId} and action = 'notification_preference.whatsapp_changed'`);
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toContain(rider.phone.slice(3));
    // A customer switching off tells no one.
    const cust = await person();
    const before = (await db.select().from(s.notifications).where(eq(s.notifications.userId, mgr.userId)))
      .length;
    await setNoticePreferences(t(), cust.userId, { whatsappUpdates: false }, 'v1');
    expect(
      (await db.select().from(s.notifications).where(eq(s.notifications.userId, mgr.userId))).length,
    ).toBe(before);
  });
});

describe('the staff notice does not flood: one open per partner, one per IST day, resolved on switch-on, city scoped', () => {
  const notices = async (staffId: string) =>
    (await db.select().from(s.notifications).where(eq(s.notifications.userId, staffId))).filter(
      (n) => n.kind === 'staff.partner_whatsapp_off',
    );

  it('50 quick toggles by a rider give one notice and end in the right state; switching on resolves it', async () => {
    await syncRbacCatalogue(t());
    const mgr = await person();
    await grantRole(t(), { userId: mgr.userId, role: 'ops_manager', grantedBy: null });
    const rider = await person();
    await grantRole(t(), { userId: rider.userId, role: 'delivery_agent', grantedBy: null });
    for (let i = 0; i < 50; i += 1)
      await setNoticePreferences(t(), rider.userId, { whatsappUpdates: i % 2 === 1 }, 'v1');
    // i = 49 is the last: on. One notice only (the day's dedupe key), and it ended resolved by the last "on".
    expect((await getNoticePreferences(t(), rider.userId)).whatsappUpdates).toBe(true);
    const all = await notices(mgr.userId);
    expect(all).toHaveLength(1);
    expect(all[0]?.resolvedAt).not.toBeNull();
    // A new "off" the same IST day makes no second notice (at most one a day).
    await setNoticePreferences(t(), rider.userId, { whatsappUpdates: false }, 'v1');
    expect(await notices(mgr.userId)).toHaveLength(1);
  });

  it('while an unresolved notice exists no other is made (another day, still open)', async () => {
    await syncRbacCatalogue(t());
    const mgr = await person();
    await grantRole(t(), { userId: mgr.userId, role: 'ops_manager', grantedBy: null });
    const rider = await person();
    await grantRole(t(), { userId: rider.userId, role: 'delivery_agent', grantedBy: null });
    await setNoticePreferences(t(), rider.userId, { whatsappUpdates: false }, 'v1');
    const [first] = await notices(mgr.userId);
    // Pretend it is the next day: the dedupe key would allow a new one, but the first is still open.
    await db.execute(sql`update notifications set dedupe_key = dedupe_key || 'old' where id = ${first!.id}`);
    await db.execute(
      sql`update notification_preferences set enabled = true where user_id = ${rider.userId} and channel = 'whatsapp'`,
    );
    await setNoticePreferences(t(), rider.userId, { whatsappUpdates: false }, 'v1');
    expect((await notices(mgr.userId)).filter((n) => n.resolvedAt === null)).toHaveLength(1);
  });
});

describe("a notice problem never undoes an opt-out; off, on, off reopens the day's notice quietly", () => {
  async function pair() {
    await syncRbacCatalogue(t());
    const mgr = await person();
    await grantRole(t(), { userId: mgr.userId, role: 'ops_manager', grantedBy: null });
    const rider = await person();
    await grantRole(t(), { userId: rider.userId, role: 'delivery_agent', grantedBy: null });
    return { mgr, rider };
  }
  const mine = async (staffId: string) =>
    (await db.select().from(s.notifications).where(eq(s.notifications.userId, staffId))).filter(
      (n) => n.kind === 'staff.partner_whatsapp_off',
    );

  it('the notice insert fails: the choice, the audit row and the number entry are still stored', async () => {
    const { rider } = await pair();
    resetOptOutReportThrottle();
    const codes: string[] = [];
    configureNumberIndex(TEST_KEYRING, (c) => codes.push(c));
    await db.execute(
      sql`alter table notifications add constraint tmp_no_partner_off check (kind <> 'staff.partner_whatsapp_off') not valid`,
    );
    try {
      const r = await applyWhatsAppOptMessage(t(), {
        phone: rider.phone,
        message: 'stop_notifications',
        at: new Date(Date.now() - 5000),
      });
      expect(r).toMatchObject({ on: false, changed: true, stale: false });
    } finally {
      await db.execute(sql`alter table notifications drop constraint tmp_no_partner_off`);
      configureNumberIndex(TEST_KEYRING, () => undefined);
    }
    expect(codes).toContain('optout_notice_failed');
    expect((await getNoticePreferences(t(), rider.userId)).whatsappUpdates).toBe(false);
    expect(await numberOptedOut(t(), rider.phone)).toBe(true);
    const audit = await db
      .select()
      .from(s.auditLog)
      .where(sql`entity_id = ${rider.userId} and action = 'notification_preference.whatsapp_changed'`);
    expect(audit).toHaveLength(1);
  });

  it('off, on, off on one day: one notice row, unresolved again after the second off', async () => {
    const { mgr, rider } = await pair();
    await setNoticePreferences(t(), rider.userId, { whatsappUpdates: false }, 'v1');
    const [first] = await mine(mgr.userId);
    await setNoticePreferences(t(), rider.userId, { whatsappUpdates: true }, 'v1');
    expect((await mine(mgr.userId))[0]?.resolvedAt).not.toBeNull();
    await setNoticePreferences(t(), rider.userId, { whatsappUpdates: false }, 'v1');
    const rows = await mine(mgr.userId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(first!.id);
    expect(rows[0]?.resolvedAt).toBeNull();
    expect(rows[0]?.readAt).toBeNull();
  });
});

describe('the choice depends on nothing else (roles, audit, events, notice), on either door', () => {
  beforeEach(() => {
    resetOptOutReportThrottle();
  });
  const doors = {
    whatsapp: (p: { userId: string; phone: string }) =>
      applyWhatsAppOptMessage(t(), {
        phone: p.phone,
        message: 'stop_notifications',
        at: new Date(Date.now() - 5000),
      }),
    website: (p: { userId: string }) => setNoticePreferences(t(), p.userId, { whatsappUpdates: false }, 'v1'),
  } as const;
  const stored = async (p: { userId: string; phone: string }) => {
    expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(false);
    expect(await numberOptedOut(t(), p.phone)).toBe(true);
  };

  it.each(['whatsapp', 'website'] as const)(
    '%s: roles cannot be read: the list is empty and the choice is stored',
    async (door) => {
      const p = await person();
      const codes: string[] = [];
      configureNumberIndex(TEST_KEYRING, (c) => codes.push(c));
      await db.execute(sql`alter table user_roles rename to user_roles_x`);
      try {
        await doors[door](p);
      } finally {
        await db.execute(sql`alter table user_roles_x rename to user_roles`);
        configureNumberIndex(TEST_KEYRING, () => undefined);
      }
      await stored(p);
      expect(codes).toContain('optout_roles_failed');
    },
  );

  it.each(['whatsapp', 'website'] as const)(
    '%s: the audit row fails twice: the choice is committed and optout_audit_failed is reported',
    async (door) => {
      const p = await person();
      const codes: string[] = [];
      configureNumberIndex(TEST_KEYRING, (c) => codes.push(c));
      await db.execute(
        sql`alter table audit_log add constraint tmp_no_wa_audit check (action <> 'notification_preference.whatsapp_changed') not valid`,
      );
      try {
        await doors[door](p);
      } finally {
        await db.execute(sql`alter table audit_log drop constraint tmp_no_wa_audit`);
        configureNumberIndex(TEST_KEYRING, () => undefined);
      }
      await stored(p);
      expect(codes).toContain('optout_audit_failed');
      expect(
        await db
          .select()
          .from(s.auditLog)
          .where(sql`entity_id = ${p.userId} and action = 'notification_preference.whatsapp_changed'`),
      ).toHaveLength(0);
    },
  );

  it('a reported code is throttled: a failing step cannot flood the log', () => {
    const seen: string[] = [];
    configureNumberIndex(TEST_KEYRING, (c) => seen.push(c));
    try {
      for (let i = 0; i < 20; i += 1) reportOptOutCode('optout_test_code_throttle');
    } finally {
      configureNumberIndex(TEST_KEYRING, () => undefined);
    }
    expect(seen).toEqual(['optout_test_code_throttle']);
  });

  it('the staff notice names the partner (public name and kind, never the number) and links to it in Partners', async () => {
    await syncRbacCatalogue(t());
    const mgr = await person();
    await grantRole(t(), { userId: mgr.userId, role: 'ops_manager', grantedBy: null });
    const mech = await person();
    await db.update(s.users).set({ name: 'Ravi Mechanic' }).where(eq(s.users.id, mech.userId));
    await grantRole(t(), { userId: mech.userId, role: 'mechanic', grantedBy: null });
    await setNoticePreferences(t(), mech.userId, { whatsappUpdates: false }, 'v1');
    const [n] = (
      await db.select().from(s.notifications).where(eq(s.notifications.userId, mgr.userId))
    ).filter((x) => x.kind === 'staff.partner_whatsapp_off');
    expect(n?.body).toContain('Ravi Mechanic (mechanic)');
    expect(n?.link).toBe(`/admin/partners?partner=${mech.userId}`);
    expect(JSON.stringify(n)).not.toContain(mech.phone.slice(3));
  });

  it('welcome skips and opt-out skips are counted apart and neither is a delivery failure', async () => {
    const p = await person();
    await db.execute(sql`delete from notification_outbox`);
    const base = {
      channel: 'whatsapp',
      recipientUserId: p.userId,
      recipient: p.phone,
      templateKey: 'quote.message',
      locale: 'en',
      payload: {},
      status: 'failed',
    } as const;
    await db.insert(s.notificationOutbox).values([
      { ...base, dedupeKey: `o:${randomUUID()}`, lastError: 'recipient_opted_out' },
      { ...base, dedupeKey: `w:${randomUUID()}`, lastError: 'welcome_not_allowed' },
      { ...base, dedupeKey: `s:${randomUUID()}`, status: 'sent' },
    ]);
    expect(await opsWhatsAppSkipStats(t(), new Date())).toEqual({ total: 3, optedOut: 1, welcomeSkipped: 1 });
    expect(await opsOutboxFailedLastHour(t(), new Date())).toBe(0);
  });
});

describe('the analytics event can never undo a number-only opt-out or an adoption; a missing shop is a neutral "partner"', () => {
  it('the event insert fails: the number-only stop and the adoption are still stored', async () => {
    resetOptOutReportThrottle();
    const codes: string[] = [];
    configureNumberIndex(TEST_KEYRING, (c) => codes.push(c));
    await db.execute(
      sql`alter table events add constraint tmp_no_pref_event check (event <> 'notification_preference_changed') not valid`,
    );
    try {
      const phone = '+919760099001';
      const r = await applyWhatsAppOptMessage(t(), {
        phone,
        message: 'stop_notifications',
        at: new Date(Date.now() - 5000),
      });
      expect(r).toMatchObject({ scope: 'number', on: false, changed: true });
      expect(await numberOptedOut(t(), phone)).toBe(true);
      const u = await ensureUser(t(), {
        firebaseUid: 'fb-event-fail',
        phone,
        email: null,
        emailVerified: false,
      });
      expect((await getNoticePreferences(t(), u.id)).whatsappUpdates).toBe(false);
    } finally {
      await db.execute(sql`alter table events drop constraint tmp_no_pref_event`);
      configureNumberIndex(TEST_KEYRING, () => undefined);
    }
    expect(codes).toContain('optout_event_failed');
  });

  it('a shop account whose shop cannot be found is not called a mechanic', async () => {
    const p = await person();
    const ident = await partnerIdentity(t(), p.userId, ['shop']);
    expect(ident.kind).toBe('partner');
    const mech = await partnerIdentity(t(), p.userId, ['mechanic']);
    expect(mech.kind).toBe('mechanic');
  });
});

describe('every welcome template passes the same send-time gate', () => {
  it.each(WELCOME_TEMPLATE_KEYS.map((k) => [k] as const))(
    '%s: counted as a welcome, and MARKETING needs the consent',
    async (key) => {
      expect(isWelcomeEvent(key)).toBe(true);
      await enable(key);
      await db
        .update(s.notificationTemplates)
        .set({ enabled: true })
        .where(and(eq(s.notificationTemplates.key, key), eq(s.notificationTemplates.channel, 'whatsapp')));
      const p = await person();
      await saveWhatsAppTemplateStatuses(t(), { [key]: { en: 'approved', hi: 'approved' } }, new Date(), {
        [key]: { en: 'marketing', hi: 'marketing' },
      });
      expect(
        await welcomeStillAllowed(t(), { recipientUserId: p.userId, locale: 'en', templateKey: key }),
      ).toBe(false);
      await saveWhatsAppTemplateStatuses(t(), { [key]: { en: 'approved', hi: 'approved' } }, new Date(), {
        [key]: { en: 'utility', hi: 'utility' },
      });
      expect(
        await welcomeStillAllowed(t(), { recipientUserId: p.userId, locale: 'en', templateKey: key }),
      ).toBe(true);
      await saveWhatsAppTemplateStatuses(t(), { [key]: { en: 'approved', hi: 'approved' } }, new Date());
      // Unknown category counts as marketing (fail closed).
      expect(
        await welcomeStillAllowed(t(), { recipientUserId: p.userId, locale: 'en', templateKey: key }),
      ).toBe(false);
    },
  );
});

describe('customer welcome order: picture welcome, then the fuller one, then the plain one; at most one per account', () => {
  type St = 'off' | 'utility' | 'marketing' | 'pending';
  const keys = ['account.welcome_photo', 'account.welcome', 'account.ready'] as const;
  let n3 = 0;

  async function signUpWith(states: Record<(typeof keys)[number], St>, consent: boolean) {
    const statuses: Record<string, { en: string; hi: string }> = {};
    const categories: Record<string, { en: string; hi: string }> = {};
    for (const key of keys) {
      const v = states[key];
      for (const locale of ['en', 'hi'] as const)
        await db
          .insert(s.notificationTemplates)
          .values({ key, channel: 'whatsapp', locale, body: 'x {{1}}', enabled: v !== 'off' })
          .onConflictDoUpdate({
            target: [
              s.notificationTemplates.key,
              s.notificationTemplates.channel,
              s.notificationTemplates.locale,
            ],
            set: { enabled: v !== 'off' },
          });
      const st = v === 'pending' ? 'pending' : 'approved';
      statuses[key] = { en: st, hi: st };
      const cat = v === 'marketing' ? 'marketing' : 'utility';
      categories[key] = { en: cat, hi: cat };
    }
    await saveWhatsAppTemplateStatuses(t(), statuses, new Date(), categories);
    await db.execute(sql`delete from notification_outbox`);
    n3 += 1;
    const u = await ensureUser(t(), {
      firebaseUid: `fb-photo-${String(n3)}`,
      phone: `+91977007${String(1000 + n3)}`,
      email: null,
      emailVerified: false,
    });
    if (consent)
      await db.insert(s.consents).values({
        userId: u.id,
        purpose: 'marketing',
        granted: true,
        noticeVersion: 'v',
        source: 'account_privacy',
      });
    const fresh = (await db.select().from(s.users).where(eq(s.users.id, u.id)))[0]!;
    await updateProfile(t(), {
      userId: u.id,
      expectedVersion: fresh.version,
      patch: { name: 'Photo Person' },
    });
    return db
      .select()
      .from(s.notificationOutbox)
      .where(
        sql`${s.notificationOutbox.templateKey} in ('account.welcome_photo','account.welcome','account.ready','account.mechanic_welcome')`,
      );
  }

  const all = (v: St): Record<(typeof keys)[number], St> => ({
    'account.welcome_photo': v,
    'account.welcome': v,
    'account.ready': v,
  });
  const cases: [string, Record<(typeof keys)[number], St>, boolean, string[]][] = [
    ['all three on and utility: the picture welcome only', all('utility'), false, ['account.welcome_photo']],
    [
      'picture one is marketing without consent: falls to the fuller one only if allowed, else the plain one',
      { ...all('utility'), 'account.welcome_photo': 'marketing', 'account.welcome': 'marketing' },
      false,
      ['account.ready'],
    ],
    [
      'picture one is marketing with consent: it still goes, alone',
      { ...all('utility'), 'account.welcome_photo': 'marketing' },
      true,
      ['account.welcome_photo'],
    ],
    [
      'picture one off: the fuller one',
      { ...all('utility'), 'account.welcome_photo': 'off' },
      false,
      ['account.welcome'],
    ],
    [
      'picture one not approved yet: the fuller one',
      { ...all('utility'), 'account.welcome_photo': 'pending' },
      false,
      ['account.welcome'],
    ],
    ['all off', all('off'), false, []],
    ['all marketing, no consent', all('marketing'), false, []],
    ['all marketing, consent: the picture welcome only', all('marketing'), true, ['account.welcome_photo']],
  ];
  it.each(cases)('%s', async (_n, states, consent, expected) => {
    const rows = await signUpWith(states, consent);
    expect(rows.map((r) => r.templateKey)).toEqual(expected);
    if (expected[0] === 'account.welcome_photo')
      expect(rows[0]?.payload).toMatchObject({ name: 'Photo', image: 'key' });
    for (const r of rows) expect(r.dedupeKey).toMatch(/^account\.welcome:.+:whatsapp$/);
  });
});

describe('website changes keep full precision and order; off wins a tie only against a WhatsApp message (2026-12-18)', () => {
  const sec = Math.floor((Date.now() - 60_000) / 1000) * 1000;
  const web = (p: { userId: string }, on: boolean, ms: number) =>
    setWhatsAppUpdates(t(), p.userId, on, 'account', new Date(sec + ms));
  const state = async (p: { userId: string; phone: string }) => ({
    on: (await getNoticePreferences(t(), p.userId)).whatsappUpdates,
    off: await numberOptedOut(t(), p.phone),
  });

  it('off then on inside one second (different milliseconds): the later request wins, both records', async () => {
    const p = await person();
    await web(p, false, 100);
    await web(p, true, 200);
    expect(await state(p)).toEqual({ on: true, off: false });
    await web(p, false, 300);
    expect(await state(p)).toEqual({ on: false, off: true });
  });

  it('50 toggles in one second end on the last one, even in the same millisecond', async () => {
    const p = await person();
    for (let i = 0; i < 50; i += 1) await web(p, i % 2 === 1, 10 + Math.floor(i / 5));
    expect(await state(p)).toEqual({ on: true, off: false });
  });

  it('a website change older than the stored one is still stale', async () => {
    const p = await person();
    await web(p, false, 500);
    expect((await web(p, true, 400)).stale).toBe(true);
    expect((await state(p)).on).toBe(false);
  });

  it('a WhatsApp stop in the same second as a website "on": off wins; a website "on" after a WhatsApp stop in the same second: off wins', async () => {
    const a = await person();
    await web(a, true, 250);
    expect(
      (
        await applyWhatsAppOptMessage(t(), {
          phone: a.phone,
          message: 'stop_notifications',
          at: new Date(sec),
        })
      ).stale,
    ).toBe(false);
    expect((await state(a)).on).toBe(false);
    const b = await person();
    await applyWhatsAppOptMessage(t(), { phone: b.phone, message: 'stop_notifications', at: new Date(sec) });
    await web(b, true, 700);
    expect((await state(b)).on).toBe(false);
  });

  it('a website time is never a whole second', () => {
    expect(websiteTime(new Date(sec)).getTime() % 1000).toBe(1);
    expect(websiteTime(new Date(sec + 5)).getTime()).toBe(sec + 5);
  });
});
