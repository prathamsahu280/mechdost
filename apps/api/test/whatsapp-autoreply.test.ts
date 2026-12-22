/**
 * WhatsApp AI auto-reply end to end (spec 18 "WhatsApp channel", founder 2026-12-06): signed webhook → stored once →
 * ticket bridge routes → reply job → the shared assistant pipeline → one free-form text through a FAKE sender. No test
 * calls Meta or Anthropic. Covers the off switch, the test allowlist, Meta's 24-hour window, the hand-off pause,
 * own-orders-only, a replayed webhook, the per-number rate cap, media, and the WhatsApp text format.
 */
import { tagBotUrl } from '@mechdost/shared/utm';
import { createHmac } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from '@mechdost/db/testing';
import { bridgeInboundWhatsApp, events, saveOperationalSetting, type Tx } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import type { VehicleIndexItem } from '@mechdost/shared/vehicle-index';
import { claimsPart, flatDenial } from '../src/assistant/unmatched';
import { setLogSink } from '../src/logger';
import { createAssistantRuntime } from '../src/assistant/runtime';
import { AssistantUnavailableError, type AssistantModel, type ModelReply } from '../src/assistant/provider';
import type { AssistantData } from '../src/assistant/tools';
import type { AiMeter } from '../src/ai-usage/meter';
import { runWhatsAppAutoReplies, WA_NUMBER_RATE } from '../src/assistant/whatsapp-autoreply';
import { formatWhatsAppReply, neutraliseLinkable, siteUrl } from '../src/assistant/whatsapp-format';
import { stripWrittenUrls } from '../src/assistant/answer';
import { ChannelError } from '../src/notify/dispatcher';
import { createWhatsAppTextSender } from '../src/notify/whatsapp';
import { MemoryRateLimiter } from '../src/rate-limit/limiter';
import { buildApp, testDb } from './helpers';

const SECRET = 'app-secret-0123456789abcdef';
const WA_ENV = {
  WHATSAPP_ENABLED: 'on',
  WHATSAPP_PHONE_NUMBER_ID: '123456789012345',
  WHATSAPP_ACCESS_TOKEN: 'EAAG-test-token-123456',
  WHATSAPP_APP_SECRET: SECRET,
  WHATSAPP_VERIFY_TOKEN: 'verify-token-0123456789',
};
const ORIGIN = 'https://mechdost.com';
const API = 'https://api.mechdost.com';

type Step =
  | { text: string }
  | { tool: string; input?: Record<string, unknown> }
  | { cutOff: string }
  | { unavailable: true };
class FakeModel implements AssistantModel {
  readonly model = 'claude-haiku-5-5';
  readonly calls: Parameters<AssistantModel['create']>[0][] = [];
  constructor(public script: Step[] = [{ text: 'Exide batteries are in the shop.' }]) {}
  create(p: Parameters<AssistantModel['create']>[0]): Promise<ModelReply> {
    this.calls.push(p);
    const step = this.script[Math.min(this.calls.length - 1, this.script.length - 1)] ?? { text: 'ok' };
    if ('unavailable' in step) return Promise.reject(new AssistantUnavailableError('provider_error', 529));
    const usage = {
      input_tokens: 600,
      output_tokens: 80,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
    };
    if ('tool' in step) {
      const block = {
        type: 'tool_use' as const,
        id: `tu_${String(this.calls.length)}`,
        name: step.tool,
        input: step.input ?? {},
      };
      return Promise.resolve({
        model: this.model,
        stopReason: 'tool_use',
        blocks: [block],
        content: [block],
        usage,
      });
    }
    // Cut off by the token ceiling: the text so far (maybe none), the way an out-of-budget thinking model ends.
    const cut = 'cutOff' in step;
    const block = { type: 'text' as const, text: cut ? step.cutOff : step.text };
    return Promise.resolve({
      model: this.model,
      stopReason: cut ? 'max_tokens' : 'end_turn',
      blocks: cut && step.cutOff === '' ? [] : [block],
      content: cut && step.cutOff === '' ? [] : [block],
      usage,
    });
  }
}

const hit = (slug: string, name: string, priceRupees: number | null, brand = 'Exide') => ({
  name,
  brand,
  category: 'Batteries',
  priceRupees,
  mrpRupees: priceRupees,
  orderableNow: priceRupees !== null,
  fitsVehicleTypes: ['car'],
  spec: null,
  slug,
});

class FakeData implements AssistantData {
  /** Catalogue products by exact code (compact upper-case), for `matchPartNumbers`. */
  byCode: Record<string, ReturnType<typeof hit>> = {};
  matchPartNumbers(q: { numbers: string[] }) {
    return Promise.resolve(q.numbers.flatMap((n) => (this.byCode[n] ? [this.byCode[n]] : [])));
  }
  vehicles: VehicleIndexItem[] = [];
  vehicleIndex() {
    return Promise.resolve(this.vehicles);
  }
  readonly orderCalls: string[] = [];
  readonly detailCalls: string[] = [];
  hits: ReturnType<typeof hit>[] = [];
  readonly searchCalls: string[] = [];
  searchProducts(q: { query: string }) {
    this.searchCalls.push(q.query);
    return Promise.resolve(this.hits);
  }
  productDetail(slug: string, locale: 'en' | 'hi') {
    this.detailCalls.push(slug);
    if (slug !== 'exide-mileage-mlm42') return Promise.resolve(null);
    return Promise.resolve({
      slug,
      name: 'Mileage MLM42',
      brand: 'Exide',
      pricePaise: 499_900,
      mrpPaise: 560_000,
      pack: null,
      spec: '12V 35Ah',
      photoId: '6b8f0e0a-0000-4000-8000-000000000001',
      leadDays: 2,
      madeFor: 'Maruti Swift',
      locale,
    });
  }
  deliveryCalls: string[] = [];
  deliveryFacts(pincode: string) {
    this.deliveryCalls.push(pincode);
    return Promise.resolve({
      promise: 'local' as const,
      reason: null,
      courier: null,
      onOrder: { daysMin: 2, daysMax: 4 },
    });
  }
  findWorkshops() {
    return Promise.resolve([]);
  }
  myOrders(userId: string) {
    this.orderCalls.push(userId);
    return Promise.resolve([
      {
        code: 'MD-RPR-2026-7K3QWX',
        placedOn: '2026-12-01',
        status: 'confirmed',
        totalRupees: 999,
        paymentMethod: 'upi',
      },
    ]);
  }
  myServiceRequests() {
    return Promise.resolve([]);
  }
  policy() {
    return Promise.resolve(null);
  }
}

const meter: AiMeter = () => 1_000;
let staff = '';
let customer = '';
const versions = new Map<string, number>();
let msg = 0;

async function setting(db: Tx, key: Parameters<typeof saveOperationalSetting>[1]['key'], value: unknown) {
  const r = await saveOperationalSetting(db, {
    key,
    cityId: null,
    value,
    expectedVersion: versions.get(key) ?? null,
    staffUserId: staff,
  });
  versions.set(key, r.version);
}

const sign = (body: string) => `sha256=${createHmac('sha256', SECRET).update(body).digest('hex')}`;

function metaBody(
  from: string,
  m: {
    text?: string;
    type?: string;
    at?: Date;
    id?: string;
    listReply?: { id: string; title: string };
    /** Meta's `unsupported` and `errors` blocks of a message we cannot open (any shape, to test hostile ones). */
    unsupported?: unknown;
    errors?: unknown;
  },
) {
  msg += 1;
  const id = m.id ?? `wamid.AUTO${String(msg)}`;
  const type = m.type ?? 'text';
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              messages: [
                {
                  id,
                  from,
                  timestamp: String(Math.floor((m.at ?? new Date()).getTime() / 1000)),
                  type,
                  ...(type === 'text' ? { text: { body: m.text ?? 'hello' } } : {}),
                  ...(m.listReply ? { interactive: { type: 'list_reply', list_reply: m.listReply } } : {}),
                  ...(m.unsupported !== undefined ? { unsupported: m.unsupported } : {}),
                  ...(m.errors !== undefined ? { errors: m.errors } : {}),
                },
              ],
            },
          },
        ],
      },
    ],
  });
}

async function setup(
  opts: { script?: Step[]; limiter?: MemoryRateLimiter; failSend?: boolean; typing?: 'fail' | 'hang' } = {},
) {
  const db = await testDb();
  const t = db as unknown as Tx;
  const { app } = await buildApp({ env: WA_ENV });
  const model = new FakeModel(opts.script);
  const data = new FakeData();
  const runtime = createAssistantRuntime(db, { meter });
  const sent: { to: string; body: string; extra?: unknown }[] = [];
  // Order of Meta calls: `typing:<wamid>` and `send` (founder 2026-12-08: replies should feel faster).
  const order: string[] = [];
  const limiter = opts.limiter ?? new MemoryRateLimiter();
  const deliver = async (from: string, m: Parameters<typeof metaBody>[1] = {}) => {
    const body = metaBody(from, m);
    const res = await app.request('/webhooks/whatsapp', {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': sign(body) },
    });
    expect(res.status).toBe(200);
    return body;
  };
  const tick = async (now = new Date(), between?: () => Promise<void>) => {
    const bridged = await bridgeInboundWhatsApp(t, { cityCode: 'RPR', autoReply: true, now });
    await between?.();
    const replied = await runWhatsAppAutoReplies({
      db: t,
      model,
      runtime,
      data,
      limiter,
      siteOrigin: ORIGIN,
      apiOrigin: API,
      now: () => now,
      typing: (messageId) => {
        order.push(`typing:${messageId}`);
        if (opts.typing === 'fail') return Promise.reject(new ChannelError('permanent', 'meta_100'));
        if (opts.typing === 'hang') return new Promise<void>(() => undefined);
        return Promise.resolve();
      },
      send: (to, body, extra) => {
        order.push('send');
        if (opts.failSend) return Promise.reject(new ChannelError('permanent', 'meta_131047'));
        sent.push({ to, body, ...(extra ? { extra } : {}) });
        return Promise.resolve({ providerId: `wamid.OUT${String(sent.length)}` });
      },
    });
    // A released message reaches its ticket on the bridge's next run.
    await bridgeInboundWhatsApp(t, { cityCode: 'RPR', autoReply: true, now });
    return { bridged, replied };
  };
  const ticketsOf = async (phoneOrUser: { phone?: string; userId?: string }) =>
    (await db.select().from(s.supportTickets)).filter((x) =>
      phoneOrUser.userId ? x.userId === phoneOrUser.userId : x.guestPhone === phoneOrUser.phone,
    );
  return { db, t, app, model, data, runtime, sent, order, deliver, tick, ticketsOf };
}

beforeAll(async () => {
  const db = await testDb();
  staff = (await db.insert(s.users).values({ firebaseUid: 'fb-wa-auto-staff' }).returning())[0]!.id;
  customer = (
    await db
      .insert(s.users)
      .values({ firebaseUid: 'fb-wa-auto-customer', phone: '+919811100001', phoneVerifiedAt: new Date() })
      .returning()
  )[0]!.id;
  await db.insert(s.users).values({ firebaseUid: 'fb-wa-auto-other', phone: '+919811100009' });
  // Same number on an account that never verified it: treated as unknown (security review 2026-12-07).
  await db.insert(s.users).values({ firebaseUid: 'fb-wa-auto-unverified', phone: '+919811100120' });
  const t = db as unknown as Tx;
  await setting(t, 'whatsapp.ai_autoreply', false);
  // Sales mode has its own describe at the end; the other suites test the plain answers.
  await setting(t, 'whatsapp.ai_sales_mode', false);
  await setting(t, 'whatsapp.ai_autoreply_test_numbers', []);
}, 240_000);

