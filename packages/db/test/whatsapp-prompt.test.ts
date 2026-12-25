/**
 * The occasional WhatsApp opt-in card and the sign-up offers checkbox (founder 2026-12-20; spec 10 "WhatsApp opt-in prompts",
 * spec 01, spec 12): at most one card, frequency rules per person, the STOP-respect floor, accept = the same functions as the
 * Account switches, and the sign-up box records the marketing consent only when ticked and only on the first name save.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import {
  applyWhatsAppOptMessage,
  ensureUser,
  getNoticePreferences,
  hasMarketingConsent,
  respondToWhatsAppPrompt,
  setNoticePreferences,
  setWhatsAppUpdates,
  updateProfile,
  whatsAppPromptFor,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let n = 0;
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-20T10:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * DAY);

async function person() {
  n += 1;
  const phone = `+9197300${String(10_000 + n)}`;
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `fb-prompt-${randomUUID()}`, phone, phoneVerifiedAt: new Date() })
    .returning();
  return { userId: u!.id, phone };
}

/** Updates OFF a long time ago (past the stop-respect floor): the only way the "updates" card is ever eligible. */
async function updatesOffLongAgo(userId: string, days = 120) {
  await db.insert(s.notificationPreferences).values({
    userId,
    channel: 'whatsapp',
    category: 'transactional',
    enabled: false,
    decidedAt: daysAgo(days),
  });
}

/** One delivered order, inserted with the foreign keys relaxed (the prompt only asks whether one exists). */
async function deliveredOrder(userId: string) {
  n += 1;
  const cityId = randomUUID();
  const groupId = randomUUID();
  const code = `MD-RPR-2026-${String(n).padStart(6, '0')}`;
  await db.execute(sql`set session_replication_role = replica`);
  try {
    await db.execute(sql`insert into order_groups (id, code, user_id, city_id, payment_method, subtotal_paise, total_paise, idempotency_key, request_hash)
      values (${groupId}, ${code}, ${userId}, ${cityId}, 'cod', 100, 100, ${`k-${String(n)}`}, 'h')`);
    await db.execute(sql`insert into orders (id, group_id, sub_no, code, user_id, city_id, status, shop_id, shipping_address, pincode, subtotal_paise, total_paise, delivered_at)
      values (${randomUUID()}, ${groupId}, 1, ${`${code}-1`}, ${userId}, ${cityId}, 'delivered', ${randomUUID()}, '{}'::jsonb, '492001', 100, 100, now())`);
  } finally {
    await db.execute(sql`set session_replication_role = origin`);
  }
}

const setSetting = (key: string, value: unknown) =>
  db
    .insert(s.settings)
    .values({ key, value, cityId: null })
    .onConflictDoUpdate({ target: [s.settings.cityId, s.settings.key], set: { value } });

const events = (name: string, userId: string) =>
  db.execute(
    sql`select props from events where event = ${name} and user_id = ${userId} order by occurred_at`,
  ) as unknown as Promise<{ rows: { props: Record<string, unknown> }[] }>;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
});
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  await db.execute(sql`delete from settings where key like 'notifications.optin_%'`);
  await db.execute(sql`delete from whatsapp_optouts`);
});

