/**
 * A bare "STOP" ends every marketing message on WhatsApp for that number (2026-12-25; spec 10 "STOP"): kept on the number, so it holds for
 * somebody without an account too; checked when a message is queued and again right before it is sent. Order updates go on. The reply
 * "You will get no more offers …" is only true because of what is tested here.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import {
  applyWhatsAppOptMessage,
  configureNumberIndex,
  marketingOptedOut,
  NumberIndexKeyMissing,
  queueWhatsApp,
  recordWebhookEvent,
  saveWhatsAppTemplateStatuses,
  setNoticePreferences,
  whatsAppRowStillWanted,
  type Tx,
} from '../src/repo';
import {
  WHATSAPP_TEMPLATES,
  whatsAppTemplateLanguageFor,
  type WhatsAppTemplateKey,
} from '@mechdost/shared/whatsapp';
import * as s from '../src/schema';
import { createTestDb, TEST_KEYRING, type TestDb } from '../src/testing';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let n = 0;

const MARKETING = (Object.keys(WHATSAPP_TEMPLATES) as WhatsAppTemplateKey[]).filter(
  (k) => WHATSAPP_TEMPLATES[k].category === 'marketing',
);
const UPDATE: WhatsAppTemplateKey = 'quote.message';
const INVITE: WhatsAppTemplateKey = 'outreach.mechanic_invite';

async function person() {
  n += 1;
  const phone = `+9197300${String(10_000 + n)}`;
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `ms-${randomUUID()}`, phone, phoneVerifiedAt: new Date() })
    .returning();
  return { userId: u!.id as string | null, phone };
}
const stranger = () => {
  n += 1;
  return { userId: null as string | null, phone: `+9197300${String(50_000 + n)}` };
};
interface Someone {
  userId: string | null;
  phone: string;
}

/** In a language the message has: in another one the queue would refuse it, STOP or no STOP. */
const queue = (key: WhatsAppTemplateKey, who: Someone, dedupeKey = `${key}:${randomUUID()}`) =>
  queueWhatsApp(t(), {
    event: key,
    dedupeKey,
    to: { ...who, locale: whatsAppTemplateLanguageFor(key, 'en') },
    payload: { x: 'y' },
  });
const stop = (who: Someone, at?: Date) =>
  applyWhatsAppOptMessage(t(), { phone: who.phone, message: 'bare_stop', ...(at ? { at } : {}) });
/** The question the dispatcher asks for each waiting row right before Meta is called. */
const stillWanted = async (who: Someone) => {
  const rows = await db
    .select()
    .from(s.notificationOutbox)
    .where(eq(s.notificationOutbox.recipient, who.phone));
  const out: Record<string, boolean> = {};
  for (const r of rows)
    out[r.templateKey] = await whatsAppRowStillWanted(t(), {
      templateKey: r.templateKey,
      locale: r.locale as 'en' | 'hi',
      recipientUserId: r.recipientUserId,
      recipient: r.recipient,
      payload: r.payload as Record<string, unknown>,
    });
  return out;
};
const minutes = (m: number) => new Date(Date.now() + m * 60_000);

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  for (const key of [...MARKETING, UPDATE, 'account.welcome'])
    await db
      .insert(s.notificationTemplates)
      .values({ key, channel: 'whatsapp', locale: 'en', body: 'x', enabled: true });
});
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  configureNumberIndex(TEST_KEYRING);
  await db.execute(sql`delete from notification_outbox`);
  await db.execute(sql`delete from whatsapp_optouts`);
  await saveWhatsAppTemplateStatuses(
    t(),
    Object.fromEntries(
      [...MARKETING, UPDATE, 'account.welcome'].map((k) => [k, { en: 'approved', hi: 'approved' }]),
    ),
    new Date(),
    { [UPDATE]: { en: 'utility' }, 'account.welcome': { en: 'marketing' } },
  );
});