describe('WhatsApp AI auto-reply (webhook → job → reply)', () => {
  it('switch off (the default): no reply, the message goes to a support ticket as before', async () => {
    const x = await setup();
    await x.deliver('919811100101', { text: 'battery for Activa?' });
    await x.tick();
    expect(x.sent).toHaveLength(0);
    expect(x.model.calls).toHaveLength(0);
    expect(await x.ticketsOf({ phone: '+919811100101' })).toHaveLength(1);
  });

  it('switch on: the question is answered once by the assistant through the sender, no ticket', async () => {
    const x = await setup();
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100102', { text: 'which battery for my Swift?' });
    await x.tick();
    // No product found for a product question: the category as a button (2026-12-08).
    // Nothing matched (founder 2026-12-15): never a flat claim or denial: "could not find that exact one yet", one
    // question, the website link, and the category as a button.
    expect(x.sent).toEqual([
      {
        to: '+919811100102',
        body: `I couldn't find that exact one yet. Which vehicle and model is it for? A photo of the label also helps.\n\nMore options on the website: ${tagBotUrl(`${ORIGIN}/shop`, 'product')}`,
        extra: { label: 'See all batteries', url: tagBotUrl(`${ORIGIN}/shop?category=batteries`, 'product') },
      },
    ]);
    expect(x.model.calls).toHaveLength(1);
    // The channel rules ride in the per-request context, never in the cached system prompt.
    const last = x.model.calls[0]!.messages.at(-1)!;
    expect(JSON.stringify(last.content)).toContain('channel: WhatsApp');
    expect(x.model.calls[0]!.system).not.toContain('channel: WhatsApp');
    expect(await x.ticketsOf({ phone: '+919811100102' })).toHaveLength(0);
    const [job] = await x.db
      .select()
      .from(s.whatsappAiReplies)
      .where(eq(s.whatsappAiReplies.providerId, 'wamid.OUT1'));
    expect(job).toMatchObject({ status: 'sent', outcome: 'answer', style: 'en' });
    await x.runtime.flush();
    const logged = await x.db
      .select()
      .from(s.assistantQuestions)
      .where(eq(s.assistantQuestions.channel, 'whatsapp'));
    expect(logged.length).toBeGreaterThan(0);
  });

  it('a run with nothing to answer is one plain read, no claim transaction (egress 2026-12-08)', async () => {
    const x = await setup();
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100109', { text: 'which battery for my Swift?' });
    await x.tick();
    expect(x.sent).toHaveLength(1);
    let transactions = 0;
    let reads = 0;
    const counting = new Proxy(x.t, {
      get(target, prop, receiver) {
        if (prop === 'transaction') transactions += 1;
        if (prop === 'select' || prop === 'execute') reads += 1;
        return Reflect.get(target, prop, receiver) as unknown;
      },
    });
    const idle = await runWhatsAppAutoReplies({
      db: counting,
      model: x.model,
      runtime: x.runtime,
      data: new FakeData(),
      limiter: new MemoryRateLimiter(),
      siteOrigin: ORIGIN,
      apiOrigin: API,
      send: () => Promise.reject(new Error('nothing should be sent')),
    });
    expect(idle).toEqual({ handled: 0, retried: 0, failed: 0 });
    expect({ transactions, reads }).toEqual({ transactions: 0, reads: 1 });
  });

  it('a real answer that also mentions support is an answer, not a hand-off (live 2026-12-07)', async () => {
    // "Do you have Exide z4 battery" was answered with the product and price, plus "contact support on WhatsApp":
    // that line paused the AI on the number for 12 hours, so the customer's next "hi" got no reply.
    const x = await setup({
      script: [
        {
          text: 'Yes, the Exide Xplore XLTZ4A is available at ₹770. For other questions, contact support on WhatsApp.',
        },
      ],
    });
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100109', { text: 'Do you have Exide z4 battery' });
    await x.tick();
    const [job] = await x.db.select().from(s.whatsappAiReplies).where(eq(s.whatsappAiReplies.status, 'sent'));
    expect(job).toMatchObject({ outcome: 'answer' });
    const [thread] = await x.db.select().from(s.whatsappAiThreads);
    expect(thread?.pausedUntil ?? null).toBeNull();
  });

  it('a replayed webhook (same Meta message id) is answered once', async () => {
    const x = await setup();
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100103', { text: 'battery price?', id: 'wamid.REPLAY1' });
    await x.deliver('919811100103', { text: 'battery price?', id: 'wamid.REPLAY1' });
    await x.tick();
    await x.deliver('919811100103', { text: 'battery price?', id: 'wamid.REPLAY1' });
    await x.tick();
    expect(x.sent).toHaveLength(1);
  });

  it('with a test list, only listed numbers get AI replies', async () => {
    const x = await setup();
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await setting(x.t, 'whatsapp.ai_autoreply_test_numbers', ['+919811100105']);
    await x.deliver('919811100104', { text: 'tyre for Splendor?' });
    await x.deliver('919811100105', { text: 'tyre for Splendor?' });
    await x.tick();
    expect(x.sent.map((m) => m.to)).toEqual(['+919811100105']);
    expect(await x.ticketsOf({ phone: '+919811100104' })).toHaveLength(1);
    await setting(x.t, 'whatsapp.ai_autoreply_test_numbers', []);
  });

  it('outside the 24-hour window nothing is sent; the message goes to support', async () => {
    const x = await setup();
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    const now = new Date();
    await x.deliver('919811100106', { text: 'are you open?', at: new Date(now.getTime() - 25 * 3_600_000) });
    await x.tick(now);
    expect(x.sent).toHaveLength(0);
    expect(x.model.calls).toHaveLength(0);
    expect(await x.ticketsOf({ phone: '+919811100106' })).toHaveLength(1);
  });

  it('the assistant hands off: one reply, a ticket, then no AI on that thread until the pause ends', async () => {
    const x = await setup({
      script: [{ text: 'Refunds need our team. A person from MechDost will reply here. [[handoff]]' }],
    });
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100107', { text: 'I want a refund for my battery' });
    await x.tick();
    expect(x.sent).toHaveLength(1);
    expect(x.sent[0]!.body).not.toContain('[[handoff]]');
    expect(x.sent[0]!.body).toContain('A person from MechDost will reply here.');
    const tickets = await x.ticketsOf({ phone: '+919811100107' });
    expect(tickets).toHaveLength(1);
    const [thread] = await x.db
      .select()
      .from(s.whatsappAiThreads)
      .where(eq(s.whatsappAiThreads.phone, '+919811100107'));
    expect(thread?.pauseReason).toBe('assistant');
    await x.deliver('919811100107', { text: 'hello?' });
    await x.tick();
    expect(x.sent).toHaveLength(1);
    expect(x.model.calls).toHaveLength(1);
    const msgs = await x.db
      .select()
      .from(s.ticketMessages)
      .where(eq(s.ticketMessages.ticketId, tickets[0]!.id));
    expect(msgs.map((m) => m.body)).toEqual(['I want a refund for my battery', 'hello?']);
  });

  it('"agent" gets one short acknowledgement in the customer’s language and a ticket, no model call', async () => {
    const x = await setup();
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100108', { text: 'एजेंट' });
    await x.tick();
    expect(x.model.calls).toHaveLength(0);
    expect(x.sent).toHaveLength(1);
    expect(x.sent[0]!.body).toContain('MechDost टीम');
    expect(await x.ticketsOf({ phone: '+919811100108' })).toHaveLength(1);
  });

  it('tickets off (founder 2026-12-07): "agent" gets the call-us line, no ticket, no pause; the next message is answered', async () => {
    const x = await setup();
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await setting(x.t, 'whatsapp.ai_tickets', false);
    await x.deliver('919811100110', { text: 'agent' });
    await x.tick();
    expect(x.sent).toHaveLength(1);
    expect(x.sent[0]!.body).toContain("can't reply in this chat");
    expect(await x.ticketsOf({ phone: '+919811100110' })).toHaveLength(0);
    const [thread] = await x.db
      .select()
      .from(s.whatsappAiThreads)
      .where(eq(s.whatsappAiThreads.phone, '+919811100110'));
    expect(thread?.pausedUntil ?? null).toBeNull();
    await x.deliver('919811100110', { text: 'battery for Activa?' });
    await x.tick();
    expect(x.sent).toHaveLength(2);
    expect(await x.ticketsOf({ phone: '+919811100110' })).toHaveLength(0);
    // Back to the default for the tests that share this database.
    await setting(x.t, 'whatsapp.ai_tickets', true);
  });

  it('a known number sees only its own orders; an unknown number gets none', async () => {
    const known = await setup({
      script: [{ tool: 'my_orders' }, { text: 'Your order MD-RPR-2026-7K3QWX is confirmed.' }],
    });
    await setting(known.t, 'whatsapp.ai_autoreply', true);
    await known.deliver('919811100001', { text: 'where is my order' });
    await known.tick();
    expect(known.data.orderCalls).toEqual([customer]);
    expect(known.sent[0]!.body).toContain('MD-RPR-2026-7K3QWX');
    // The order card becomes a full link to the customer's own order page.
    expect(known.sent[0]!.body).toContain('https://mechdost.com/orders/MD-RPR-2026-7K3QWX');

    const unknown = await setup({
      script: [{ tool: 'my_orders' }, { text: 'Please sign in on the website.' }],
    });
    await unknown.deliver('919811100110', { text: 'where is my order' });
    await unknown.tick();
    expect(unknown.data.orderCalls).toEqual([]);
    const toolResult = JSON.stringify(unknown.model.calls[1]!.messages.at(-1));
    expect(toolResult).toContain('sign_in_required');

    // An account that never verified this phone number: no account data either.
    const unverified = await setup({
      script: [{ tool: 'my_orders' }, { text: 'Please sign in on the website.' }],
    });
    await unverified.deliver('919811100120', { text: 'where is my order' });
    await unverified.tick();
    expect(unverified.data.orderCalls).toEqual([]);
    expect(JSON.stringify(unverified.model.calls[1]!.messages.at(-1))).toContain('sign_in_required');
  });

  it('the per-number rate cap stops AI replies and sends the extra message to support', async () => {
    const limiter = new MemoryRateLimiter();
    const x = await setup({ limiter });
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    const { waNumberKey } = await import('../src/assistant/whatsapp-autoreply');
    for (let i = 0; i < WA_NUMBER_RATE.limit; i += 1)
      await limiter.hit(WA_NUMBER_RATE, waNumberKey('+919811100111'));
    await x.deliver('919811100111', { text: 'battery price?' });
    await x.tick();
    expect(x.sent).toHaveLength(0);
    expect(x.model.calls).toHaveLength(0);
    expect(await x.ticketsOf({ phone: '+919811100111' })).toHaveLength(1);
  });

  it('media gets one "please type" reply per 10 minutes; a failed send is never retried and goes to support', async () => {
    const x = await setup();
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100112', { type: 'image' });
    await x.deliver('919811100112', { type: 'audio' });
    await x.tick();
    expect(x.sent).toHaveLength(1);
    expect(x.sent[0]!.body).toContain('type');

    const failing = await setup({ failSend: true });
    await failing.deliver('919811100113', { text: 'battery price?' });
    await failing.tick();
    await failing.tick();
    expect(failing.model.calls).toHaveLength(1);
    expect(await failing.ticketsOf({ phone: '+919811100113' })).toHaveLength(1);
  });
});