describe('which card, if any', () => {
  it('nobody is asked who has updates on and no delivered order', async () => {
    const p = await person();
    expect(await whatsAppPromptFor(t(), p.userId, 'account', NOW)).toBeNull();
  });

  it('updates OFF long ago: the updates card, on both surfaces', async () => {
    const p = await person();
    await updatesOffLongAgo(p.userId);
    expect(await whatsAppPromptFor(t(), p.userId, 'order', NOW)).toBe('updates');
    expect(await whatsAppPromptFor(t(), p.userId, 'account', NOW)).toBe('updates');
  });

  it('the updates card comes first when both would apply (one card per page)', async () => {
    const p = await person();
    await updatesOffLongAgo(p.userId);
    await deliveredOrder(p.userId);
    expect(await whatsAppPromptFor(t(), p.userId, 'account', NOW)).toBe('updates');
  });

  it('the offers card needs a delivered order and no marketing consent', async () => {
    const p = await person();
    expect(await whatsAppPromptFor(t(), p.userId, 'account', NOW)).toBeNull();
    await deliveredOrder(p.userId);
    expect(await whatsAppPromptFor(t(), p.userId, 'account', NOW)).toBe('offers');
    await setNoticePreferences(t(), p.userId, { promotions: true }, 'v', 'account_notifications');
    expect(await whatsAppPromptFor(t(), p.userId, 'account', NOW)).toBeNull();
  });

  it('a person without a verified number is never asked', async () => {
    const [u] = await db
      .insert(s.users)
      .values({ firebaseUid: `fb-nophone-${randomUUID()}` })
      .returning();
    await deliveredOrder(u!.id);
    expect(await whatsAppPromptFor(t(), u!.id, 'account', NOW)).toBeNull();
  });

  it('the admin switch turns every card off', async () => {
    const p = await person();
    await updatesOffLongAgo(p.userId);
    await setSetting('notifications.optin_prompt_enabled', false);
    expect(await whatsAppPromptFor(t(), p.userId, 'order', NOW)).toBeNull();
  });
});

describe('STOP is respected for 90 days (hard rule)', () => {
  it('"stop notifications" on WhatsApp: no card of either kind, even with a delivered order and no consent', async () => {
    const p = await person();
    await deliveredOrder(p.userId);
    await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'stop_notifications', at: new Date() });
    // Judged a month later: still inside the window.
    const later = new Date(Date.now() + 30 * DAY);
    expect(await whatsAppPromptFor(t(), p.userId, 'account', later)).toBeNull();
    expect(await whatsAppPromptFor(t(), p.userId, 'order', later)).toBeNull();
  });

  it('the website switch off counts the same; after the window the updates card may return', async () => {
    const p = await person();
    await setWhatsAppUpdates(t(), p.userId, false, 'account');
    expect(await whatsAppPromptFor(t(), p.userId, 'account', new Date(Date.now() + 89 * DAY))).toBeNull();
    // The number's entry decided at the same time, so both records are past the window.
    expect(await whatsAppPromptFor(t(), p.userId, 'account', new Date(Date.now() + 91 * DAY))).toBe(
      'updates',
    );
  });

  it('an off choice with an unknown time counts as recent (fail closed)', async () => {
    const p = await person();
    await db.insert(s.notificationPreferences).values({
      userId: p.userId,
      channel: 'whatsapp',
      category: 'transactional',
      enabled: false,
      decidedAt: null,
    });
    expect(await whatsAppPromptFor(t(), p.userId, 'account', NOW)).toBeNull();
  });

  it('a STOP on WhatsApp within 90 days: no card, neither offers nor updates', async () => {
    const p = await person();
    await deliveredOrder(p.userId);
    expect(await whatsAppPromptFor(t(), p.userId, 'account', new Date())).toBe('offers');
    await applyWhatsAppOptMessage(t(), { phone: p.phone, message: 'bare_stop' });
    expect(await whatsAppPromptFor(t(), p.userId, 'account', new Date(Date.now() + 30 * DAY))).toBeNull();
    expect(await whatsAppPromptFor(t(), p.userId, 'account', new Date(Date.now() + 100 * DAY))).toBe(
      'offers',
    );
  });

  it('a withdrawn offers consent within 90 days: no offers card', async () => {
    const p = await person();
    await deliveredOrder(p.userId);
    await setNoticePreferences(t(), p.userId, { promotions: true }, 'v', 'account_notifications');
    await setNoticePreferences(t(), p.userId, { promotions: false }, 'v', 'account_notifications');
    expect(await whatsAppPromptFor(t(), p.userId, 'account', new Date(Date.now() + 30 * DAY))).toBeNull();
    expect(await whatsAppPromptFor(t(), p.userId, 'account', new Date(Date.now() + 100 * DAY))).toBe(
      'offers',
    );
  });
});