describe.each([
  ['somebody without an account', () => Promise.resolve(stranger())],
  ['a customer', person],
])('STOP from %s', (_, make) => {
  it('no marketing message is queued afterwards, in the first campaign or in the next', async () => {
    const who = await make();
    expect(await queue(INVITE, who, 'campaign-1')).toBe(true);
    await stop(who);
    for (const key of MARKETING) expect(await queue(key, who), key).toBe(false);
    expect(await queue(INVITE, who, 'campaign-2')).toBe(false);
    // What is about their own order still goes.
    expect(await queue(UPDATE, who)).toBe(true);
  });

  it('a message that already waited when the STOP came is not sent; the order update beside it is', async () => {
    const who = await make();
    for (const key of MARKETING) expect(await queue(key, who), key).toBe(true);
    await queue(UPDATE, who);
    expect(Object.values(await stillWanted(who)).every(Boolean)).toBe(true);
    await stop(who);
    expect(await stillWanted(who)).toEqual({
      ...Object.fromEntries(MARKETING.map((k) => [k, false])),
      [UPDATE]: true,
    });
  });

  it('is stored with the webhook event: a failure leaves neither, and Meta’s redelivery stores both', async () => {
    const who = await make();
    const deliver = (breaks: boolean) =>
      db.transaction(async (tx) => {
        const first = await recordWebhookEvent(tx, {
          id: `wa:stop:${who.phone}`,
          provider: 'whatsapp',
          type: 'optout',
          payload: {},
        });
        if (!first) return;
        await applyWhatsAppOptMessage(tx, { phone: who.phone, message: 'bare_stop' });
        if (breaks) throw new Error('the connection went');
      });
    await expect(deliver(true)).rejects.toThrow();
    expect(await marketingOptedOut(t(), who.phone)).toBe(false);
    await deliver(false);
    expect(await marketingOptedOut(t(), who.phone)).toBe(true);
  });

  it('without the key nobody can look: nothing marketing is queued or sent, and the STOP itself fails so that it comes again', async () => {
    const who = await make();
    await queue(INVITE, who);
    configureNumberIndex(null);
    expect(await queue(INVITE, who)).toBe(false);
    await expect(stillWanted(who)).rejects.toBeInstanceOf(NumberIndexKeyMissing);
    await expect(stop(who)).rejects.toBeInstanceOf(NumberIndexKeyMissing);
  });

  it('"stop notifications" ends offers too, and "start notifications" brings only the updates back', async () => {
    const who = await make();
    await applyWhatsAppOptMessage(t(), { phone: who.phone, message: 'stop_notifications', at: minutes(0) });
    expect(await queue(UPDATE, who)).toBe(false);
    await applyWhatsAppOptMessage(t(), { phone: who.phone, message: 'start_notifications', at: minutes(1) });
    expect(await queue(UPDATE, who)).toBe(true);
    expect(await queue(INVITE, who)).toBe(false);
  });
});

describe('what a STOP does not touch', () => {
  it('the answer and the updates switch stay as they were', async () => {
    const who = await person();
    expect(await stop(who)).toMatchObject({ scope: 'account', on: true, changed: false, stale: false });
    const nobody = stranger();
    expect(await stop(nobody)).toMatchObject({ scope: 'number', on: true, changed: false });
    const [row] = await db.select().from(s.whatsappOptouts);
    expect(row).toMatchObject({ off: false });
    // An older "stop notifications" that arrives late still counts: a STOP is no choice about updates.
    await applyWhatsAppOptMessage(t(), {
      phone: nobody.phone,
      message: 'stop_notifications',
      at: minutes(-30),
    });
    expect(await queue(UPDATE, nobody)).toBe(false);
  });

  it('a template Meta bills as marketing counts as marketing, whatever our list says', async () => {
    const who = await person();
    expect(await queue('account.welcome', who)).toBe(true);
    await stop(who);
    expect(await queue('account.welcome', who)).toBe(false);
  });
});

describe('a yes given after the STOP', () => {
  it('to offers brings offers back, but only a later one; the price alert they asked for needs its own', async () => {
    const who = await person();
    await setNoticePreferences(t(), who.userId!, { promotions: true }, 'v1');
    await stop(who, minutes(1));
    // The consent is older than the STOP.
    expect(await queue('cart.reminder', who)).toBe(false);
    await db.insert(s.consents).values({
      userId: who.userId!,
      purpose: 'marketing',
      granted: true,
      noticeVersion: 'v1',
      source: 'account_notifications',
      createdAt: minutes(5),
    });
    expect(await queue('cart.reminder', who)).toBe(true);
    expect(await queue(INVITE, who)).toBe(true);
    expect(await queue('alert.price_drop', who)).toBe(false);
    await db.insert(s.consents).values({
      userId: who.userId!,
      purpose: 'price_alerts',
      granted: true,
      noticeVersion: 'v1',
      source: 'product_page',
      createdAt: minutes(6),
    });
    expect(await queue('alert.price_drop', who)).toBe(true);
    // Taken back again: the STOP holds.
    await db.insert(s.consents).values({
      userId: who.userId!,
      purpose: 'marketing',
      granted: false,
      noticeVersion: 'v1',
      source: 'account_notifications',
      createdAt: minutes(7),
    });
    expect(await queue('cart.reminder', who)).toBe(false);
  });
});