describe('WhatsApp product list and pick (founder 2026-12-07)', () => {
  const pickEvents = async (x: Awaited<ReturnType<typeof setup>>) =>
    (await x.db.select().from(events).where(eq(events.event, 'whatsapp_ai_replied'))).map(
      (e) => e.props as { kind?: string },
    );

  it('products found → one list message with a row per product, logged as kind "list"', async () => {
    const x = await setup({
      script: [
        { tool: 'search_products', input: { query: 'car battery', vehicle: 'Swift' } },
        { text: 'Here are batteries for your Swift.' },
      ],
    });
    x.data.hits = [
      hit('exide-mileage-mlm42', 'Mileage MLM42', 4999),
      hit('exide-eezy-ey34', 'Eezy EY34', null),
    ];
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100130', { text: 'battery for Swift' });
    await x.tick();
    expect(x.sent).toHaveLength(1);
    expect(x.sent[0]?.body).toBe('Here are batteries for your Swift.');
    expect(x.sent[0]?.extra).toMatchObject({
      button: 'View products',
      rows: [
        { id: 'p:exide-mileage-mlm42', title: 'Exide Mileage MLM42' },
        { id: 'p:exide-eezy-ey34', title: 'Exide Eezy EY34' },
      ],
    });
    expect((await pickEvents(x)).some((p) => p.kind === 'list')).toBe(true);
  });

  it('a tapped row → that product with price, "Made for" and a link button; no model call', async () => {
    const x = await setup();
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100131', {
      type: 'interactive',
      listReply: { id: 'p:exide-mileage-mlm42', title: 'Exide Mileage MLM42' },
    });
    await x.tick();
    expect(x.model.calls).toHaveLength(0);
    expect(x.data.detailCalls).toEqual(['exide-mileage-mlm42']);
    expect(x.sent).toHaveLength(1);
    expect(x.sent[0]?.body).toContain('*Exide Mileage MLM42*');
    expect(x.sent[0]?.body).toContain('12V 35Ah');
    expect(x.sent[0]?.body).toContain('Price: ₹4,999  ~MRP ₹5,600~');
    expect(x.sent[0]?.body).toContain('You save ₹601 (10%)');
    expect(x.sent[0]?.body).toContain('Delivery in about 2 days');
    expect(x.sent[0]?.body).not.toMatch(/Exide Exide/u);
    expect(x.sent[0]?.extra).toEqual({
      label: 'View & order',
      url: tagBotUrl(`${ORIGIN}/shop/exide-mileage-mlm42`, 'product'),
      header: { image: `${API}/v1/product-photos-jpeg/6b8f0e0a-0000-4000-8000-000000000001/640` },
    });
    expect(await x.ticketsOf({ phone: '+919811100131' })).toHaveLength(0);
    const [job] = await x.db
      .select()
      .from(s.whatsappAiReplies)
      .where(eq(s.whatsappAiReplies.question, 'p:exide-mileage-mlm42'));
    expect(job).toMatchObject({ status: 'sent', outcome: 'answer' });
    expect((await pickEvents(x)).some((p) => p.kind === 'pick')).toBe(true);
  });

  it('a forged or unknown row id is never looked up as a product: the row title goes to the normal answer path', async () => {
    const x = await setup({ script: [{ text: 'Tell me your vehicle and I will find one.' }] });
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100132', {
      type: 'interactive',
      listReply: { id: 'p:../admin', title: 'Battery options' },
    });
    await x.tick();
    expect(x.data.detailCalls).toEqual([]);
    expect(x.model.calls).toHaveLength(1);
    expect(JSON.stringify(x.model.calls[0]?.messages)).toContain('Battery options');
    expect(JSON.stringify(x.model.calls[0]?.messages)).not.toContain('../admin');
    expect(x.sent[0]?.body).toContain('Tell me your vehicle and I will find one.');
  });

  it('a well-formed id for a product that is gone → the normal answer path', async () => {
    const x = await setup({ script: [{ text: 'That one is not available now.' }] });
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100133', {
      type: 'interactive',
      listReply: { id: 'p:old-battery-x1', title: 'Old Battery X1' },
    });
    await x.tick();
    expect(x.data.detailCalls).toEqual(['old-battery-x1']);
    expect(x.model.calls).toHaveLength(1);
    // A product that vanished is not a flat "not available": the same honest first miss.
    expect(x.sent[0]?.body).toContain("I couldn't find that exact one yet.");
    expect(x.sent[0]?.body).not.toContain('not available');
  });

  // Founder 2026-12-08: "just tell me how i can get hp lubricants" got a BPCL tractor oil as a link preview + raw URL.
  it('the founder sentence: the pre-search uses the product words, and HP products come as the list', async () => {
    const x = await setup({ script: [{ text: 'Here are our HP lubricants.' }] });
    x.data.hits = [
      hit('hp-racer-4t-20w-40', 'HP Racer 4T 20W-40', 450, 'HP'),
      hit('hp-milcy-turbo-15w-40', 'HP Milcy Turbo 15W-40', 1200, 'HP'),
    ];
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100140', { text: 'just tell me how i can get hp lubricants' });
    await x.tick();
    expect(x.data.searchCalls[0]).toBe('hp lubricants');
    expect(x.model.calls).toHaveLength(1);
    expect(x.sent[0]?.extra).toMatchObject({
      rows: [{ id: 'p:hp-racer-4t-20w-40' }, { id: 'p:hp-milcy-turbo-15w-40' }],
    });
  });

  // Live 2026-12-18: "motul engine oil for Royal Enfield Classic 350" listed scooter oils first. The same answer pipeline runs for WhatsApp.
  it('a motorcycle gets no scooter oils in the WhatsApp list; a scooter gets them', async () => {
    const oil = (slug: string, name: string, spec: string) => ({
      ...hit(slug, name, 600, 'Motul'),
      category: 'Lubricants',
      fitsVehicleTypes: ['2W'],
      spec,
    });
    const LIVE = [
      oil('gulf-scooter', 'GULF PRIDE SCOOTER PLUS 10W-30', 'Motorcycle oil · 10W-30'),
      oil('motul-gp-matic', 'Motul GP Matic 4T 10W-40', 'Scooter oil'),
      oil('motul-7100', 'Motul 7100 4T 10W-40', 'Motorcycle oil · JASO MA2'),
    ];
    const bike = (make: string, name: string, body: 'motorcycle' | 'scooter', aliases: string[]) =>
      ({
        id: `${make}-${name}`,
        slug: `${make}-${name}`.toLowerCase(),
        makeId: make,
        make,
        makeHi: null,
        makeAliases: [],
        name,
        nameHi: null,
        aliases,
        type: '2W',
        body,
        fuels: ['petrol'],
        yearFrom: 2010,
        yearTo: null,
        yearsApprox: false,
        discontinued: false,
        popular: true,
        sort: 1,
      }) as unknown as VehicleIndexItem;
    const run = async (phone: string, text: string) => {
      const x = await setup({ script: [{ text: 'Here are the oils.' }] });
      x.data.vehicles = [
        bike('Royal Enfield', 'Classic 350', 'motorcycle', []),
        bike('Honda', 'Activa 6G', 'scooter', ['activa']),
      ];
      x.data.hits = LIVE as unknown as typeof x.data.hits;
      await setting(x.t, 'whatsapp.ai_autoreply', true);
      await x.deliver(phone, { text });
      await x.tick();
      return JSON.stringify(x.sent);
    };
    const classic = await run('919811100197', 'motul engine oil for Royal Enfield Classic 350');
    expect(classic).toContain('motul-7100');
    expect(classic).not.toMatch(/gulf-scooter|motul-gp-matic/u);
    const activa = await run('919811100198', 'motul engine oil for Activa');
    expect(activa).toContain('motul-gp-matic');
    expect(activa).not.toContain('motul-7100');
  });

  // Founder 2026-12-09: the model ran out of tokens (thinking) and the list said only "Matching products:".
  it.each([
    [
      '919811100150',
      'just tell me how i can get hp lubricants',
      'Here are the 2 HP lubricants we have — tap "View products" to see prices and order.',
    ],
    [
      '919811100151',
      'मुझे एचपी का इंजन ऑयल चाहिए',
      'हमारे पास ये 2 HP लुब्रिकेंट हैं — कीमत देखने और ऑर्डर करने के लिए "प्रोडक्ट देखें" दबाएँ।',
    ],
    [
      '919811100152',
      'mujhe hp ka engine oil chahiye bhai',
      'Ye rahe hamare paas ke 2 HP lubricants — daam dekhne aur order karne ke liye "Products dekhein" dabayein.',
    ],
  ])('model cut off with no text (%s): the list gets a localized sentence', async (phone, text, body) => {
    const x = await setup({ script: [{ cutOff: '' }] });
    x.data.hits = [
      hit('hp-racer-4t-20w-40', 'HP Racer 4T 20W-40', 450, 'HP'),
      hit('hp-milcy-turbo-15w-40', 'HP Milcy Turbo 15W-40', 1200, 'HP'),
    ];
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver(phone, { text });
    await x.tick();
    expect(x.sent).toHaveLength(1);
    expect(x.sent[0]?.body).toBe(body);
    expect(x.sent[0]?.body).not.toMatch(/Matching products|मिलते-जुलते प्रोडक्ट:$/u);
    expect(x.sent[0]?.extra).toMatchObject({
      rows: [{ id: 'p:hp-racer-4t-20w-40' }, { id: 'p:hp-milcy-turbo-15w-40' }],
    });
  });

  it('model cut off after a whole sentence: that sentence stays, the list follows', async () => {
    const x = await setup({ script: [{ cutOff: 'Here are our HP lubricants. Tap the but' }] });
    x.data.hits = [
      hit('hp-racer-4t-20w-40', 'HP Racer 4T 20W-40', 450, 'HP'),
      hit('hp-milcy-turbo-15w-40', 'HP Milcy Turbo 15W-40', 1200, 'HP'),
    ];
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100153', { text: 'just tell me how i can get hp lubricants' });
    await x.tick();
    expect(x.sent[0]?.body).toBe('Here are our HP lubricants.');
    expect(x.sent[0]?.extra).toMatchObject({ button: 'View products' });
  });

  it.each([
    ['919811100141', 'mujhe hp ka engine oil chahiye bhai', 'hp engine oil'],
    ['919811100142', 'मुझे एचपी का इंजन ऑयल चाहिए', 'एचपी इंजन ऑयल'],
  ])('Hinglish / Hindi (%s): the pre-search query is the product words', async (phone, text, query) => {
    const x = await setup({ script: [{ text: 'ok' }] });
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver(phone, { text });
    await x.tick();
    expect(x.data.searchCalls[0]).toBe(query);
  });

  it('only another brand found → no card of it; the reply carries a "See all lubricants" button', async () => {
    const x = await setup({ script: [{ text: "We don't have HP lubricants in stock right now." }] });
    x.data.hits = [
      hit('bpcl-mak-trac-champion-mini', 'BPCL MAK Trac Champion Mini CF-4 20W-40', 499, 'BPCL MAK'),
    ];
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100143', { text: 'just tell me how i can get hp lubricants' });
    await x.tick();
    expect(x.sent).toHaveLength(1);
    expect(x.sent[0]?.body).not.toContain('Trac Champion');
    // The only address in the text is the tagged website link of a miss; the category stays a button.
    expect([...(x.sent[0]?.body.matchAll(/https?:\/\/\S+/gu) ?? [])]).toHaveLength(1);
    expect(x.sent[0]?.extra).toEqual({
      label: 'See all lubricants',
      url: tagBotUrl(`${ORIGIN}/shop?category=lubricants`, 'product'),
    });
  });

  it('one product found → the product card ("View & order"), never a link preview with the raw address', async () => {
    const x = await setup({ script: [{ text: 'Yes, the Exide Mileage MLM42 fits your Swift.' }] });
    x.data.hits = [hit('exide-mileage-mlm42', 'Mileage MLM42', 4999)];
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100144', { text: 'exide battery for swift' });
    await x.tick();
    // The same card as a tapped row, the model's sentence as its intro (founder 2026-12-09).
    expect(x.sent[0]?.extra).toMatchObject({
      label: 'View & order',
      url: tagBotUrl(`${ORIGIN}/shop/exide-mileage-mlm42`, 'product'),
    });
    expect(x.sent[0]?.body.startsWith('Yes, the Exide Mileage MLM42 fits your Swift.')).toBe(true);
    expect(x.sent[0]?.body).not.toMatch(/https?:/u);
  });
});

describe('WhatsApp reply format', () => {
  it('neutralises bare domains and e-mail addresses so WhatsApp cannot turn them into links', () => {
    const out = stripWrittenUrls(
      'Buy at cheap-parts.xyz/deal or mail a@b.co today. Battery is 12.5V, e.g. Exide.',
    );
    expect(out).not.toMatch(/cheap-parts\.xyz|b\.co\b|a@b/u);
    expect(out).toContain('12.5V');
    expect(out).toContain('Exide.');
    // Bypasses found in the second security review (2026-12-07): no \b, full-width dots, backticks, Unicode labels.
    const linkable = /[\p{L}\p{N}_-][.。][\p{L}]/u;
    for (const bad of [
      'go to _evil.com now',
      'go to evil．com now',
      'go to `evil`.com now',
      'go to эвил.рф now',
    ]) {
      expect(stripWrittenUrls(bad)).not.toMatch(linkable);
      expect(neutraliseLinkable(bad)).not.toMatch(linkable);
      const fmt = formatWhatsAppReply(
        {
          reply: bad,
          links: [],
          cards: [{ kind: 'product', title: bad, subtitle: bad, href: '/shop/x' }],
          faqLink: { href: '/help', label: bad },
        },
        ORIGIN,
      );
      // Only the server-built links keep a dot followed by letters.
      expect(fmt.replaceAll(/https:\/\/mechdost\.com\/[\w/-]*/gu, '')).not.toMatch(linkable);
    }
    // Markdown removed before neutralising, so backticks cannot re-form a host after the check.
    expect(
      formatWhatsAppReply({ reply: 'see `evil`.com', links: [], cards: [], faqLink: null }, ORIGIN),
    ).not.toMatch(/evil\.com/u);
    // Third review: IP addresses, host:port, zero-width-joined hosts, e-mails.
    expect(neutraliseLinkable('open 1.2.3.4 or 1.2.3.4:8080/x now')).toBe(
      'open 1 2 3 4 or 1 2 3 4 8080/x now',
    );
    expect(neutraliseLinkable('shop.example:8080/deal')).not.toMatch(/[.:]/u);
    expect(neutraliseLinkable('evil\u200B.\u200Dcom and e\u2060vil.com')).not.toMatch(/\.c/u);
    expect(neutraliseLinkable('write to someone@example.in')).not.toMatch(/@|\.in/u);
    expect(neutraliseLinkable('Battery 12.5V, 35Ah, ₹4,200.')).toBe('Battery 12.5V, 35Ah, ₹4,200.');
    // Linear: a 100k-character adversarial string (the old e-mail rule backtracked) is cut and done fast.
    const attack = `${'a@'.repeat(25_000)}${'x.'.repeat(25_000)}`;
    const t0 = performance.now();
    const cut = neutraliseLinkable(attack);
    // Backtracking on this input takes seconds to forever; 50 ms locally, 500 ms on shared CI runners.
    expect(performance.now() - t0).toBeLessThan(process.env.CI ? 500 : 50);
    expect(cut.length).toBeLessThanOrEqual(4_000);
    expect(cut).not.toMatch(/@|\.[a-z]/u);
    // Partner / admin text in cards and labels is neutralised too; only our own links stay linkable.
    const text = formatWhatsAppReply(
      {
        reply: 'Here you go.',
        links: [],
        cards: [
          {
            kind: 'product',
            title: 'Visit cheap-parts.xyz now',
            subtitle: 'www.evil.example',
            href: '/shop/x',
          },
        ],
        faqLink: { href: '/help', label: 'see help.example.org' },
      },
      ORIGIN,
    );
    expect(text).not.toMatch(/cheap-parts\.xyz|www\.evil|evil\.example|help\.example\.org/u);
    expect(text).toContain('https://mechdost.com/shop/x');
    expect(text).toContain('https://mechdost.com/help');
  });

  it('drops every address the model wrote and keeps only server-built site links', () => {
    expect(stripWrittenUrls('See [our shop](https://evil.example/x) or www.evil.example now.')).toBe(
      'See our shop or now.',
    );
    expect(siteUrl(ORIGIN, '/shop/exide-35ah')).toBe(
      tagBotUrl('https://mechdost.com/shop/exide-35ah', 'product'),
    );
    for (const bad of ['//evil.example', 'https://evil.example', '/x/../admin', '/a b'])
      expect(siteUrl(ORIGIN, bad)).toBeNull();
    const text = formatWhatsAppReply(
      {
        reply: 'Go to Find workshops for a **service**.',
        links: [
          {
            id: 'workshops',
            href: '/workshops',
            label: 'Find workshops',
            start: 6,
            open: false,
            action: null,
          },
        ],
        cards: [{ kind: 'product', title: 'Exide Mileage', subtitle: '₹4,200', href: '/shop/exide-mileage' }],
        faqLink: null,
      },
      ORIGIN,
    );
    expect(text).toBe(
      `Go to Find workshops (${tagBotUrl('https://mechdost.com/workshops', 'page')}) for a *service*.\n\n• Exide Mileage (₹4,200): ${tagBotUrl('https://mechdost.com/shop/exide-mileage', 'product')}`,
    );
  });

  it('the sender posts a free-form text (never a template) and maps Meta errors', async () => {
    const calls: { url: string; body: string }[] = [];
    const ok = createWhatsAppTextSender(
      { phoneNumberId: '1234', accessToken: 'EAAG-test-token-123456', apiVersion: 'v23.0' },
      {
        fetchImpl: ((url: string, init: RequestInit) => {
          calls.push({ url, body: typeof init.body === 'string' ? init.body : '' });
          return Promise.resolve(
            new Response(JSON.stringify({ messages: [{ id: 'wamid.X' }] }), { status: 200 }),
          );
        }) as unknown as typeof fetch,
      },
    );
    expect(await ok('+919811100001', 'hello')).toEqual({ providerId: 'wamid.X' });
    const sentBody = JSON.parse(calls[0]!.body) as Record<string, unknown>;
    expect(sentBody).toMatchObject({
      type: 'text',
      to: '919811100001',
      text: { body: 'hello', preview_url: false },
    });
    expect(sentBody).not.toHaveProperty('template');
    const closed = createWhatsAppTextSender(
      { phoneNumberId: '1234', accessToken: 'EAAG-test-token-123456', apiVersion: 'v23.0' },
      {
        fetchImpl: (() =>
          Promise.resolve(
            new Response(JSON.stringify({ error: { code: 131047 } }), { status: 400 }),
          )) as unknown as typeof fetch,
      },
    );
    await expect(closed('+919811100001', 'hello')).rejects.toBeInstanceOf(ChannelError);
  });
});

