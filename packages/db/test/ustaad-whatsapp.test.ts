/**
 * Mechanic Network WhatsApp with the anti-spam cooldown (founder 2026-12-01): the log (outbox rows are the history),
 * idempotency per decision, coalescing into one message with a count, the worker release, the quiet hours, the
 * "member opened the network" skip and the closed gates. The pure rules are in
 * `packages/shared/test/ustaad-whatsapp-policy.test.ts`. Times are fixed (IST) and outbox rows are re-stamped to them.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import {
  ensureUser,
  joinUstaad,
  releaseUstaadWhatsAppHolds,
  sendUstaadWhatsApp,
  syncRbacCatalogue,
  touchUstaadMemberActive,
  type Tx,
} from '../src/repo';
import { events as evt } from '../src/repo/events';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
const ist = (iso: string): Date => new Date(`${iso}+05:30`);
const DAY = '2027-03-10';
const at = (hhmm: string, day = DAY): Date => ist(`${day}T${hhmm}:00`);
const stamped = new Set<string>();
let n = 0;

const EVENTS = [
  'ustaad.verified',
  'ustaad.verification_update',
  'ustaad.message_request',
  'ustaad.question_answered',
  'ustaad.account_notice',
];

async function enable(key: string) {
  for (const locale of ['en', 'hi'] as const)
    await db
      .insert(s.notificationTemplates)
      .values({ key, channel: 'whatsapp', locale, body: 'x', enabled: true })
      .onConflictDoNothing();
}

async function member(language: 'en' | 'hi' = 'en') {
  n += 1;
  const id = String(n).padStart(4, '0');
  const user = await ensureUser(db, {
    firebaseUid: `ustaad-wa-${id}`,
    phone: `+9196500${id.padStart(5, '0')}`,
    email: `ustaad-wa-${id}@example.com`,
    emailVerified: true,
  });
  await db.update(s.users).set({ language }).where(eq(s.users.id, user.id));
  await joinUstaad(
    t(),
    { userId: user.id },
    {
      track: 'ustaad',
      specialities: ['two_wheeler'] as never,
      displayName: `Wa ${id}`,
      showGarage: false,
      pincode: '492001',
      areaLabel: 'Pandri',
      yearsClaimed: 5,
      workPlace: 'shop',
      verifyMethods: [],
      consents: {
        ustaad_profile: true,
        ustaad_directory: false,
        ustaad_training: false,
        ustaad_offers: false,
      },
      turnstileToken: 'human-token-123',
    },
    { via: 'ustaad' },
  );
  return user.id;
}

const outbox = (userId: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(
      and(
        eq(s.notificationOutbox.channel, 'whatsapp'),
        eq(s.notificationOutbox.recipientUserId, userId),
        inArray(s.notificationOutbox.templateKey, EVENTS),
      ),
    );

/** Outbox rows carry the database clock; move the new ones to the test's clock so the cooldown sees them. */
async function stamp(userId: string, when: Date) {
  for (const r of await outbox(userId)) {
    if (stamped.has(r.id)) continue;
    stamped.add(r.id);
    await db.update(s.notificationOutbox).set({ createdAt: when }).where(eq(s.notificationOutbox.id, r.id));
  }
}

const holds = (userId: string) =>
  db.select().from(s.ustaadWhatsappHolds).where(eq(s.ustaadWhatsappHolds.userId, userId));

const decisions = async (userId: string) =>
  (
    await db
      .select({ props: evt.props })
      .from(evt)
      .where(and(eq(evt.event, 'ustaad_whatsapp_decision'), eq(evt.userId, userId)))
  ).map((r) => r.props as { kind: string; action: string; reason: string; count: number });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
  await db.insert(s.ustaadReachCities).values({ cityId: f.raipur });
  for (const e of EVENTS) await enable(e);
});

afterAll(async () => {
  await client.close();
});

