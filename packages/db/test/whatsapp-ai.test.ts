/**
 * WhatsApp AI auto-reply, the routing half (spec 18 "WhatsApp channel", 2026-12-06): the ticket bridge decides per
 * inbound message whether the assistant answers (a reply job, no ticket) or a person does (the existing ticket flow).
 * Off = exactly as before; the test list limits AI to those numbers; a paused thread, a staff conversation and
 * "agent" go to a person; a job that gives up releases its message back to the bridge, which tickets it once.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import {
  bridgeInboundWhatsApp,
  claimWhatsAppAiReply,
  assistantDeliveryFacts,
  finishWhatsAppAiReply,
  globalPincodesSetting,
  grantRole,
  recordWebhookEvent,
  recoverStaleWhatsAppAiReplies,
  saveOperationalSetting,
  syncRbacCatalogue,
  whatsAppRegisteredUserId,
  type Tx,
} from '../src/repo';
import { rowsOf } from '../src/repo/sql-rows';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let customer = '';
let staff = '';
let n = 0;
const NOW = new Date('2026-12-06T10:00:00Z');
const ts = String(Math.floor(NOW.getTime() / 1000));

async function inbound(
  from: string,
  text: string | null,
  type = 'text',
  extra: Record<string, unknown> = {},
) {
  n += 1;
  await recordWebhookEvent(t(), {
    id: `wa:wamid.AI${String(n)}`,
    provider: 'whatsapp',
    type: 'message',
    status: 'received',
    payload: { from, type, timestamp: ts, text, ...extra },
  });
  return `wa:wamid.AI${String(n)}`;
}

const bridge = () => bridgeInboundWhatsApp(t(), { cityCode: 'RPR', now: NOW, autoReply: true });
const versions = new Map<string, number>();
async function setting(key: Parameters<typeof saveOperationalSetting>[1]['key'], value: unknown) {
  const r = await saveOperationalSetting(t(), {
    key,
    cityId: null,
    value,
    expectedVersion: versions.get(key) ?? null,
    staffUserId: staff,
  });
  versions.set(key, r.version);
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  customer = (
    await db
      .insert(s.users)
      .values({ firebaseUid: 'fb-wa-ai', phone: '+919876543210', language: 'hi', phoneVerifiedAt: NOW })
      .returning()
  )[0]!.id;
  staff = (await db.insert(s.users).values({ firebaseUid: 'fb-wa-staff' }).returning())[0]!.id;
  await syncRbacCatalogue(t());
  await grantRole(t(), { userId: staff, role: 'support_agent', grantedBy: null });
});

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await db.execute(sql`delete from whatsapp_ai_replies`);
  await db.execute(sql`delete from whatsapp_ai_threads`);
  await db.execute(sql`delete from ticket_messages`);
  await db.execute(sql`delete from support_tickets`);
  await db.execute(sql`delete from webhook_events`);
  await db.execute(sql`delete from notifications`);
  await setting('whatsapp.ai_autoreply', true);
  await setting('whatsapp.ai_autoreply_test_numbers', []);
});

describe('WhatsApp AI routing in the ticket bridge', () => {
  it('switch off: every message becomes a ticket exactly as before, no reply job', async () => {
    await setting('whatsapp.ai_autoreply', false);
    await inbound('919876543210', 'battery for Activa?');
    expect(await bridge()).toMatchObject({ processed: 1, created: 1, ai: 0 });
    expect(await db.$count(s.whatsappAiReplies)).toBe(0);
    expect(await db.$count(s.supportTickets)).toBe(1);
  });

  it('without a configured assistant (autoReply false) nothing changes either', async () => {
    await inbound('919876543210', 'battery for Activa?');
    expect(await bridgeInboundWhatsApp(t(), { cityCode: 'RPR', now: NOW })).toMatchObject({ created: 1 });
    expect(await db.$count(s.whatsappAiReplies)).toBe(0);
  });

  it('switch on: a typed question becomes one reply job for the known customer, no ticket', async () => {
    const id = await inbound('919876543210', 'battery for Activa?');
    expect(await bridge()).toMatchObject({ processed: 1, ai: 1, created: 0 });
    const [job] = await db.select().from(s.whatsappAiReplies);
    expect(job).toMatchObject({ eventId: id, kind: 'text', userId: customer, status: 'pending' });
    expect(job?.question).toBe('battery for Activa?');
    expect(job?.inboundAt.toISOString()).toBe(NOW.toISOString());
    expect(await db.$count(s.supportTickets)).toBe(0);
    const [ev] = await db.select().from(s.webhookEvents).where(eq(s.webhookEvents.id, id));
    expect(ev?.status).toBe('processed');
  });

  it('an account whose phone was never verified is treated as an unknown number (no account data)', async () => {
    await db.insert(s.users).values({ firebaseUid: 'fb-wa-unverified', phone: '+919000000077' });
    await inbound('919000000077', 'where is my order?');
    await bridge();
    const [job] = await db.select().from(s.whatsappAiReplies);
    expect(job?.userId).toBeNull();
  });

  it('a redelivered message (same Meta id) is never queued twice', async () => {
    await inbound('919876543210', 'battery for Activa?');
    await bridge();
    // Meta retries: the webhook stores the id once, so the bridge has nothing new.
    await recordWebhookEvent(t(), {
      id: `wa:wamid.AI${String(n)}`,
      provider: 'whatsapp',
      type: 'message',
      status: 'received',
      payload: { from: '919876543210', type: 'text', timestamp: ts, text: 'battery for Activa?' },
    });
    expect(await bridge()).toMatchObject({ processed: 0 });
    expect(await db.$count(s.whatsappAiReplies)).toBe(1);
  });

  it('with a test list, only those numbers get AI; others go to support as before', async () => {
    await setting('whatsapp.ai_autoreply_test_numbers', ['+919000000001']);
    await inbound('919876543210', 'battery for Activa?');
    await inbound('919000000001', 'tyre for Swift?');
    expect(await bridge()).toMatchObject({ processed: 2, ai: 1, created: 1 });
    const jobs = await db.select().from(s.whatsappAiReplies);
    expect(jobs).toHaveLength(1);
    const [thread] = await db.select().from(s.whatsappAiThreads);
    expect(thread?.phone).toBe('+919000000001');
    expect(jobs[0]?.userId).toBeNull();
  });

  it('"agent" pauses the thread, tickets the message, queues one acknowledgement and tells staff', async () => {
    const handoffCount = async () =>
      rowsOf<{ n: number }>(
        await db.execute(sql`select count(*)::int as n from events where event = 'whatsapp_ai_handoff'`),
      )[0]?.n ?? 0;
    const before = await handoffCount();
    await inbound('919876543210', 'agent');
    expect(await bridge()).toMatchObject({ processed: 1, created: 1, ai: 0 });
    const [thread] = await db.select().from(s.whatsappAiThreads);
    expect(thread?.pauseReason).toBe('customer_asked');
    expect(thread?.pausedUntil?.getTime()).toBe(NOW.getTime() + 12 * 3_600_000);
    const jobs = await db.select().from(s.whatsappAiReplies);
    expect(jobs.map((j) => [j.kind, j.status])).toEqual([['handoff_ack', 'pending']]);
    expect(await db.$count(s.notifications, eq(s.notifications.kind, 'staff.new_ticket'))).toBe(1);
    expect((await handoffCount()) - before).toBe(1);
    // While paused, the next question goes to the person, not the assistant.
    await inbound('919876543210', 'when will my order come?');
    expect(await bridge()).toMatchObject({ processed: 1, appended: 1, ai: 0 });
    expect(await db.$count(s.whatsappAiReplies)).toBe(1);
  });

  it('a recent staff reply on the person’s ticket keeps the thread with the person', async () => {
    await setting('whatsapp.ai_autoreply', false);
    await inbound('919876543210', 'my part is broken');
    await bridge();
    const [ticket] = await db.select().from(s.supportTickets);
    await db.insert(s.ticketMessages).values({
      ticketId: ticket!.id,
      authorUserId: staff,
      authorRole: 'staff',
      body: 'Please send a photo',
      channel: 'console',
      createdAt: new Date(NOW.getTime() - 3_600_000),
    });
    await setting('whatsapp.ai_autoreply', true);
    await inbound('919876543210', 'ok sending');
    expect(await bridge()).toMatchObject({ processed: 1, appended: 1, ai: 0 });
  });

  it('media gets a reply job; reactions are dropped without a ticket', async () => {
    await inbound('919876543210', null, 'image');
    await inbound('919876543210', null, 'reaction');
    expect(await bridge()).toMatchObject({ processed: 2, ai: 1, created: 0 });
    const jobs = await db.select().from(s.whatsappAiReplies);
    expect(jobs.map((j) => j.kind)).toEqual(['media']);
  });

  it('a job that gives up releases its message to the bridge, which tickets it once', async () => {
    await inbound('919876543210', 'refund for my order');
    await bridge();
    const job = await claimWhatsAppAiReply(t(), NOW);
    expect(job).toMatchObject({ phone: '+919876543210', userId: customer, language: 'hi' });
    // One reply at a time per number: the lease blocks a second claim.
    expect(await claimWhatsAppAiReply(t(), NOW)).toBeNull();
    await finishWhatsAppAiReply(t(), {
      id: job!.id,
      status: 'sent',
      outcome: 'handoff',
      reply: 'passed to the team',
      providerId: 'wamid.OUT1',
      style: 'en',
      pause: { reason: 'assistant', hours: 12 },
      release: true,
      now: NOW,
    });
    expect(await bridge()).toMatchObject({ processed: 1, created: 1, ai: 0 });
    const msgs = await db.select().from(s.ticketMessages);
    expect(msgs.map((m) => m.body)).toEqual(['refund for my order']);
    const [thread] = await db.select().from(s.whatsappAiThreads);
    expect(thread).toMatchObject({ pauseReason: 'assistant', leaseUntil: null });
    // Released twice (a retried finish) still tickets once.
    expect(await bridge()).toMatchObject({ processed: 0 });
  });

  it('a worker that died mid-send never sends again: the job fails and the message goes to support', async () => {
    await inbound('919876543210', 'battery price?');
    await bridge();
    const job = await claimWhatsAppAiReply(t(), NOW);
    await db
      .update(s.whatsappAiReplies)
      .set({ status: 'sending' })
      .where(eq(s.whatsappAiReplies.id, job!.id));
    expect(await recoverStaleWhatsAppAiReplies(t(), new Date(NOW.getTime() + 10 * 60_000))).toMatchObject({
      failed: 1,
    });
    const [row] = await db.select().from(s.whatsappAiReplies);
    expect(row).toMatchObject({ status: 'failed', outcome: 'send_failed' });
    expect(await bridge()).toMatchObject({ created: 1 });
  });
});

describe('registered or not, read again for every reply (founder 2026-12-15)', () => {
  it('a verified phone is registered; an unknown number and an unverified phone are not', async () => {
    expect(await whatsAppRegisteredUserId(t(), '+919876543210')).toBe(customer);
    expect(await whatsAppRegisteredUserId(t(), '+919000000777')).toBeNull();
    await db.insert(s.users).values({ firebaseUid: 'fb-wa-ai-unverified', phone: '+919000000778' });
    expect(await whatsAppRegisteredUserId(t(), '+919000000778')).toBeNull();
  });

  it('someone who registers later is found by the very next read', async () => {
    expect(await whatsAppRegisteredUserId(t(), '+919000000779')).toBeNull();
    const id = (
      await db
        .insert(s.users)
        .values({ firebaseUid: 'fb-wa-ai-late', phone: '+919000000779', phoneVerifiedAt: NOW })
        .returning()
    )[0]!.id;
    expect(await whatsAppRegisteredUserId(t(), '+919000000779')).toBe(id);
  });
});

describe('1-day delivery PIN codes and delivery facts (founder 2026-12-15)', () => {
  it('the list defaults to the five Raipur PIN codes and follows the admin value', async () => {
    expect(await globalPincodesSetting(t(), 'delivery.one_day_pincodes')).toEqual([
      '492001',
      '492004',
      '492006',
      '492007',
      '492099',
    ]);
    await setting('delivery.one_day_pincodes', ['492001', '492010']);
    expect(await globalPincodesSetting(t(), 'delivery.one_day_pincodes')).toEqual(['492001', '492010']);
  });

  it('a PIN the site does not know is unavailable, with the sell-on-order range of the city', async () => {
    const f = await assistantDeliveryFacts(t(), { cityCode: 'RPR', pincode: '110001' });
    expect(f.promise).toBe('unavailable');
    expect(f.reason).toBe('outside_state');
    expect(f.onOrder.daysMin).toBeGreaterThanOrEqual(1);
    expect(f.onOrder.daysMax).toBeGreaterThanOrEqual(f.onOrder.daysMin);
  });
});

describe('a message we cannot open (founder 2026-12-16)', () => {
  it('an unsupported message becomes one "cannot open" reply job, never a ticket', async () => {
    await inbound('919876543210', null, 'unsupported', { unsupportedType: 'image', errorCode: 131051 });
    expect(await bridge()).toMatchObject({ processed: 1, ai: 1, created: 0 });
    const [job] = await db.select().from(s.whatsappAiReplies);
    expect(job).toMatchObject({ kind: 'media', mediaId: 'cannot_open', status: 'pending', question: null });
    expect(await db.$count(s.supportTickets)).toBe(0);
  });
  it('several at once give one reply job', async () => {
    for (let i = 0; i < 3; i += 1) await inbound('919876543210', null, 'unsupported', { errorCode: 131051 });
    await bridge();
    await bridge();
    await bridge();
    expect(await db.$count(s.whatsappAiReplies)).toBe(1);
  });
  it.each([
    'edit',
    'pin',
    'keep_in_chat',
    'poll_update',
    'reaction',
    'link_preview',
    'hsm',
    'button',
    'errors',
  ])('an action on an earlier message (%s) gets nothing', async (kind) => {
    await inbound('919876543210', null, 'unsupported', { unsupportedType: kind });
    expect(await bridge()).toMatchObject({ processed: 1, ai: 0, created: 0 });
    expect(await db.$count(s.whatsappAiReplies)).toBe(0);
  });
  it('switch off, or a person already answering the thread: no reply job, and the message reaches staff as a ticket note', async () => {
    await setting('whatsapp.ai_autoreply', false);
    await inbound('919876543210', null, 'unsupported', { unsupportedType: 'image' });
    expect(await bridge()).toMatchObject({ created: 1, ai: 0 });
    expect(await db.$count(s.whatsappAiReplies)).toBe(0);
    const [note] = await db.select().from(s.ticketMessages);
    expect(note?.body).toBe('[unsupported]');
  });
});