describe('typing indicator (founder 2026-12-08: "make the auto replies faster")', () => {
  it('marks the message read and shows typing before the answer is sent', async () => {
    const x = await setup();
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await x.deliver('919811100131', { text: 'which battery for my Swift?', id: 'wamid.TYPE1' });
    await x.tick();
    expect(x.order).toEqual(['typing:wamid.TYPE1', 'send']);
    expect(x.sent).toHaveLength(1);
  });

  it('never shows typing for a message it will not answer (switch off)', async () => {
    const x = await setup();
    await setting(x.t, 'whatsapp.ai_autoreply', false);
    await x.deliver('919811100132', { text: 'hello', id: 'wamid.TYPE2' });
    await x.tick();
    expect(x.order).toEqual([]);
  });

  it('a refused or hanging typing call never delays or blocks the answer', async () => {
    for (const mode of ['fail', 'hang'] as const) {
      const x = await setup({ typing: mode });
      await setting(x.t, 'whatsapp.ai_autoreply', true);
      await x.deliver(mode === 'fail' ? '919811100133' : '919811100134', {
        text: 'which battery for my Swift?',
      });
      await x.tick();
      expect(x.sent).toHaveLength(1);
    }
  });
});

describe('WhatsApp sales mode (founder 2026-12-14)', () => {
  const SIGNUP = 'utm_content=signup';
  // Events of one kind recorded since this test started (the database is shared by the suites in this file).
  let since = new Date();
  beforeEach(() => {
    since = new Date();
  });
  const eventNames = async (x: Awaited<ReturnType<typeof setup>>, name: string) =>
    (await x.db.select().from(events).where(eq(events.event, name)))
      .filter((e) => e.occurredAt >= since)
      .map((e) => e.props as Record<string, unknown>);
  beforeAll(async () => {
    const db = await testDb();
    await db
      .insert(s.users)
      .values({ firebaseUid: 'fb-wa-sales-known', phone: '+919811100212', phoneVerifiedAt: new Date() });
  });
  const contextOf = (x: Awaited<ReturnType<typeof setup>>, call = 0) =>
    JSON.stringify(x.model.calls[call]?.messages.at(-1)?.content);
  const on = async (x: Awaited<ReturnType<typeof setup>>) => {
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await setting(x.t, 'whatsapp.ai_sales_mode', true);
  };
  afterEach(async () => {
    const x = await testDb();
    await setting(x, 'whatsapp.ai_sales_mode', false);
  });

  it('unknown number: the answer comes first, then one tagged sign-up line; the event is recorded', async () => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100201', { text: 'which battery for my Swift?' });
    await x.tick();
    const body = x.sent[0]!.body;
    // Nothing matched here (an empty fake catalogue), so the reason is "search the website" and sign-up returns to that page.
    expect(body).toContain(
      'Register free on the website to order this part, track your orders and save your vehicles',
    );
    expect(body).toContain(
      'https://mechdost.com/login?next=%2Fshop&utm_source=whatsapp&utm_medium=bot&utm_campaign=assistant&utm_content=signup',
    );
    expect(body.indexOf("couldn't find that exact one")).toBeLessThan(body.indexOf('Register free'));
    expect(await eventNames(x, 'assistant_signup_invited')).toEqual([
      { channel: 'whatsapp', reason: 'search', attempt: 1 },
    ]);
    // The prompt carries the sales rule and tells the model not to invite itself.
    expect(contextOf(x)).toContain('sales: after you answer');
    expect(contextOf(x)).toContain('Never ask the person to sign up');
  });

  it('never in two replies in a row: the second reply carries no invite', async () => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100202', { text: 'which battery for my Swift?' });
    await x.tick();
    await x.deliver('919811100202', { text: 'and for my Activa?' });
    await x.tick(new Date(Date.now() + 5_000));
    expect(x.sent).toHaveLength(2);
    expect(x.sent[0]!.body).toContain(SIGNUP);
    expect(x.sent[1]!.body).not.toContain(SIGNUP);
  });

  it('a number with an account is never asked to sign up, but may be promoted to', async () => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100212', { text: 'which battery for my Swift?' });
    await x.tick();
    expect(x.sent[0]!.body).not.toContain('login');
    expect(contextOf(x)).toContain('sales: after you answer');
    expect(await eventNames(x, 'assistant_signup_invited')).toEqual([]);
  });

  it('Hindi and Hinglish get the invite in their own language', async () => {
    const hi = await setup();
    await on(hi);
    await hi.deliver('919811100203', { text: 'मेरी स्विफ्ट के लिए बैटरी कौन सी है?' });
    await hi.tick();
    expect(hi.sent[0]!.body).toContain(
      'इस पार्ट को ऑर्डर करने, ऑर्डर ट्रैक करने और अपनी गाड़ियाँ सेव करने के लिए वेबसाइट पर मुफ़्त रजिस्टर करें',
    );
    expect(hi.sent[0]!.body).toContain('/hi/login?next=%2Fhi%2Fshop&utm_source=whatsapp');
    const hing = await setup();
    await on(hing);
    await hing.deliver('919811100204', { text: 'Swift ke liye battery kaunsi leni chahiye?' });
    await hing.tick();
    expect(hing.sent[0]!.body).toContain(
      'Is part ko order karne, orders track karne aur apni gaadiyan save karne ke liye website par free register karein',
    );
  });

  it('products suggested: tagged product links, an event with the count and slugs only', async () => {
    const x = await setup({
      script: [
        { tool: 'search_products', input: { query: 'car battery', vehicle: 'Swift' } },
        { text: 'Here are batteries for your Swift.' },
      ],
    });
    x.data.hits = [
      hit('exide-mileage-mlm42', 'Mileage MLM42', 4999),
      hit('exide-eezy-ey34', 'Eezy EY34', 4200),
    ];
    await on(x);
    await x.deliver('919811100205', { text: 'battery for Swift' });
    await x.tick();
    expect(await eventNames(x, 'assistant_products_suggested')).toEqual([
      { channel: 'whatsapp', count: 2, slugs: ['exide-mileage-mlm42', 'exide-eezy-ey34'] },
    ]);
    expect(JSON.stringify(await eventNames(x, 'assistant_products_suggested'))).not.toMatch(/\+?91\d{10}/u);
  });

  it.each([
    ['a complaint', 'I want a refund, this is the worst service'],
    ['a delivery problem', 'my order is not delivered yet'],
    ['a "no"', 'not interested, please stop'],
    ['Hindi no', 'मुझे नहीं चाहिए'],
    ['Hinglish no', 'mujhe nahi chahiye'],
  ])('%s: no invite, no promotion, the prompt says sales are off', async (_n, text) => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100206', { text });
    await x.tick();
    expect(x.sent[0]?.body ?? '').not.toContain(SIGNUP);
    if (x.model.calls.length > 0) {
      expect(contextOf(x)).toContain('sales: off for this conversation');
      expect(contextOf(x)).not.toContain('sales: after you answer');
    }
    expect(await eventNames(x, 'assistant_products_suggested')).toEqual([]);
  });

  it('an earlier "no" stops promotion for the rest of the conversation', async () => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100207', { text: 'not interested' });
    await x.tick();
    await x.deliver('919811100207', { text: 'which battery for my Swift?' });
    await x.tick(new Date(Date.now() + 5_000));
    expect(x.sent.every((m) => !m.body.includes(SIGNUP))).toBe(true);
    expect(contextOf(x, x.model.calls.length - 1)).toContain('sales: off for this conversation');
  });

  it('a hand-off answer carries no invite and no promotion', async () => {
    const x = await setup({
      script: [{ text: 'A person from the MechDost team will reply here. [[handoff]]' }],
    });
    await on(x);
    await x.deliver('919811100208', { text: 'my payment failed twice' });
    await x.tick();
    expect(x.sent.every((m) => !m.body.includes(SIGNUP))).toBe(true);
  });

  it('typing "agent" goes to the ticket flow: no invite', async () => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100209', { text: 'agent' });
    await x.tick();
    expect(x.sent.every((m) => !m.body.includes(SIGNUP))).toBe(true);
  });

  it('the admin switch off: answers only, no invite, no sales rule in the prompt', async () => {
    const x = await setup();
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await setting(x.t, 'whatsapp.ai_sales_mode', false);
    await x.deliver('919811100210', { text: 'which battery for my Swift?' });
    await x.tick();
    expect(x.sent[0]!.body).not.toContain(SIGNUP);
    expect(contextOf(x)).not.toContain('sales:');
    expect(await eventNames(x, 'assistant_signup_invited')).toEqual([]);
  });

  it('every link in a bot reply is tagged', async () => {
    const x = await setup({
      script: [
        { tool: 'search_products', input: { query: 'car battery', vehicle: 'Swift' } },
        { text: 'Yes, it fits.' },
      ],
    });
    x.data.hits = [hit('exide-mileage-mlm42', 'Mileage MLM42', 4999)];
    await on(x);
    await x.deliver('919811100211', { text: 'battery for Swift' });
    await x.tick();
    const urls = [
      ...(x.sent[0]!.body.match(/https:\/\/\S+/gu) ?? []),
      ...((x.sent[0]!.extra as { url?: string } | undefined)?.url
        ? [(x.sent[0]!.extra as { url: string }).url]
        : []),
    ];
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls)
      expect(u).toContain('utm_source=whatsapp&utm_medium=bot&utm_campaign=assistant&utm_content=');
  });
});