describe('chatty kinds: cooldown, coalesce, one message with the count', () => {
  it('sends the first request, holds the next, counts the burst and releases ONE message at the end of the window', async () => {
    const u = await member();
    expect(await sendUstaadWhatsApp(t(), { kind: 'message_request', userId: u, now: at('12:00') })).toBe(
      'sent',
    );
    await stamp(u, at('12:00'));
    expect(await sendUstaadWhatsApp(t(), { kind: 'message_request', userId: u, now: at('13:00') })).toBe(
      'held',
    );
    expect(await sendUstaadWhatsApp(t(), { kind: 'message_request', userId: u, now: at('14:00') })).toBe(
      'coalesced',
    );
    expect(await sendUstaadWhatsApp(t(), { kind: 'message_request', userId: u, now: at('14:30') })).toBe(
      'coalesced',
    );
    const [hold] = await holds(u);
    expect(hold?.pendingCount).toBe(3);
    expect(hold?.releaseAt).toEqual(at('18:00'));

    // Too early: nothing leaves.
    expect((await releaseUstaadWhatsAppHolds(t(), { now: at('17:59') })).sent).toBe(0);
    expect(await outbox(u)).toHaveLength(1);

    // The window ends: one message carrying the count, the hold is gone.
    expect((await releaseUstaadWhatsAppHolds(t(), { now: at('18:00') })).sent).toBe(1);
    const rows = await outbox(u);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => (r.payload as { count?: number }).count).sort()).toEqual([1, 3]);
    expect(await holds(u)).toHaveLength(0);
    expect((await decisions(u)).map((d) => `${d.action}:${d.reason}`)).toEqual([
      'sent:ok',
      'held:cooldown',
      'coalesced:cooldown',
      'coalesced:cooldown',
      'sent:ok',
    ]);
    // A second sweep finds nothing and sends nothing more.
    expect((await releaseUstaadWhatsAppHolds(t(), { now: at('18:05') })).sent).toBe(0);
    expect(await outbox(u)).toHaveLength(2);
  });

  it('nothing is sent when the member opened the network after the events (and at night it waits for morning first)', async () => {
    const u = await member();
    await sendUstaadWhatsApp(t(), { kind: 'question_answered', userId: u, now: at('10:00') });
    await stamp(u, at('10:00'));
    // 22:00 IST is in the quiet hours: held to 08:00 the next day, not dropped.
    expect(await sendUstaadWhatsApp(t(), { kind: 'question_answered', userId: u, now: at('22:00') })).toBe(
      'held',
    );
    const [hold] = await holds(u);
    expect(hold?.releaseAt).toEqual(at('08:00', '2027-03-11'));
    // The member opens the network at 07:00 (after the event): the morning release sends nothing.
    await db
      .update(s.ustaadMembers)
      .set({ lastActiveAt: at('07:00', '2027-03-11') })
      .where(eq(s.ustaadMembers.userId, u));
    expect((await releaseUstaadWhatsAppHolds(t(), { now: at('08:00', '2027-03-11') })).skipped).toBe(1);
    expect(await outbox(u)).toHaveLength(1);
    expect(await holds(u)).toHaveLength(0);
    expect((await decisions(u)).at(-1)).toMatchObject({ action: 'skipped', reason: 'seen' });
  });

  it('skips while the member is in the app right now', async () => {
    const u = await member();
    await db
      .update(s.ustaadMembers)
      .set({ lastActiveAt: at('11:55') })
      .where(eq(s.ustaadMembers.userId, u));
    expect(await sendUstaadWhatsApp(t(), { kind: 'message_request', userId: u, now: at('12:00') })).toBe(
      'skipped',
    );
    expect(await outbox(u)).toHaveLength(0);
    expect(await holds(u)).toHaveLength(0);
  });

  it('the Hindi member gets the count in a Hindi-language message row', async () => {
    const u = await member('hi');
    await sendUstaadWhatsApp(t(), { kind: 'question_answered', userId: u, now: at('12:00') });
    const [row] = await outbox(u);
    expect(row).toMatchObject({ locale: 'hi', templateKey: 'ustaad.question_answered' });
    expect(row?.payload).toEqual({ count: 1 });
  });
});

describe('urgent kinds: once per decision, never coalesced', () => {
  it('a decision id sends once however many times it is announced; the words follow the language', async () => {
    const hi = await member('hi');
    expect(
      await sendUstaadWhatsApp(t(), {
        kind: 'verification_update',
        userId: hi,
        subjectKey: 'ver-1:2',
        reason: 'needs_info',
        now: at('12:00'),
      }),
    ).toBe('sent');
    // Replay of the same decision: no second message.
    expect(
      await sendUstaadWhatsApp(t(), {
        kind: 'verification_update',
        userId: hi,
        subjectKey: 'ver-1:2',
        reason: 'needs_info',
        now: at('12:01'),
      }),
    ).toBe('skipped');
    const rows = await outbox(hi);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.payload).toEqual({ reason: 'हमें कुछ और जानकारी चाहिए' });
  });

  it('is not held by the per-kind cooldown, but waits for the morning; a ban goes at night', async () => {
    const u = await member();
    await sendUstaadWhatsApp(t(), { kind: 'verified', userId: u, subjectKey: 'a', now: at('12:00') });
    await stamp(u, at('12:00'));
    expect(
      await sendUstaadWhatsApp(t(), { kind: 'verified', userId: u, subjectKey: 'b', now: at('12:01') }),
    ).toBe('sent');
    // 23:00: a strike notice waits for 08:00, a ban does not.
    expect(
      await sendUstaadWhatsApp(t(), {
        kind: 'account_notice',
        userId: u,
        subjectKey: 'c',
        notice: 'strike',
        now: at('23:00'),
      }),
    ).toBe('held');
    expect(
      await sendUstaadWhatsApp(t(), {
        kind: 'account_notice',
        userId: u,
        subjectKey: 'd',
        notice: 'banned',
        now: at('23:00'),
      }),
    ).toBe('sent');
    expect((await releaseUstaadWhatsAppHolds(t(), { now: at('08:00', '2027-03-11') })).sent).toBe(1);
    const notices = (await outbox(u)).filter((r) => r.templateKey === 'ustaad.account_notice');
    expect(notices.map((r) => (r.payload as { notice: string }).notice).sort()).toEqual([
      'you received a strike',
      'your account is suspended',
    ]);
  });
});