describe('frequency', () => {
  it('shown once: not again within 14 days, again after', async () => {
    const p = await person();
    await updatesOffLongAgo(p.userId);
    await respondToWhatsAppPrompt(
      t(),
      p.userId,
      { kind: 'updates', surface: 'account', action: 'shown' },
      NOW,
    );
    expect(await whatsAppPromptFor(t(), p.userId, 'account', new Date(NOW.getTime() + 13 * DAY))).toBeNull();
    expect(await whatsAppPromptFor(t(), p.userId, 'account', new Date(NOW.getTime() + 15 * DAY))).toBe(
      'updates',
    );
  });

  it('"Not now" twice: rests 90 days, then returns; the admin numbers apply', async () => {
    const p = await person();
    await updatesOffLongAgo(p.userId, 400);
    const at = (d: number) => new Date(NOW.getTime() + d * DAY);
    await respondToWhatsAppPrompt(
      t(),
      p.userId,
      { kind: 'updates', surface: 'account', action: 'shown' },
      at(0),
    );
    await respondToWhatsAppPrompt(
      t(),
      p.userId,
      { kind: 'updates', surface: 'account', action: 'dismiss' },
      at(0),
    );
    expect(await whatsAppPromptFor(t(), p.userId, 'account', at(15))).toBe('updates');
    await respondToWhatsAppPrompt(
      t(),
      p.userId,
      { kind: 'updates', surface: 'account', action: 'shown' },
      at(15),
    );
    await respondToWhatsAppPrompt(
      t(),
      p.userId,
      { kind: 'updates', surface: 'account', action: 'dismiss' },
      at(15),
    );
    expect(await whatsAppPromptFor(t(), p.userId, 'account', at(40))).toBeNull();
    expect(await whatsAppPromptFor(t(), p.userId, 'account', at(15 + 89))).toBeNull();
    expect(await whatsAppPromptFor(t(), p.userId, 'account', at(15 + 91))).toBe('updates');
    expect(
      (await events('whatsapp_prompt_dismissed', p.userId)).rows.map((r) => r.props.dismissCount),
    ).toEqual([1, 2]);
  });

  it('the dismiss limit and the interval are admin settings', async () => {
    const p = await person();
    await updatesOffLongAgo(p.userId, 400);
    await setSetting('notifications.optin_prompt_dismiss_limit', 1);
    await setSetting('notifications.optin_prompt_snooze_days', 30);
    await setSetting('notifications.optin_prompt_interval_days', 3);
    await respondToWhatsAppPrompt(t(), p.userId, { kind: 'updates', surface: 'order', action: 'shown' }, NOW);
    expect(await whatsAppPromptFor(t(), p.userId, 'order', new Date(NOW.getTime() + 4 * DAY))).toBe(
      'updates',
    );
    await respondToWhatsAppPrompt(
      t(),
      p.userId,
      { kind: 'updates', surface: 'order', action: 'dismiss' },
      NOW,
    );
    expect(await whatsAppPromptFor(t(), p.userId, 'order', new Date(NOW.getTime() + 29 * DAY))).toBeNull();
    expect(await whatsAppPromptFor(t(), p.userId, 'order', new Date(NOW.getTime() + 31 * DAY))).toBe(
      'updates',
    );
  });

  it('the offers card shows at most once in 60 days', async () => {
    const p = await person();
    await deliveredOrder(p.userId);
    await respondToWhatsAppPrompt(
      t(),
      p.userId,
      { kind: 'offers', surface: 'account', action: 'shown' },
      NOW,
    );
    expect(await whatsAppPromptFor(t(), p.userId, 'account', new Date(NOW.getTime() + 59 * DAY))).toBeNull();
    expect(await whatsAppPromptFor(t(), p.userId, 'account', new Date(NOW.getTime() + 61 * DAY))).toBe(
      'offers',
    );
  });
});