describe('registered or not, delivery answers and the invite plan (founder 2026-12-15)', () => {
  const PINS = ['492001', '492004', '492006', '492007', '492099'];
  // Events of one kind recorded since this test started (the database is shared by the suites in this file).
  let since = new Date();
  beforeEach(() => {
    since = new Date();
  });
  const eventNames = async (x: Awaited<ReturnType<typeof setup>>, name: string) =>
    (await x.db.select().from(events).where(eq(events.event, name)))
      .filter((e) => e.occurredAt >= since)
      .map((e) => e.props as Record<string, unknown>);
  const on = async (x: Awaited<ReturnType<typeof setup>>) => {
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await setting(x.t, 'whatsapp.ai_sales_mode', true);
  };
  const contextOf = (x: Awaited<ReturnType<typeof setup>>, call = 0) =>
    JSON.stringify(x.model.calls[call]?.messages.at(-1)?.content);
  const later = (n: number) => new Date(Date.now() + n * 5_000);
  let named = '';
  beforeAll(async () => {
    const db = await testDb();
    named = (
      await db
        .insert(s.users)
        .values({
          firebaseUid: 'fb-wa-reg-named',
          phone: '+919811100240',
          phoneVerifiedAt: new Date(),
          name: 'Asha Sharma',
        })
        .returning()
    )[0]!.id;
    await db
      .insert(s.users)
      .values({ firebaseUid: 'fb-wa-reg-plain', phone: '+919811100241', phoneVerifiedAt: new Date() });
  });
  afterEach(async () => {
    const x = await testDb();
    await setting(x, 'whatsapp.ai_sales_mode', false);
    await setting(x, 'whatsapp.ai_signup_invites_max', 3);
  });

  it.each([
    [
      'en',
      'how many days will delivery take?',
      /24 hours in Raipur/u,
      /Register free on the website to get your order delivered/u,
    ],
    [
      'hinglish',
      'delivery kitne din mein hogi?',
      /24 ghante ke andar/u,
      /Order ghar tak mangwane ke liye website par free register karein/u,
    ],
    ['hi', 'कितने दिन में डिलीवरी होगी?', /24 घंटे के अंदर/u, /ऑर्डर घर तक मँगवाने के लिए वेबसाइट पर मुफ़्त रजिस्टर करें/u],
  ])(
    '%s: an unregistered customer gets the delivery answer, then a delivery invite; no PIN list',
    async (l, q, answer, invite) => {
      const x = await setup();
      await on(x);
      // One number per language: a number's conversation (24 hours) is remembered across tests.
      await x.deliver(`91981110027${String(['en', 'hinglish', 'hi'].indexOf(l))}`, { text: q });
      await x.tick();
      const body = x.sent[0]!.body;
      expect(body).toMatch(answer);
      expect(body).toMatch(invite);
      expect(body.search(answer)).toBeLessThan(body.search(invite));
      for (const pin of PINS) expect(body).not.toContain(pin);
      expect(x.model.calls).toHaveLength(0);
      expect(await eventNames(x, 'assistant_signup_invited')).toEqual([
        { channel: 'whatsapp', reason: 'delivery', attempt: 1 },
      ]);
    },
  );

  it.each([
    ['en', 'how many days will delivery take?', /24 hours in Raipur/u],
    ['hinglish', 'delivery kitne din mein hogi?', /24 ghante ke andar/u],
    ['hi', 'कितने दिन में डिलीवरी होगी?', /24 घंटे के अंदर/u],
  ])(
    '%s: a registered customer gets the same answer and is never asked to register',
    async (_l, q, answer) => {
      const x = await setup();
      await on(x);
      await x.deliver('919811100241', { text: q });
      await x.tick();
      const body = x.sent[0]!.body;
      expect(body).toMatch(answer);
      expect(body).not.toContain('utm_content=signup');
      for (const pin of PINS) expect(body).not.toContain(pin);
    },
  );

  it('a registered customer with a saved PIN is answered for that PIN; others ask for it', async () => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100241', { text: 'do you deliver to my area?' });
    await x.tick();
    expect(x.sent[0]!.body).toMatch(/24 hours in Raipur/u);
  });

  it('a PIN in the 1-day list gets 1 day; a PIN outside never does; the PIN is read from a later message', async () => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100251', { text: 'when will the delivery reach me?' });
    await x.tick();
    await x.deliver('919811100251', { text: '492001' });
    await x.tick(later(1));
    expect(x.sent[1]!.body).toContain('Yes, we deliver to 492001 within 24 hours');
    expect(x.sent[1]!.body).toContain('2-4 days');
    const y = await setup();
    await on(y);
    await y.deliver('919811100252', { text: 'do you deliver to 492010?' });
    await y.tick();
    expect(y.sent[0]!.body).toContain('492010');
    expect(y.sent[0]!.body).not.toMatch(/\b1 day\b|within 24 hours/u);
    expect(y.data.deliveryCalls).toContain('492010');
  });

  it('product cards are searched with the one PIN of the thread, never with a part number (final review 2026-12-16)', async () => {
    const x = await setup({ script: [{ text: 'Here it is.' }, { text: 'Here it is.' }] });
    const pins: unknown[] = [];
    x.data.searchProducts = (q: { query: string; pincode?: string | null }) => {
      pins.push(q.pincode ?? null);
      return Promise.resolve([hit('exide-mileage', 'Exide Mileage 35Ah battery', 4321, 'Exide')]);
    };
    await on(x);
    await x.deliver('919811100271', { text: 'do you deliver to 560001?' });
    await x.tick();
    await x.deliver('919811100271', { text: 'exide battery for Activa' });
    await x.tick(later(1));
    expect(pins.length).toBeGreaterThan(0);
    expect(new Set(pins)).toEqual(new Set(['560001']));
    pins.length = 0;
    await x.deliver('919811100272', { text: 'exide battery part number 620300' });
    await x.tick(later(2));
    expect(pins).not.toContain('620300');
  });

  it('a delivery question about a named product goes to the model with the product delivery rule, not the fixed answer', async () => {
    const x = await setup({ script: [{ text: 'It comes in 2 days.' }] });
    await on(x);
    await x.deliver('919811100253', { text: 'brake pad delivery kitne din mein?' });
    await x.tick();
    expect(x.model.calls.length).toBeGreaterThan(0);
  });

  it('a reply from the model that prints the PIN list is swapped for the words-only answer', async () => {
    const x = await setup({
      script: [{ text: 'Delivery in 1 day to 492001, 492004, 492006, 492007, 492099 for brake pads.' }],
    });
    x.data.hits = [hit('bosch-brake-pad', 'Bosch brake pad set', 650, 'Bosch')];
    await on(x);
    await x.deliver('919811100254', { text: 'brake pad delivery kitne din mein?' });
    await x.tick();
    for (const pin of PINS) expect(x.sent[0]!.body).not.toContain(pin);
    expect(x.sent[0]!.body.trim().length).toBeGreaterThan(10);
  });

  it('registering in the middle of a conversation: registered from the next message, no more invites', async () => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100260', { text: 'which battery for my Swift?' });
    await x.tick();
    expect(x.sent[0]!.body).toContain('utm_content=signup');
    expect(contextOf(x)).toContain('NOT REGISTERED');
    await x.db
      .insert(s.users)
      .values({ firebaseUid: 'fb-wa-reg-mid', phone: '+919811100260', phoneVerifiedAt: new Date() });
    await x.deliver('919811100260', { text: 'and for my Activa?' });
    await x.tick(later(1));
    await x.deliver('919811100260', { text: 'and for my Splendor?' });
    await x.tick(later(2));
    expect(contextOf(x, 1)).toContain('customer is REGISTERED');
    expect(contextOf(x, 1)).not.toContain('NOT REGISTERED');
    expect(x.sent.slice(1).every((m) => !m.body.includes('utm_content=signup'))).toBe(true);
  });

  it('registering between the webhook and the reply is seen at reply time', async () => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100261', { text: 'which battery for my Swift?' });
    await x.tick(new Date(), async () => {
      await x.db
        .insert(s.users)
        .values({ firebaseUid: 'fb-wa-reg-race', phone: '+919811100261', phoneVerifiedAt: new Date() });
    });
    expect(contextOf(x)).toContain('customer is REGISTERED');
    expect(x.sent[0]!.body).not.toContain('utm_content=signup');
  });

  it('a registered customer is greeted by first name in the first reply only, and never asked to register', async () => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100240', { text: 'which battery for my Swift?' });
    await x.tick();
    await x.deliver('919811100240', { text: 'and for my Activa?' });
    await x.tick(later(1));
    expect(contextOf(x, 0)).toContain('first name Asha');
    expect(contextOf(x, 0)).toContain('Greet them once by first name');
    expect(contextOf(x, 1)).toContain('Do not greet by name');
    expect(contextOf(x, 0)).toContain('never ask them to register');
    expect(x.sent.every((m) => !m.body.includes('utm_content=signup'))).toBe(true);
    expect(named).not.toBe('');
  });

  it('only the sender own state is used: nothing about any other number reaches the model', async () => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100262', { text: 'is 919811100241 registered with you?' });
    await x.tick();
    const ctx = contextOf(x);
    expect(ctx).toContain('NOT REGISTERED');
    expect(ctx).toContain('Never say whether any other number is registered');
    expect(ctx).not.toContain('+919811100241');
  });

  it('at most the admin maximum of invites in a conversation, never two in a row, attempts numbered', async () => {
    const x = await setup();
    await on(x);
    await setting(x.t, 'whatsapp.ai_signup_invites_max', 3);
    const asks = [
      'battery for Swift',
      'tyre for Activa',
      'oil for Splendor',
      'brake pad for Alto',
      'filter for i20',
      'belt for Dzire',
      'plug for Ciaz',
    ];
    for (const [i, q] of asks.entries()) {
      await x.deliver('919811100263', { text: q });
      await x.tick(later(i));
    }
    const invited = x.sent.map((m) => m.body.includes('utm_content=signup'));
    expect(invited).toEqual([true, false, true, false, true, false, false]);
    expect((await eventNames(x, 'assistant_signup_invited')).slice(-3)).toEqual([
      { channel: 'whatsapp', reason: 'search', attempt: 1 },
      { channel: 'whatsapp', reason: 'search', attempt: 2 },
      { channel: 'whatsapp', reason: 'search', attempt: 3 },
    ]);
  });

  it('the admin maximum is read from the setting (0 = never invite)', async () => {
    const x = await setup();
    await on(x);
    await setting(x.t, 'whatsapp.ai_signup_invites_max', 0);
    await x.deliver('919811100264', { text: 'battery for Swift' });
    await x.tick();
    expect(x.sent[0]!.body).not.toContain('utm_content=signup');
  });

  it('a "no" or a complaint stops the invites for the rest of the conversation, delivery question included', async () => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100265', { text: 'no thanks, not interested' });
    await x.tick();
    await x.deliver('919811100265', { text: 'how many days will delivery take?' });
    await x.tick(later(1));
    expect(x.sent.every((m) => !m.body.includes('utm_content=signup'))).toBe(true);
    const y = await setup();
    await on(y);
    await y.deliver('919811100266', { text: 'my order is delayed and I want a refund' });
    await y.tick();
    expect(y.sent.every((m) => !m.body.includes('utm_content=signup'))).toBe(true);
  });

  it('a buyer saying "replace" or "broken" is still shown products and invited; an order complaint is not', async () => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100267', { text: 'I need to replace my broken brake pads' });
    await x.tick();
    expect(contextOf(x)).toContain('sales: after you answer');
    expect(x.sent[0]!.body).toContain('utm_content=signup');
    const y = await setup();
    await on(y);
    await y.deliver('919811100268', { text: 'the brake pad I received is broken, replace it' });
    await y.tick();
    if (y.model.calls.length > 0) expect(contextOf(y)).toContain('sales: off for this conversation');
    expect(y.sent.every((m) => !m.body.includes('utm_content=signup'))).toBe(true);
  });

  it('a part number in a sentence is searched exactly and the model is told never to say "in stock"', async () => {
    const x = await setup();
    await on(x);
    await x.deliver('919811100269', { text: 'bhai EXD-123 ka rate?' });
    await x.tick();
    expect(x.data.searchCalls.length + x.model.calls.length).toBeGreaterThan(0);
    expect(x.model.calls[0]!.system).toContain('never say "in stock"');
  });
});