describe('gates', () => {
  it('counts and sends nothing while the event is switched off, the member opted out or has no phone', async () => {
    const off = await member();
    await db
      .update(s.notificationTemplates)
      .set({ enabled: false })
      .where(eq(s.notificationTemplates.key, 'ustaad.message_request'));
    expect(await sendUstaadWhatsApp(t(), { kind: 'message_request', userId: off, now: at('12:00') })).toBe(
      'ignored',
    );
    await db
      .update(s.notificationTemplates)
      .set({ enabled: true })
      .where(eq(s.notificationTemplates.key, 'ustaad.message_request'));
    expect(await holds(off)).toHaveLength(0);

    const optedOut = await member();
    await db
      .insert(s.notificationPreferences)
      .values({ userId: optedOut, channel: 'whatsapp', category: 'transactional', enabled: false });
    expect(
      await sendUstaadWhatsApp(t(), { kind: 'message_request', userId: optedOut, now: at('12:00') }),
    ).toBe('ignored');

    const noPhone = await member();
    await db.update(s.users).set({ phone: null }).where(eq(s.users.id, noPhone));
    expect(
      await sendUstaadWhatsApp(t(), { kind: 'message_request', userId: noPhone, now: at('12:00') }),
    ).toBe('ignored');
    expect(await outbox(optedOut)).toHaveLength(0);
  });

  it('staff can switch the whole thing off in the settings', async () => {
    const u = await member();
    await db
      .insert(s.settings)
      .values({ key: 'ustaad.notify.wa_enabled', value: false })
      .onConflictDoNothing();
    expect(await sendUstaadWhatsApp(t(), { kind: 'message_request', userId: u, now: at('12:00') })).toBe(
      'skipped',
    );
    expect(await outbox(u)).toHaveLength(0);
    await db.delete(s.settings).where(eq(s.settings.key, 'ustaad.notify.wa_enabled'));
  });
});

describe('member activity stamp', () => {
  it('is written at most once a minute', async () => {
    const u = await member();
    await touchUstaadMemberActive(t(), u, at('12:00'));
    await touchUstaadMemberActive(t(), u, new Date(at('12:00').getTime() + 30_000));
    const read = async () =>
      (
        await db
          .select({ a: s.ustaadMembers.lastActiveAt })
          .from(s.ustaadMembers)
          .where(eq(s.ustaadMembers.userId, u))
      )[0]?.a;
    expect(await read()).toEqual(at('12:00'));
    await touchUstaadMemberActive(t(), u, new Date(at('12:00').getTime() + 61_000));
    expect(await read()).toEqual(new Date(at('12:00').getTime() + 61_000));
  });

  it('a visit is not an edit: version and updated_at stay; every other write moves both (migration 0180)', async () => {
    const u = await member();
    const row = async () => {
      const [m] = await db.select().from(s.ustaadMembers).where(eq(s.ustaadMembers.userId, u));
      if (!m) throw new Error('member');
      return m;
    };
    const write = (set: Partial<typeof s.ustaadMembers.$inferInsert>) =>
      db.update(s.ustaadMembers).set(set).where(eq(s.ustaadMembers.userId, u));
    const start = await row();
    await touchUstaadMemberActive(t(), u, at('12:00'));
    const seen = await row();
    expect(seen.lastActiveAt).toEqual(at('12:00'));
    expect([seen.version, seen.updatedAt]).toEqual([start.version, start.updatedAt]);
    // An edit, the same value written again, and a visit written together with an edit (joining again) are all edits.
    await write({ areaLabel: 'Telibandha' });
    await write({ areaLabel: 'Telibandha' });
    await write({ areaLabel: 'Pandri', lastActiveAt: at('13:00') });
    const edited = await row();
    expect(edited.version).toBe(start.version + 3);
    expect(edited.updatedAt.getTime()).toBeGreaterThan(start.updatedAt.getTime());
  });
});