describe('accepting', () => {
  it('updates: turns the WhatsApp updates switch on through the Account function, once, and the card never returns', async () => {
    const p = await person();
    await updatesOffLongAgo(p.userId);
    await respondToWhatsAppPrompt(
      t(),
      p.userId,
      { kind: 'updates', surface: 'order', action: 'accept' },
      NOW,
    );
    expect((await getNoticePreferences(t(), p.userId)).whatsappUpdates).toBe(true);
    expect((await events('whatsapp_prompt_accepted', p.userId)).rows).toHaveLength(1);
    expect((await events('notification_preference_changed', p.userId)).rows.at(-1)?.props).toMatchObject({
      enabled: true,
      source: 'account',
    });
    expect(await whatsAppPromptFor(t(), p.userId, 'account', new Date(NOW.getTime() + 500 * DAY))).toBeNull();
  });

  it("offers: records the marketing consent (append-only row, source prompt, this wording's notice version) and never returns", async () => {
    const p = await person();
    await deliveredOrder(p.userId);
    expect(await hasMarketingConsent(t(), p.userId)).toBe(false);
    await respondToWhatsAppPrompt(
      t(),
      p.userId,
      { kind: 'offers', surface: 'account', action: 'accept' },
      NOW,
    );
    expect(await hasMarketingConsent(t(), p.userId)).toBe(true);
    const rows = await db
      .select()
      .from(s.consents)
      .where(and(eq(s.consents.userId, p.userId), eq(s.consents.purpose, 'marketing')));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ granted: true, source: 'prompt', noticeVersion: '2026-12-25' });
    expect((await events('marketing_consent_changed', p.userId)).rows[0]?.props).toMatchObject({
      source: 'prompt',
    });
  });

  it('shown and dismissed write their analytics events with codes only', async () => {
    const p = await person();
    await deliveredOrder(p.userId);
    await respondToWhatsAppPrompt(t(), p.userId, { kind: 'offers', surface: 'order', action: 'shown' }, NOW);
    await respondToWhatsAppPrompt(
      t(),
      p.userId,
      { kind: 'offers', surface: 'order', action: 'dismiss' },
      NOW,
    );
    expect((await events('whatsapp_prompt_shown', p.userId)).rows[0]?.props).toEqual({
      kind: 'offers',
      surface: 'order',
    });
    expect((await events('whatsapp_prompt_dismissed', p.userId)).rows[0]?.props).toEqual({
      kind: 'offers',
      surface: 'order',
      dismissCount: 1,
    });
  });
});

describe('the sign-up offers checkbox', () => {
  async function signUp(offersOptIn: boolean | undefined, name = 'Ravi Sahu') {
    const u = await ensureUser(t(), {
      firebaseUid: `fb-signup-${randomUUID()}`,
      phone: `+9197400${String(10_000 + (n += 1))}`,
      email: null,
      emailVerified: false,
    });
    const fresh = (await db.select().from(s.users).where(eq(s.users.id, u.id)))[0]!;
    await updateProfile(t(), {
      userId: u.id,
      expectedVersion: fresh.version,
      patch: { name },
      ...(offersOptIn === undefined ? {} : { offersOptIn }),
    });
    return u;
  }
  const consentRows = (userId: string) =>
    db
      .select()
      .from(s.consents)
      .where(and(eq(s.consents.userId, userId), eq(s.consents.purpose, 'marketing')));

  it('ticked: one granted marketing consent row, source signup, and the choice event', async () => {
    const u = await signUp(true);
    const rows = await consentRows(u.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ granted: true, source: 'signup', noticeVersion: '2026-12-25' });
    expect((await events('signup_offers_choice', u.id)).rows[0]?.props).toEqual({ optedIn: true });
    expect((await events('marketing_consent_changed', u.id)).rows[0]?.props).toMatchObject({
      source: 'signup',
    });
  });

  it('not ticked: no consent row at all, only the choice event', async () => {
    const u = await signUp(false);
    expect(await consentRows(u.id)).toHaveLength(0);
    expect((await events('signup_offers_choice', u.id)).rows[0]?.props).toEqual({ optedIn: false });
  });

  it('not sent (older client): nothing recorded', async () => {
    const u = await signUp(undefined);
    expect(await consentRows(u.id)).toHaveLength(0);
    expect((await events('signup_offers_choice', u.id)).rows).toHaveLength(0);
  });

  it('a later profile save cannot grant it (only the first name save of a new account counts)', async () => {
    const u = await signUp(false);
    const fresh = (await db.select().from(s.users).where(eq(s.users.id, u.id)))[0]!;
    await updateProfile(t(), {
      userId: u.id,
      expectedVersion: fresh.version,
      patch: { name: 'Ravi S' },
      offersOptIn: true,
    });
    expect(await consentRows(u.id)).toHaveLength(0);
  });
});