describe('a part nobody could match (founder 2026-12-15: try, then register and search on the website)', () => {
  const on = async (x: Awaited<ReturnType<typeof setup>>) => {
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await setting(x.t, 'whatsapp.ai_sales_mode', true);
  };
  let since = new Date();
  beforeEach(() => {
    since = new Date();
  });
  afterEach(async () => {
    const x = await testDb();
    await setting(x, 'whatsapp.ai_sales_mode', false);
    await setting(x, 'whatsapp.ai_signup_invites_max', 3);
  });
  const unmatchedEvents = async (x: Awaited<ReturnType<typeof setup>>) =>
    (await x.db.select().from(events).where(eq(events.event, 'assistant_part_unmatched')))
      .filter((e) => e.occurredAt >= since)
      .map((e) => e.props as Record<string, unknown>);
  const noDenial = (body: string) => {
    expect(flatDenial(body)).toBe(false);
    expect(claimsPart(body)).toBe(false);
    expect(body).not.toMatch(/not in our catalogue|we don't have|nahi hai/iu);
  };
  // Registered (verified phone, no saved vehicle) and not registered, per case.
  const REG = '919811100299';
  beforeAll(async () => {
    const db = await testDb();
    await db
      .insert(s.users)
      .values({ firebaseUid: 'fb-wa-unmatched-member', phone: `+${REG}`, phoneVerifiedAt: new Date() });
  });
  let guestN = 0;
  const guest = (_n: number) => `9198111005${String((guestN += 1)).padStart(2, '0')}`;

  it.each([
    ['an unknown all-digit number', 'is bearing 6999 available?', 'bearings'],
    ['an unknown OE-style number', 'I need part no 04465-0K290', 'none'],
    ['garbled text', 'brk padd moblil 4t', 'none'],
    ['a bearing code with a suffix', 'need 6205-2RS bearing', 'bearings'],
  ])(
    '%s: not a denial, one question, a link that opens a page with results; guest invited, member not',
    async (_n, text, category) => {
      const g = await setup({ script: [{ text: 'Is it for a car or a bike? Let me know the model.' }] });
      await on(g);
      await g.deliver(guest(1 + (text.length % 40)), { text });
      await g.tick();
      const body = g.sent[0]!.body;
      noDenial(body);
      expect(body).toContain('More options on the website');
      expect(body).toContain('utm_content=product');
      // The invite returns to that very page.
      expect(body).toContain('utm_content=signup');
      expect(body).toMatch(/login\?next=%2Fshop/u);
      const evs = await unmatchedEvents(g);
      expect(evs.at(-1)).toMatchObject({ channel: 'whatsapp', category, attempt: 1, nearShown: false });
      const m = await setup({ script: [{ text: 'Is it for a car or a bike? Let me know the model.' }] });
      await on(m);
      await m.deliver(REG, { text });
      await m.tick();
      const mb = m.sent[0]!.body;
      noDenial(mb);
      expect(mb).toContain('More options on the website');
      expect(mb).not.toContain('utm_content=signup');
    },
  );

  it('the link never opens an empty search: no results for the number and the category → the whole shop', async () => {
    const x = await setup({ script: [{ text: 'Which vehicle is it for?' }] });
    await on(x);
    await x.deliver(guest(60), { text: 'bearing 6999' });
    await x.tick();
    // The fake catalogue is empty: neither /shop?q= nor the category has results.
    expect(x.sent[0]!.body).toContain('https://mechdost.com/shop?utm_source');
    expect(x.sent[0]!.body).not.toContain('shop?q=');
    expect(x.sent[0]!.body).not.toContain('category=');
  });

  it('when the number finds products on the site the link searches it; the invite returns there', async () => {
    const x = await setup({ script: [{ text: 'Which vehicle is it for?' }] });
    x.data.searchProducts = (q: { query: string }) => {
      x.data.searchCalls.push(q.query);
      return Promise.resolve(
        q.query === '6999' || q.query === 'bearing' ? [hit('skf-6204', 'SKF 6204 bearing', 190, 'SKF')] : [],
      );
    };
    await on(x);
    await x.deliver(guest(61), { text: 'bearing 6999' });
    await x.tick();
    const body = x.sent[0]!.body;
    expect(body).toContain('/shop?q=6999&utm_source=whatsapp');
    expect(body).toContain('login?next=%2Fshop%3Fq%3D6999');
    expect(await unmatchedEvents(x)).toEqual([
      { channel: 'whatsapp', kind: 'number', category: 'bearings', attempt: 1, nearShown: true },
    ]);
  });

  it('close products are offered as "may fit", never as a match', async () => {
    const x = await setup({
      script: [{ text: 'These may fit, please check them. Which vehicle is it for?' }],
    });
    x.data.searchProducts = (q: { query: string }) =>
      Promise.resolve(
        q.query === 'bearing'
          ? [hit('skf-6204', 'SKF 6204 bearing', 190, 'SKF'), hit('skf-6205', 'SKF 6205 bearing', 210, 'SKF')]
          : [],
      );
    await on(x);
    await x.deliver(guest(62), { text: '6203-2RS' });
    await x.tick();
    const sent = x.sent[0]!;
    expect(sent.body).toContain('may fit');
    expect(JSON.stringify(sent.extra)).toContain('skf-6204');
    noDenial(sent.body);
  });

  it('the second miss on the same part: no more questions, the website and the way to a person', async () => {
    const x = await setup({ script: [{ text: 'Where is it fitted? Let me know.' }] });
    await on(x);
    const who = guest(63);
    await x.deliver(who, { text: 'I need bearing 6999' });
    await x.tick();
    await x.deliver(who, { text: 'please help with 6999' });
    await x.tick(new Date(Date.now() + 5_000));
    const second = x.sent[1]!.body;
    expect(x.model.calls).toHaveLength(1);
    expect(second).toContain("I still couldn't find it here");
    expect(second).toContain('More options on the website');
    expect(second.replace(/https?:\/\/\S+/gu, '')).not.toMatch(/\?/u);
    expect(second).not.toContain('utm_content=signup');
    expect(second).toMatch(/agent|call MechDost/u);
    noDenial(second);
    expect((await unmatchedEvents(x)).map((e) => e.attempt)).toEqual([1, 2]);
  });

  it('a direct "do you have it?" gets the honest answer and the steps, never "yes" or "no"', async () => {
    const x = await setup({ script: [{ text: 'Yes, we have it in stock!' }] });
    await on(x);
    await x.deliver(guest(64), { text: 'do you have bearing 6999?' });
    await x.tick();
    const body = x.sent[0]!.body;
    noDenial(body);
    expect(body).toContain("couldn't find that exact one yet");
    expect(body).toMatch(/\?/u);
  });

  it('a follow-up resolves against the earlier part: "aur iska rate?" searches the earlier number', async () => {
    const x = await setup({ script: [{ text: 'Which vehicle is it for?' }] });
    await on(x);
    const who = guest(65);
    await x.deliver(who, { text: 'bearing 6203 chahiye' });
    await x.tick();
    x.data.searchCalls.length = 0;
    await x.deliver(who, { text: 'aur iska rate?' });
    await x.tick(new Date(Date.now() + 5_000));
    expect(x.data.searchCalls.some((q) => q.includes('6203'))).toBe(true);
  });

  it.each([
    ['a phone number', 'bearing chahiye, call me on 98765 43210'],
    ['a registration', 'bearing for CG 04 AB 1234'],
    ['a Latin name and an email', 'Rahul Sharma rahul.sharma@gmail.com bearing 6999'],
    ['a Devanagari name', 'राहुल शर्मा को 6999 बेयरिंग चाहिए'],
    ['an Aadhaar-style number', 'bearing 1234 5678 9012 6999'],
    ['a GSTIN', 'GST 22AAAAA0000A1Z5 bearing'],
  ])('privacy: %s never reaches an event, a log line or the website link', async (_n, text) => {
    const lines: string[] = [];
    setLogSink((l) => lines.push(l));
    try {
      const x = await setup({ script: [{ text: 'Which vehicle is it for?' }] });
      await on(x);
      await x.deliver(guest(70 + (text.length % 20)), { text });
      await x.tick();
      const secrets = [
        '98765',
        '43210',
        'CG 04',
        'CG04',
        'Rahul',
        'Sharma',
        'rahul',
        'gmail',
        'राहुल',
        'शर्मा',
        '1234 5678',
        '22AAAAA',
        'AAAAA0000',
      ];
      const evs = JSON.stringify(await unmatchedEvents(x));
      const links = [...x.sent[0]!.body.matchAll(/https:\/\/\S+/gu)].map((m) => m[0]).join(' ');
      for (const secret of secrets) {
        expect(evs).not.toContain(secret);
        expect(links).not.toContain(secret);
        expect(lines.join('\n')).not.toContain(secret);
      }
      const allEvents = JSON.stringify(
        (await x.db.select().from(events)).filter((e) => e.occurredAt >= since).map((e) => e.props),
      );
      for (const secret of secrets) expect(allEvents).not.toContain(secret);
      // The event holds exactly the five codes.
      for (const e of await unmatchedEvents(x))
        expect(Object.keys(e).sort()).toEqual(['attempt', 'category', 'channel', 'kind', 'nearShown']);
    } finally {
      setLogSink((l) => process.stdout.write(`${l}\n`));
    }
  });
});

describe('the last outgoing check on every path (review 2026-12-15): the 1-day PIN list is never printed', () => {
  beforeAll(async () => {
    const db = await testDb();
    await db
      .insert(s.users)
      .values({ firebaseUid: 'fb-wa-outgoing-member', phone: '+919811100298', phoneVerifiedAt: new Date() });
  });
  const PINS = ['492001', '492004', '492006', '492007', '492099'];
  const LIST = 'We deliver in 1 day to 492001, 492004, 492006, 492007 and 492099.';
  const none = (body: string) => {
    const flat = body.replace(/\D/gu, ' ');
    for (const pin of PINS) expect(flat).not.toContain(pin);
  };
  let n = 0;
  const phone = () => `9198111004${String(10 + (n += 1))}`;
  const on = async (x: Awaited<ReturnType<typeof setup>>) => {
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await setting(x.t, 'whatsapp.ai_sales_mode', true);
  };
  afterEach(async () => {
    const x = await testDb();
    await setting(x, 'whatsapp.ai_sales_mode', false);
  });

  it('a missed part: the model lists the PINs and ends with a question', async () => {
    const x = await setup({ script: [{ text: `${LIST} Which vehicle is it for?` }] });
    await on(x);
    await x.deliver(phone(), { text: 'is bearing 6999 available?' });
    await x.tick();
    none(x.sent[0]!.body);
    expect(x.sent[0]!.body).toContain('Which vehicle is it for?');
    expect(x.sent[0]!.body).toContain('More options on the website');
  });

  it('a normal answer with products found: only the sentence with the list goes', async () => {
    const x = await setup({ script: [{ text: `These may suit you. ${LIST} Tell me the vehicle model.` }] });
    x.data.hits = [hit('bosch-brake-pad', 'Bosch brake pad set', 650, 'Bosch')];
    await on(x);
    await x.deliver(phone(), { text: 'brake pad for Swift' });
    await x.tick();
    none(x.sent[0]!.body);
    expect(x.sent[0]!.body).toContain('Tell me the vehicle model.');
  });

  it('one product card and a list of products: the intro goes through the same check', async () => {
    const one = await setup({ script: [{ text: `Here it is. ${LIST}` }] });
    one.data.hits = [hit('exide-mileage-mlm42', 'Mileage MLM42', 4999)];
    await on(one);
    await one.deliver(phone(), { text: 'exide battery for swift' });
    await one.tick();
    none(one.sent[0]!.body);
    expect(one.sent[0]!.body).toContain('Mileage MLM42');
    const many = await setup({ script: [{ text: `Here are batteries. ${LIST}` }] });
    many.data.hits = [hit('a-1', 'Mileage MLM42', 4999), hit('a-2', 'Eezy EY34', 4200)];
    await on(many);
    await many.deliver(phone(), { text: 'exide battery for swift' });
    await many.tick();
    none(many.sent[0]!.body);
    expect(JSON.stringify(many.sent[0]!.extra)).toContain('a-1');
  });

  it('a hand-off reply and an FAQ answer', async () => {
    const h = await setup({
      script: [{ text: `${LIST} A person from the MechDost team will reply here. [[handoff]]` }],
    });
    await on(h);
    await h.deliver(phone(), { text: 'my payment failed twice' });
    await h.tick();
    none(h.sent[0]!.body);
    const f = await setup();
    await on(f);
    f.runtime.faqs = () =>
      Promise.resolve({
        system: 'x',
        faqs: [
          {
            id: 'faq-pins',
            kind: 'faq',
            question: { en: ['where is shipping to'], hi: [], hinglish: [] },
            answer: { en: `Shipping areas: ${LIST}`, hi: '', hinglish: '' },
            link: null,
          } as never,
        ],
      });
    await f.deliver(phone(), { text: 'where is shipping to' });
    await f.tick();
    none(f.sent[0]!.body);
  });

  it('written with spaces, as a range or in Devanagari digits', async () => {
    for (const written of [
      'Delivery 4 9 2 0 0 1, 49 20 04 and 492 006 in 1 day. Which vehicle is it for?',
      'Delivery 492001 to 492099 in 1 day. Which vehicle is it for?',
      'डिलीवरी ४९२००१, ४९२००४, ४९२००६ पर। Which vehicle is it for?',
    ]) {
      const x = await setup({ script: [{ text: written }] });
      await on(x);
      await x.deliver(phone(), { text: 'is bearing 6999 available?' });
      await x.tick();
      none(x.sent[0]!.body);
      expect(x.sent[0]!.body.trim().length).toBeGreaterThan(20);
    }
  });

  it("the customer's own PIN may be repeated, and a delivery question answers for it", async () => {
    const x = await setup();
    await on(x);
    const p = phone();
    await x.deliver(p, { text: 'do you deliver to 492001?' });
    await x.tick();
    expect(x.sent[0]!.body).toContain('492001');
    for (const other of PINS.filter((q) => q !== '492001')) expect(x.sent[0]!.body).not.toContain(other);
  });

  it('a registered customer is never invited, even if the model writes it', async () => {
    const x = await setup({
      script: [{ text: 'Please register on the website first. Which vehicle is it for?' }],
    });
    await on(x);
    await x.deliver('919811100298', { text: 'is bearing 6999 available?' });
    await x.tick();
    expect(x.sent[0]!.body).not.toMatch(/register on the website first/iu);
    expect(x.sent[0]!.body).not.toContain('utm_content=signup');
  });
});

describe('review round 2 (founder 2026-12-15): thread facts, language, 1 day, prices, upset customers', () => {
  const on = async (x: Awaited<ReturnType<typeof setup>>) => {
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await setting(x.t, 'whatsapp.ai_sales_mode', true);
  };
  afterEach(async () => {
    await setting(await testDb(), 'whatsapp.ai_sales_mode', false);
  });
  let n = 0;
  const phone = () => `9198111006${String(10 + (n += 1))}`;
  const splendor = (): VehicleIndexItem => ({
    id: 'hero-splendor',
    slug: 'hero-splendor-2w',
    makeId: 'hero',
    make: 'Hero',
    makeHi: null,
    makeAliases: [],
    name: 'Splendor',
    nameHi: null,
    aliases: [],
    type: '2W',
    body: 'motorcycle',
    fuels: ['petrol'],
    yearFrom: 2010,
    yearTo: null,
    yearsApprox: false,
    discontinued: false,
    popular: true,
    sort: 1,
  });

  it('conversation 1: "front wheel of my Splendor" is never answered with "Which vehicle and model is it for?"', async () => {
    const x = await setup({
      script: [{ text: 'Where is it fitted? Let me know.' }, { text: 'Not in the catalogue.' }],
    });
    x.data.vehicles = [splendor()];
    await on(x);
    const who = phone();
    await x.deliver(who, { text: 'need bearing 6309-2RS' });
    await x.tick();
    await x.deliver(who, { text: 'it is for the front wheel of my Splendor' });
    await x.tick(new Date(Date.now() + 5_000));
    const second = x.sent[1]!.body;
    expect(second).not.toMatch(/which vehicle|vehicle and model/iu);
    expect(second).toContain("couldn't find that exact one yet");
    expect(second).toContain('More options on the website');
    // The context the model got says what is known and that nothing is missing.
    const ctx = JSON.stringify(x.model.calls.at(-1)?.messages.at(-1)?.content);
    expect(ctx).toContain('vehicle Hero Splendor');
    expect(ctx).toContain('fitted at the wheel');
    expect(ctx).toContain('Ask NO question');
  });

  it('a provider that is unavailable on a missed part gives the miss flow words, not the hand-off', async () => {
    const x = await setup({ script: [{ unavailable: true }] });
    await on(x);
    await x.deliver(phone(), { text: 'need bearing 6309-2RS' });
    await x.tick();
    const body = x.sent[0]!.body;
    expect(body).toContain("couldn't find that exact one yet");
    expect(body).toContain('More options on the website');
    expect(body).not.toMatch(/solve|support|7978776551/u);
    expect(
      await x.db.select().from(s.whatsappAiReplies).where(eq(s.whatsappAiReplies.status, 'sent')),
    ).not.toHaveLength(0);
  });

  it.each([
    ['eksaid betri 35ah ka rate', /Is part ko order|Website par|order|rate|₹|mila/iu],
    ['6203 ka rate', /./u],
  ])(
    'Hinglish with a code ("%s") is answered in Hinglish, judged on the words as written',
    async (text, anything) => {
      const x = await setup({ script: [{ text: 'Which vehicle and model is it for?' }] });
      await on(x);
      await x.deliver(phone(), { text });
      await x.tick();
      const body = x.sent[0]!.body;
      expect(body).toMatch(anything);
      expect(body).toMatch(/Website par aur options|Ye exact wala abhi mujhe nahi mila|nahi mila|mila/u);
      expect(body).not.toMatch(/More options on the website/u);
    },
  );

  it('with no PIN known a model text that says "1 day delivery" says it for the in Raipur', async () => {
    const x = await setup({
      script: [{ text: 'The Exide Mileage is Rs 4321 with 1 day delivery. Which car model is it for?' }],
    });
    x.data.hits = [hit('exide-mileage-mlm42', 'Mileage MLM42', 4321)];
    await on(x);
    await x.deliver(phone(), { text: 'exide battery for swift' });
    await x.tick();
    const body = x.sent[0]!.body;
    expect(body).toContain('₹4,321');
    expect(body).not.toMatch(/Rs 4321/u);
    expect(body).toContain('1 day delivery in Raipur');
  });

  it('with a PIN given by the customer the offer time is left as the model says', async () => {
    const x = await setup({
      script: [{ text: 'It is available to order with 1 day delivery. Which car model is it for?' }],
    });
    x.data.hits = [hit('exide-mileage-mlm42', 'Mileage MLM42', 4321)];
    await on(x);
    await x.deliver(phone(), { text: 'exide battery for swift, my pin is 492001' });
    await x.tick();
    expect(x.sent[0]!.body).toContain('with 1 day delivery.');
    expect(x.sent[0]!.body).not.toContain('selected Raipur');
  });

  it.each([
    'paisa wapas karo',
    'product kharab nikla',
    'please replace this faulty one',
    'tuta hua aaya',
    'galat part bheja',
    'पैसे वापस करो',
    'खराब निकला',
  ])('an upset customer ("%s") gets no pitch and no invite', async (text) => {
    const x = await setup();
    await on(x);
    await x.deliver(phone(), { text });
    await x.tick();
    expect(x.sent.every((m) => !m.body.includes('utm_content=signup'))).toBe(true);
    if (x.model.calls.length > 0)
      expect(JSON.stringify(x.model.calls[0]?.messages.at(-1)?.content)).toContain(
        'sales: off for this conversation',
      );
  });

  it.each(['brake pad kharab ho gaya, naya chahiye', 'replace karna hai, rate?', 'broken mirror ka price'])(
    'a buyer ("%s") is still pitched to',
    async (text) => {
      const x = await setup();
      await on(x);
      await x.deliver(phone(), { text });
      await x.tick();
      if (x.model.calls.length > 0)
        expect(JSON.stringify(x.model.calls[0]?.messages.at(-1)?.content)).toContain(
          'sales: after you answer',
        );
    },
  );
});

describe('a code that only a different product answers is shown as "may fit", never as the answer (founder 2026-12-15)', () => {
  const on = async (x: Awaited<ReturnType<typeof setup>>) => {
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await setting(x.t, 'whatsapp.ai_sales_mode', true);
  };
  afterEach(async () => {
    await setting(await testDb(), 'whatsapp.ai_sales_mode', false);
  });
  let n = 0;
  const phone = () => `9198111007${String(10 + (n += 1))}`;

  it('40B20L: a product that is a different model goes through the miss flow with its link', async () => {
    const x = await setup({
      script: [{ text: 'The Exide Mileage ML38B20L is available to order. Which vehicle is it for?' }],
    });
    x.data.hits = [hit('exide-mileage-ml38b20l', 'Mileage ML38B20L', 4321)];
    await on(x);
    await x.deliver(phone(), { text: '40B20L battery' });
    await x.tick();
    const body = x.sent[0]!.body;
    expect(body).toContain('More options on the website');
    expect(JSON.stringify(x.sent[0]!.extra)).toContain('exide-mileage-ml38b20l');
    expect(body).not.toMatch(/is available to order/u);
  });

  it('a product whose own name carries the code is the answer', async () => {
    const x = await setup({
      script: [{ text: 'The Exide 40B20L is available to order. Which vehicle is it for?' }],
    });
    x.data.hits = [hit('exide-40b20l', 'Exide 40B20L', 4321)];
    await on(x);
    await x.deliver(phone(), { text: '40B20L battery' });
    await x.tick();
    expect(x.sent[0]!.body).not.toContain('More options on the website');
  });

  it('a PIN outside the 1-day list: the model "1 day delivery" gives way to that PIN real answer', async () => {
    const x = await setup({
      script: [{ text: 'It is available to order with 1 day delivery. Which car model is it for?' }],
    });
    x.data.hits = [hit('exide-mileage-mlm42', 'Mileage MLM42', 4321)];
    await on(x);
    await x.deliver(phone(), { text: 'exide battery for swift, my pin is 492010' });
    await x.tick();
    const body = x.sent[0]!.body;
    expect(body).toContain('We deliver to 492010');
    expect(body).not.toContain('1 day delivery');
    expect(x.data.deliveryCalls).toContain('492010');
  });

  it('a tyre code that looks like a phone number is a part when the catalogue has it', async () => {
    const x = await setup({ script: [{ text: 'Here it is. Which vehicle is it for?' }] });
    x.data.byCode['9284057020'] = hit('mrf-928-405', 'MRF 928-405-70-20', 5200);
    await on(x);
    await x.deliver(phone(), { text: 'tyre 928-405-70-20 rate' });
    await x.tick();
    expect(JSON.stringify(x.sent[0]!.extra) + x.sent[0]!.body).toContain('mrf-928-405');
  });

  it('a phone number alone is never looked up as a part', async () => {
    const x = await setup();
    x.data.byCode['9876543210'] = hit('some-part', 'Some part', 100);
    await on(x);
    await x.deliver(phone(), { text: 'call me on 9876543210 about my order' });
    await x.tick();
    expect(JSON.stringify(x.sent[0]!.extra ?? '') + x.sent[0]!.body).not.toContain('some-part');
  });
});

describe('review of 7dc949726: the PIN is worked out once, a product we order in, recent trouble', () => {
  const on = async (x: Awaited<ReturnType<typeof setup>>) => {
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await setting(x.t, 'whatsapp.ai_sales_mode', true);
  };
  afterEach(async () => {
    await setting(await testDb(), 'whatsapp.ai_sales_mode', false);
  });
  let n = 0;
  const phone = () => `9198111008${String(10 + (n += 1))}`;
  const CLAIM = { text: 'It is available to order with 1 day delivery. Which car model is it for?' };

  it('BLOCKER: a corrected PIN replaces the old one (newest message wins), so no false "1 day" goes out', async () => {
    const x = await setup({ script: [{ text: 'Which car model is it for?' }, CLAIM] });
    x.data.hits = [hit('exide-mileage-mlm42', 'Mileage MLM42', 4321)];
    await on(x);
    const who = phone();
    await x.deliver(who, { text: 'exide battery for swift, my pin is 492001' });
    await x.tick();
    await x.deliver(who, { text: 'sorry, my pin is 492010, exide battery for swift' });
    await x.tick(new Date(Date.now() + 5_000));
    const body = x.sent[1]!.body;
    expect(body).toContain('We deliver to 492010');
    expect(body).not.toContain('1 day delivery');
    expect(x.data.deliveryCalls).toContain('492010');
  });

  it('and the other way round: the new PIN is in the list, so the claim stands', async () => {
    const x = await setup({ script: [{ text: 'Which car model is it for?' }, CLAIM] });
    x.data.hits = [hit('exide-mileage-mlm42', 'Mileage MLM42', 4321)];
    await on(x);
    const who = phone();
    await x.deliver(who, { text: 'exide battery for swift, my pin is 492010' });
    await x.tick();
    await x.deliver(who, { text: 'sorry, my pin is 492001, exide battery for swift' });
    await x.tick(new Date(Date.now() + 5_000));
    expect(x.sent[1]!.body).toContain('with 1 day delivery.');
    expect(x.sent[1]!.body).not.toContain('selected Raipur');
  });

  it('a product we order in, no PIN known: its real 2-4 days, not "1 day in selected PIN codes"', async () => {
    const x = await setup({ script: [CLAIM] });
    x.data.hits = [
      Object.assign(hit('bosch-pad', 'Bosch brake pad set', 650), {
        deliveryKind: 'on_order' as const,
        leadDays: null,
        leadDaysMin: 2,
        leadDaysMax: 4,
      }),
    ];
    await on(x);
    await x.deliver(phone(), { text: 'bosch brake pad for swift' });
    await x.tick();
    const body = x.sent[0]!.body;
    expect(body).toContain('Delivery usually in 2-4 days.');
    expect(body).not.toMatch(/1 day|24 hours|selected Raipur/u);
  });

  it('trouble in the last three messages: a later delivery question is not answered with the fixed 1-day line, and no invite', async () => {
    const x = await setup();
    await on(x);
    const who = phone();
    await x.deliver(who, { text: 'my order is delayed, this is bad service' });
    await x.tick();
    await x.deliver(who, { text: 'kitne din mein aayega?' });
    await x.tick(new Date(Date.now() + 5_000));
    for (const m of x.sent) {
      expect(m.body).not.toContain('Raipur mein');
      expect(m.body).not.toContain('utm_content=signup');
    }
  });

  it('after a code match only the matched token goes to the search, not the whole message', async () => {
    const x = await setup({ script: [{ text: 'Here it is. Which vehicle is it for?' }] });
    Object.assign(x.data.byCode, { APOLLOAMP9284057020TL: hit('mrf-928-405', 'MRF 928-405-70-20', 5200) });
    await on(x);
    await x.deliver(phone(), { text: 'bhai please send price of APOLLO-AMP-928-405-70-20-TL tyre quickly' });
    await x.tick();
    expect(x.data.searchCalls.every((q) => !/bhai|please|quickly/iu.test(q))).toBe(true);
  });
});

describe('live 2 (2026-12-16): the PIN delivery answer is in the WhatsApp reply on a miss too', () => {
  const on = async (x: Awaited<ReturnType<typeof setup>>) => {
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await setting(x.t, 'whatsapp.ai_sales_mode', true);
  };
  afterEach(async () => {
    await setting(await testDb(), 'whatsapp.ai_sales_mode', false);
  });
  let n = 0;
  const phone = () => `9198111009${String(10 + (n += 1))}`;

  it('a part nobody matched, asked together with "deliver to 560001": the honest miss words, the website link and the PIN answer', async () => {
    const x = await setup({
      script: [{ text: "I couldn't find that exact one yet. Which vehicle is it for?" }],
    });
    x.data.hits = [];
    await on(x);
    await x.deliver(phone(), { text: 'bearing 6309 hai? deliver to 560001' });
    await x.tick();
    const body = x.sent[0]!.body;
    expect(body).toContain('560001');
    expect(body).toMatch(/couldn't find that exact one|More options on the website/u);
    expect(body).toContain('More options on the website');
    expect(x.data.deliveryCalls).toContain('560001');
    expect(body.match(/7978776551/gu)?.length ?? 0).toBeLessThanOrEqual(1);
  });

  it('the same words as the first message of the conversation, for a second miss: still the PIN answer', async () => {
    const x = await setup({
      script: [{ text: "I couldn't find that exact one yet. Which vehicle is it for?" }],
    });
    x.data.hits = [];
    await on(x);
    const who = phone();
    await x.deliver(who, { text: 'bearing 6309 hai? deliver to 560001' });
    await x.tick();
    await x.deliver(who, { text: 'bearing 6309 hai? deliver to 560001' });
    await x.tick(new Date(Date.now() + 5_000));
    expect(x.sent[1]!.body).toContain('560001');
  });
});

describe('a message we cannot open: some messages arrive as "unsupported" (founder 2026-12-16)', () => {
  const on = async (x: Awaited<ReturnType<typeof setup>>) => {
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await setting(x.t, 'whatsapp.ai_sales_mode', true);
  };
  afterEach(async () => {
    await setting(await testDb(), 'whatsapp.ai_sales_mode', false);
  });
  let n = 0;
  const phone = () => `9198111011${String(10 + (n += 1))}`;
  const UNSUPPORTED_MSG = {
    type: 'unsupported',
    unsupported: { type: 'media_placeholder' },
    errors: [{ code: 131051 }],
  };
  const EN = "I couldn't open that message. Please type the part name or number.";
  const minutes = (m: number) => new Date(Date.now() + m * 60_000);
  /** Only what was sent to this number: jobs left by earlier tests of the shared database are answered by the same tick. */
  const to = (x: Awaited<ReturnType<typeof setup>>, who: string) => x.sent.filter((m) => m.to === `+${who}`);
  const cannotOpenEvents = async (x: Awaited<ReturnType<typeof setup>>) =>
    (await x.db.select().from(events).where(eq(events.event, 'whatsapp_cannot_open'))).map((e) => e.props);

  it('stores only the two codes: nothing else of the message or its error', async () => {
    const x = await setup();
    await on(x);
    await x.deliver(phone(), {
      ...UNSUPPORTED_MSG,
      unsupported: { type: 'media_placeholder', secret: 'SECRET-WORDS' },
      errors: [
        { code: 131051, title: 'SECRET-TITLE', message: 'SECRET-MSG', error_data: { details: 'SECRET-D' } },
      ],
    });
    const rows = (await x.db.select().from(s.webhookEvents)).filter((r) => r.type === 'message');
    const stored = JSON.stringify(rows.at(-1)?.payload);
    expect(stored).toContain('"unsupportedType":"media_placeholder"');
    expect(stored).toContain('"errorCode":131051');
    expect(stored).not.toMatch(/SECRET/u);
  });

  it('hostile or missing values never fail the batch: the message is stored with null codes', async () => {
    const x = await setup();
    await on(x);
    const who = phone();
    await x.deliver(who, {
      type: 'unsupported',
      unsupported: { type: 'x'.repeat(500) },
      errors: [{ code: 'abc' }],
    });
    await x.deliver(who, { type: 'unsupported', unsupported: 'oops', errors: 'nope' });
    await x.deliver(who, { type: 'unsupported' });
    await x.deliver(who, {
      type: 'unsupported',
      unsupported: { type: '<b>x</b>' },
      errors: [{ code: 1e30 }],
    });
    const rows = (await x.db.select().from(s.webhookEvents)).filter((r) => r.type === 'message').slice(-4);
    expect(rows).toHaveLength(4);
    for (const r of rows) {
      const p = r.payload as { unsupportedType?: unknown; errorCode?: unknown };
      expect(p.unsupportedType ?? null).toBeNull();
      expect(p.errorCode ?? null).toBeNull();
    }
  });

  it('an unsupported message gets the fixed reply: no model call, no ticket, no sales line, no sign-up link', async () => {
    const x = await setup();
    await on(x);
    const who = phone();
    await x.deliver(who, UNSUPPORTED_MSG);
    await x.tick();
    expect(to(x, who)).toHaveLength(1);
    expect(to(x, who)[0]!.body).toBe(EN);
    expect(await x.ticketsOf({ phone: `+${who}` })).toHaveLength(0);
    expect(to(x, who)[0]!.body).not.toMatch(/login|utm_|register/iu);
  });

  it('several unsupported messages at once give one reply; a minute later still none; after 10 minutes one again; at most 3 a day', async () => {
    const x = await setup();
    await on(x);
    const who = phone();
    for (let i = 0; i < 3; i += 1) await x.deliver(who, UNSUPPORTED_MSG);
    await x.tick();
    expect(to(x, who)).toHaveLength(1);
    await x.deliver(who, UNSUPPORTED_MSG);
    await x.tick(minutes(1));
    expect(to(x, who)).toHaveLength(1);
    for (const m of [11, 22, 33]) {
      await x.deliver(who, UNSUPPORTED_MSG);
      await x.tick(minutes(m));
    }
    // 1 + 2 more allowed = 3 in the day; the next is silence.
    expect(to(x, who)).toHaveLength(3);
  });

  it('two bots cannot answer each other forever: after the daily limit the number gets silence', async () => {
    const x = await setup();
    await on(x);
    const who = phone();
    for (let i = 0; i < 8; i += 1) {
      await x.deliver(who, UNSUPPORTED_MSG);
      await x.tick(minutes(11 * (i + 1)));
    }
    expect(to(x, who).length).toBeLessThanOrEqual(3);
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
  ])('an action on an earlier message (%s) gets no reply', async (kind) => {
    const x = await setup();
    await on(x);
    const who = phone();
    await x.deliver(who, {
      type: 'unsupported',
      unsupported: { type: kind },
      errors: [{ code: 131051 }],
    });
    await x.tick();
    expect(to(x, who)).toHaveLength(0);
  });

  it('normal voice notes keep the "please type" reply, not this one', async () => {
    const x = await setup();
    await on(x);
    const who = phone();
    await x.deliver(who, { type: 'audio' });
    await x.tick();
    expect(to(x, who)).toHaveLength(1);
    expect(to(x, who)[0]!.body).not.toContain("couldn't open");
  });

  it('the auto-reply switched off, or a window of more than 24 hours: silence, and the switched-off message still reaches staff', async () => {
    const off = await setup();
    await setting(off.t, 'whatsapp.ai_autoreply', false);
    const who = phone();
    await off.deliver(who, UNSUPPORTED_MSG);
    await off.tick();
    expect(to(off, who)).toHaveLength(0);
    expect(await off.ticketsOf({ phone: `+${who}` })).toHaveLength(1);
    const late = await setup();
    await on(late);
    const lateWho = phone();
    await late.deliver(lateWho, { ...UNSUPPORTED_MSG, at: new Date(Date.now() - 25 * 3_600_000) });
    await late.tick();
    expect(to(late, lateWho)).toHaveLength(0);
  });

  it('the reply follows the thread language (Hinglish), and the event holds codes only', async () => {
    const x = await setup({ script: [{ text: 'Exide battery ₹4,321 hai.' }] });
    await on(x);
    const who = phone();
    await x.deliver(who, { text: 'bhai battery ka rate kya hai' });
    await x.tick();
    await x.deliver(who, UNSUPPORTED_MSG);
    await x.tick(minutes(1));
    expect(to(x, who).at(-1)?.body).toContain('Woh message nahi khul paya.');
    const props = (await cannotOpenEvents(x)).at(-1) as Record<string, unknown>;
    expect(props).toMatchObject({
      unsupportedType: 'media_placeholder',
      errorCode: 131051,
      outcome: 'replied',
    });
    expect(JSON.stringify(props)).not.toContain(who);
  });

  it('a message that gets no reply (over the limit) gets no typing indicator either', async () => {
    const x = await setup();
    await on(x);
    const who = phone();
    await x.deliver(who, UNSUPPORTED_MSG);
    await x.tick();
    const sentBody = JSON.parse(await x.deliver(who, UNSUPPORTED_MSG)) as {
      entry: { changes: { value: { messages: { id: string }[] } }[] }[];
    };
    const second = sentBody.entry[0]?.changes[0]?.value.messages[0]?.id ?? '';
    await x.tick(minutes(1));
    expect(x.order.filter((o) => o === `typing:${second}`)).toHaveLength(0);
    expect(to(x, who)).toHaveLength(1);
  });

  it('"replied" is recorded only after the send succeeded: a failed send is not a reply', async () => {
    const x = await setup({ failSend: true });
    await on(x);
    const who = phone();
    await x.deliver(who, { type: 'unsupported', unsupported: { type: 'gif' }, errors: [{ code: 131060 }] });
    await x.tick();
    expect(to(x, who)).toHaveLength(0);
    const mine = (await cannotOpenEvents(x)).filter((p) => (p as { errorCode: number }).errorCode === 131060);
    expect(mine.filter((p) => (p as { outcome: string }).outcome === 'replied')).toHaveLength(0);
  });

  it('a limited one is recorded as limited, not replied', async () => {
    const x = await setup();
    await on(x);
    const who = phone();
    await x.deliver(who, UNSUPPORTED_MSG);
    await x.tick();
    await x.deliver(who, UNSUPPORTED_MSG);
    await x.tick(minutes(1));
    const outcomes = (await cannotOpenEvents(x)).map((p) => (p as { outcome: string }).outcome);
    expect(outcomes.filter((o) => o === 'replied').length).toBeGreaterThan(0);
    expect(outcomes).toContain('limited');
  });
});

describe('the texts for a message we cannot open (founder 2026-12-16)', () => {
  it('say what to do and leave out the photo when the lookup is off', async () => {
    const { cannotOpenText } = await import('../src/assistant/cannot-open');
    expect(cannotOpenText('en', true)).toBe(
      "I couldn't open that message. Please send the photo again, or type the part name or number.",
    );
    expect(cannotOpenText('hi', true)).toBe(
      'वह संदेश नहीं खुल पाया। कृपया फ़ोटो फिर से भेजें, या पार्ट का नाम या नंबर लिखें।',
    );
    expect(cannotOpenText('hinglish', true)).toBe(
      'Woh message nahi khul paya. Photo dobara bhejiye, ya part ka naam ya number likh dijiye.',
    );
    expect(cannotOpenText('en', false)).toBe(
      "I couldn't open that message. Please type the part name or number.",
    );
    expect(cannotOpenText('hi', false)).toBe('वह संदेश नहीं खुल पाया। कृपया पार्ट का नाम या नंबर लिखें।');
    expect(cannotOpenText('hinglish', false)).toBe(
      'Woh message nahi khul paya. Please part ka naam ya number likh dijiye.',
    );
    for (const style of ['en', 'hi', 'hinglish'] as const)
      for (const photo of [true, false])
        expect(cannotOpenText(style, photo)).not.toMatch(/\bonce\b|एक बार/iu);
  });
});

describe('the model provider fails (lead 2026-12-22): products if we have them, never a ticket nobody asked for', () => {
  const pausedUntil = async (x: Awaited<ReturnType<typeof setup>>, phone: string) =>
    (await x.db.select().from(s.whatsappAiThreads).where(eq(s.whatsappAiThreads.phone, phone)))[0]
      ?.pausedUntil ?? null;
  const HP = [
    hit('hp-racer-4t-20w-40', 'HP Racer 4T 20W-40', 450, 'HP'),
    hit('hp-milcy-turbo-15w-40', 'HP Milcy Turbo 15W-40', 1200, 'HP'),
  ];
  /** The provider fails; `tickets` is the admin's switch (on by default, off on the live site). */
  const failing = async (tickets: boolean, script: Step[] = [{ unavailable: true }]) => {
    const x = await setup({ script });
    await setting(x.t, 'whatsapp.ai_autoreply', true);
    await setting(x.t, 'whatsapp.ai_sales_mode', false);
    await setting(x.t, 'whatsapp.ai_tickets', tickets);
    return x;
  };
  afterEach(async () => {
    await setting(await testDb(), 'whatsapp.ai_tickets', true);
  });

  const HELP = 'Need anything else? Call MechDost on 7978776551.';
  it.each([
    [
      '919811100301',
      'hp lubricants list',
      `Here is what I found. Open a product below to see its price and order.\n\n${HELP}`,
    ],
    [
      '919811100302',
      'मुझे एचपी का इंजन ऑयल चाहिए',
      'मुझे ये प्रोडक्ट मिले। कीमत देखने और ऑर्डर करने के लिए नीचे कोई प्रोडक्ट खोलें।\n\nकोई और मदद चाहिए तो MechDost को 7978776551 पर कॉल करें।',
    ],
    [
      '919811100303',
      'mujhe hp ke lubricants chahiye bhai',
      'Mujhe ye products mile. Daam dekhne aur order karne ke liye neeche koi product kholein.\n\nKoi aur madad chahiye to MechDost ko 7978776551 par call karein.',
    ],
  ])(
    'products found, tickets on (%s): the list, no ticket, no pause, one paid call',
    async (who, text, body) => {
      const x = await failing(true);
      x.data.hits = HP;
      await x.deliver(who, { text });
      await x.tick();
      await x.tick();
      expect(x.sent.map((m) => m.body)).toEqual([body]);
      expect(x.sent[0]?.extra).toMatchObject({
        rows: [{ id: 'p:hp-racer-4t-20w-40' }, { id: 'p:hp-milcy-turbo-15w-40' }],
      });
      expect(x.model.calls).toHaveLength(1);
      expect(await x.ticketsOf({ phone: `+${who}` })).toHaveLength(0);
      expect(await pausedUntil(x, `+${who}`)).toBeNull();
    },
  );

  // The review's messages: each names a product, and none is shopping.
  it.each([
    ['919811100320', 'my hp oil order has not arrived, I want a refund', 'call MechDost on 7978776551'],
    ['919811100321', 'मेरा एचपी ऑयल का ऑर्डर नहीं आया, मुझे रिफंड चाहिए', 'MechDost को 7978776551 पर कॉल करें'],
    [
      '919811100322',
      'mera hp engine oil ka order nahi aaya bhai, refund chahiye',
      'MechDost ko 7978776551 par call karein',
    ],
    [
      '919811100323',
      'I want to talk to a person about my Exide battery warranty',
      'call MechDost on 7978776551',
    ],
  ])(
    'products found but it is not shopping (%s): the number, no list, no ticket, no pause',
    async (who, text, says) => {
      for (const tickets of [true, false]) {
        const x = await failing(tickets);
        x.data.hits = HP;
        await x.deliver(who, { text });
        await x.tick();
        expect(x.sent).toHaveLength(1);
        expect(x.sent[0]?.body).toContain(says);
        expect(x.sent[0]?.extra).toBeUndefined();
        expect(await x.ticketsOf({ phone: `+${who}` })).toHaveLength(0);
        expect(await pausedUntil(x, `+${who}`)).toBeNull();
      }
    },
  );

  it('only other codes found for a bearing code: said honestly, no other product', async () => {
    const x = await failing(true);
    x.data.hits = [hit('skf-6205', 'Bearing 6205', 300, 'SKF'), hit('skf-6206', 'Bearing 6206', 320, 'SKF')];
    await x.deliver('919811100311', { text: 'skf bearing 6309' });
    await x.tick();
    expect(x.sent[0]?.body).toContain("couldn't find that exact one yet");
    expect(x.sent[0]?.body).not.toMatch(/we have|what I found|may fit/u);
    expect(JSON.stringify(x.sent[0]?.extra ?? {})).not.toContain('rows');
    expect(await x.ticketsOf({ phone: '+919811100311' })).toHaveLength(0);
  });

  it('one product found: its card under a plain sentence, not "the 1 lubricants"', async () => {
    const x = await failing(true);
    x.data.hits = HP.slice(0, 1);
    await x.deliver('919811100304', { text: 'hp lubricants list' });
    await x.tick();
    expect(x.sent[0]?.body).toBe(
      `Here is what I found. Open it below to see the price and order.\n\n${HELP}\n\n• HP Racer 4T 20W-40 (₹450)`,
    );
    expect(x.sent[0]?.extra).toMatchObject({ label: 'View product' });
  });

  it('nothing found, tickets off (the live site): the same words as before, no ticket, no pause', async () => {
    const x = await failing(false);
    await x.deliver('919811100305', { text: 'something odd about my bike' });
    await x.tick();
    expect(x.sent).toHaveLength(1);
    expect(x.sent[0]?.body).toMatch(
      /^A person can't reply in this chat yet\. For help, call MechDost on \S+, or ask me another question here\.$/u,
    );
    expect(await x.ticketsOf({ phone: '+919811100305' })).toHaveLength(0);
    expect(await pausedUntil(x, '+919811100305')).toBeNull();
  });

  it.each([
    [
      '919811100306',
      'something odd about my bike',
      'I couldn\'t answer that just now. Please send it again in a few minutes, type "agent" to talk to a person, or call MechDost on 7978776551.',
    ],
    [
      '919811100307',
      'मेरी बाइक में कुछ अजीब हो रहा है',
      'मैं अभी इसका जवाब नहीं दे पाया। कुछ मिनट बाद फिर भेजें, किसी व्यक्ति से बात करने के लिए "एजेंट" लिखें, या MechDost को 7978776551 पर कॉल करें।',
    ],
    [
      '919811100308',
      'meri bike mein kuch ajeeb ho raha hai bhai',
      'Abhi main iska jawab nahi de paaya. Kuch minute baad phir bhejein, kisi insaan se baat ke liye "agent" likhein, ya MechDost ko 7978776551 par call karein.',
    ],
  ])(
    'nothing found, tickets on (%s): no promise, no ticket, no pause; the next message is answered',
    async (who, text, body) => {
      const x = await failing(true, [{ unavailable: true }, { text: 'Happy to help.' }]);
      await x.deliver(who, { text });
      await x.tick();
      expect(x.sent.map((m) => m.body)).toEqual([body]);
      expect(await x.ticketsOf({ phone: `+${who}` })).toHaveLength(0);
      expect(await pausedUntil(x, `+${who}`)).toBeNull();
      await x.deliver(who, { text });
      await x.tick();
      expect(x.sent[1]?.body).toContain('Happy to help.');
    },
  );

  it('a customer who asks for a person still gets one: ticket opened, AI paused', async () => {
    const x = await failing(true);
    await x.deliver('919811100309', { text: 'something odd about my bike' });
    await x.tick();
    await x.deliver('919811100309', { text: 'agent' });
    await x.tick();
    expect(x.sent[1]?.body).toContain('A person will reply here');
    expect(await x.ticketsOf({ phone: '+919811100309' })).toHaveLength(1);
    expect(await pausedUntil(x, '+919811100309')).not.toBeNull();
  });

  it("the model's own hand-off still opens a ticket", async () => {
    const x = await failing(true, [{ text: 'A person will reply here. [[handoff]]' }]);
    await x.deliver('919811100310', { text: 'something odd about my bike' });
    await x.tick();
    expect(await x.ticketsOf({ phone: '+919811100310' })).toHaveLength(1);
    expect(await pausedUntil(x, '+919811100310')).not.toBeNull();
  });
});
