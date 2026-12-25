/**
 * Admin → Analytics → WhatsApp (founder 2026-12-25): who got a message from us and who wrote to us. Every message counts once, on its
 * Indian day; what we never sent is not "sent"; our own team stands apart; a number is in full, with its name, for an owner only.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import {
  WhatsappPeopleDto,
  WhatsappReportDto,
  type WhatsappPeople,
} from '@mechdost/shared/admin-whatsapp-api';
import { resolveAnalyticsRange } from '@mechdost/shared/analytics-range';
import type { RoleKey } from '@mechdost/shared/rbac';
import type { WaPeopleFilter } from '@mechdost/shared/whatsapp-report';
import {
  bridgeInboundWhatsApp,
  finishWhatsAppAiReply,
  claimWhatsAppAiReply,
  grantRole,
  recordBareStopTurn,
  recordWebhookEvent,
  syncRbacCatalogue,
  whatsappPeople,
  whatsappReport,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, readableAnswer, type TestDb } from '../src/testing';

let db: TestDb;
const t = () => db as unknown as Tx;
let n = 0;
const next = () => (n += 1);

const NOW = new Date('2026-12-30T06:00:00Z');
const DAY = '2026-12-26';
/** An Indian clock time on the day under test. */
const ist = (time: string, day = DAY) => new Date(`${day}T${time}+05:30`);
const number = () => `+91981200${String(next()).padStart(4, '0')}`;

const rangeOf = (from: string, to: string) => {
  const range = resolveAnalyticsRange({ from, to }, NOW);
  if (!range.ok) throw new Error(range.code);
  return range;
};
/** Never an answer the screen would refuse. */
const report = async (from = DAY, to = from) =>
  WhatsappReportDto.parse(await whatsappReport(t(), { range: rangeOf(from, to), now: NOW }));
async function people(
  o: {
    filter?: WaPeopleFilter;
    full?: boolean;
    limit?: number;
    cursor?: string | null;
    viewer?: string;
  } = {},
  from = DAY,
  to = from,
): Promise<WhatsappPeople> {
  const page = await whatsappPeople(t(), {
    range: rangeOf(from, to),
    filter: o.filter ?? 'all',
    limit: o.limit ?? 50,
    cursor: o.cursor ?? null,
    viewerId: o.viewer ?? owner,
    full: o.full ?? true,
  });
  return WhatsappPeopleDto.parse(page);
}

/** An account; with a role it is staff, a shop owner … */
async function person(
  o: { phone?: string; name?: string; role?: RoleKey; verified?: boolean; deleted?: boolean } = {},
) {
  const uid = `wr-${String(next())}`;
  const phone = o.phone ?? number();
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: uid,
      phone,
      name: o.name ?? 'Kavita Rao',
      phoneVerifiedAt: o.verified === false ? null : NOW,
      deletedAt: o.deleted ? NOW : null,
    })
    .returning();
  if (o.role) await grantRole(t(), { userId: u!.id, role: o.role, cityId: null, grantedBy: null });
  return { id: u!.id, phone };
}

/** A row of the outbox as the dispatcher and Meta's receipts leave it. */
async function update(
  phone: string,
  o: Partial<{
    at: Date;
    template: string;
    state: 'sent' | 'delivered' | 'read' | 'failed_later' | 'refused' | 'pending' | 'held_back';
    error: string;
    billable: boolean;
    category: string;
    channel: string;
    userId: string;
  }> = {},
) {
  const at = o.at ?? ist('12:00:00');
  const state = o.state ?? 'delivered';
  const out = !['refused', 'pending', 'held_back'].includes(state);
  const failed = ['failed_later', 'refused', 'held_back'].includes(state);
  const [row] = await db
    .insert(s.notificationOutbox)
    .values({
      dedupeKey: `wr:${String(next())}`,
      channel: o.channel ?? 'whatsapp',
      recipient: phone,
      recipientUserId: o.userId ?? null,
      templateKey: o.template ?? 'order.confirmed',
      status: failed ? 'failed' : state === 'pending' ? 'pending' : 'sent',
      lastError: failed
        ? (o.error ?? (state === 'held_back' ? 'recipient_opted_out' : 'provider_131026'))
        : null,
      createdAt: at,
      sentAt: out ? at : null,
      deliveredAt: state === 'delivered' || state === 'read' ? at : null,
      readAt: state === 'read' ? at : null,
      billable: o.billable ?? null,
      pricingCategory: o.category ?? null,
    })
    .returning();
  return row!.id;
}

/** An incoming message as the reply job leaves it. */
async function wrote(
  phone: string,
  o: Partial<{
    at: Date;
    kind: string;
    outcome: string | null;
    status: string;
    userId: string;
    providerId: string | null;
    wamid: string;
  }> = {},
) {
  const at = o.at ?? ist('13:00:00');
  const [thread] = await db
    .insert(s.whatsappAiThreads)
    .values({ phone, lastInboundAt: at })
    .onConflictDoUpdate({ target: s.whatsappAiThreads.phone, set: { lastInboundAt: at } })
    .returning();
  const outcome = o.outcome === undefined ? 'answer' : o.outcome;
  const status = o.status ?? (outcome === null ? 'pending' : outcome === 'error' ? 'failed' : 'sent');
  const wamid = o.wamid ?? `wamid.wr${String(next())}`;
  await db.insert(s.whatsappAiReplies).values({
    eventId: `wa:${wamid}`,
    threadId: thread!.id,
    userId: o.userId ?? null,
    kind: o.kind ?? 'text',
    inboundAt: at,
    createdAt: at,
    question: 'brake pads for swift?',
    reply: status === 'sent' ? 'Yes, from 899 rupees.' : null,
    status,
    outcome,
    providerId:
      status === 'sent' ? (o.providerId === undefined ? `wamid.out${String(next())}` : o.providerId) : null,
  });
  return wamid;
}

/** The same message in a support request. */
async function ticket(phone: string, wamid: string, at = ist('13:00:01'), userId: string | null = null) {
  const [k] = await db
    .insert(s.supportTickets)
    .values({
      code: `REQ-RPR-2026-WR${String(next()).padStart(4, '0')}`,
      userId,
      guestPhone: userId ? null : phone,
      accessKeyHash: userId ? null : 'a'.repeat(64),
      kind: 'other',
      channel: 'whatsapp',
      slaAckDue: at,
      slaResolveDue: at,
    })
    .returning();
  await db.insert(s.ticketMessages).values({
    ticketId: k!.id,
    authorUserId: userId,
    authorRole: userId ? 'customer' : 'guest',
    body: 'I want to talk to a person',
    channel: 'whatsapp',
    externalId: wamid,
    createdAt: at,
  });
}

let owner: string;
let ownerPhone: string;
beforeAll(async () => {
  ({ db } = await createTestDb());
  await syncRbacCatalogue(t());
  ({ id: owner, phone: ownerPhone } = await person({ name: 'Malik Ji', role: 'super_admin' }));
}, 120_000);
afterEach(async () => {
  await db.execute(sql`delete from notification_outbox`);
  await db.execute(sql`delete from whatsapp_ai_threads`);
  await db.execute(sql`delete from support_tickets`);
  await db.execute(sql`delete from settings`);
});

describe('what we sent', () => {
  it('counts what left, what arrived, what was read and what failed, and the people behind it', async () => {
    const [a, b, c, d] = [number(), number(), number(), number()];
    await update(a, { state: 'read' });
    await update(a, { state: 'delivered', template: 'order.out_for_delivery' });
    await update(b, { state: 'sent' });
    await update(c, { state: 'failed_later' });
    await update(d, { state: 'refused' });
    const { sent } = await report();
    // c and d got nothing: they are no people we reached.
    expect(sent).toEqual({ messages: 5, people: 2, delivered: 2, read: 1, failed: 2 });
  });

  it('leaves out what waits, what was held back on purpose, and every other channel', async () => {
    const a = number();
    await update(a, { state: 'pending' });
    for (const error of [
      'recipient_opted_out',
      'welcome_not_allowed',
      'alert_out_of_date',
      'campaign_held',
      'template_over',
    ])
      await update(a, { state: 'held_back', error });
    await update(a, { channel: 'sms' });
    const r = await report();
    expect(r.sent).toEqual({ messages: 0, people: 0, delivered: 0, read: 0, failed: 0 });
    expect(r.types).toEqual([]);
    expect((await people()).items).toEqual([]);
  });

  it('one row per type with its people, what Meta bills and the category Meta gave', async () => {
    const [a, b] = [number(), number()];
    await update(a, { state: 'read', billable: true, category: 'utility' });
    await update(b, { billable: false, category: 'utility' });
    await update(a, { template: 'cart.reminder', state: 'refused' });
    expect((await report()).types).toEqual([
      {
        template: 'order.confirmed',
        staff: false,
        messages: 2,
        people: 2,
        delivered: 2,
        read: 1,
        failed: 0,
        billable: 1,
        categories: ['utility'],
      },
      {
        template: 'cart.reminder',
        staff: false,
        messages: 1,
        people: 0,
        delivered: 0,
        read: 0,
        failed: 1,
        billable: 0,
        categories: [],
      },
    ]);
  });
});

describe('our own team stands apart', () => {
  it('a staff account and a number that got a staff alert are in no other figure, whatever was sent', async () => {
    const [customer, alerted] = [number(), number()];
    await update(ownerPhone, { template: 'staff.application_new' });
    // His own order: still a message to our team.
    await update(ownerPhone, { template: 'order.confirmed', state: 'read' });
    await update(alerted, { template: 'staff.order_to_route' });
    await update(customer);
    await wrote(ownerPhone);
    await wrote(customer);
    const r = await report();
    expect(r.sent).toMatchObject({ messages: 1, people: 1 });
    expect(r.received).toMatchObject({ messages: 1, people: 1 });
    expect(r.staff).toEqual({ messages: 3, people: 2, delivered: 3, read: 1, failed: 0, received: 1 });
    expect(r.types.map((x) => [x.template, x.staff, x.messages])).toEqual([
      ['order.confirmed', false, 1],
      ['order.confirmed', true, 1],
      ['staff.application_new', true, 1],
      ['staff.order_to_route', true, 1],
    ]);
    expect(r.days).toEqual([{ day: DAY, sent: 1, received: 1 }]);
    const staff = (await people()).items.filter((p) => p.staff).map((p) => p.phone);
    expect(staff.sort()).toEqual([ownerPhone, alerted].sort());
  });

  it('two forms of one message (with and without its picture) are one type, as in the notification settings', async () => {
    await update(ownerPhone, { template: 'staff.ustaad_held_post' });
    await update(ownerPhone, { template: 'staff.ustaad_held_post_photo' });
    const { types } = await report();
    expect(types.map((x) => [x.template, x.messages, x.people])).toEqual([['staff.ustaad_held_post', 2, 1]]);
  });

  it('a mechanic of the network is a partner, not our team', async () => {
    const mechanic = await person({ role: 'mechanic' });
    await update(mechanic.phone, { template: 'ustaad.verified' });
    expect(await report()).toMatchObject({ sent: { messages: 1, people: 1 }, staff: { messages: 0 } });
  });
});

describe('what people wrote', () => {
  it('messages, people, and which of them have an account', async () => {
    const known = await person();
    const unproven = await person({ verified: false });
    const gone = await person({ deleted: true });
    const nobody = number();
    for (const phone of [known.phone, known.phone, unproven.phone, gone.phone, nobody]) await wrote(phone);
    await wrote(nobody, { outcome: 'error' });
    expect((await report()).received).toEqual({
      messages: 6,
      people: 4,
      withAccount: 1,
      withoutAccount: 3,
      answered: 5,
    });
  });

  it('a message that stands in the assistant’s list and in a support request counts once', async () => {
    const a = number();
    await ticket(a, await wrote(a, { outcome: 'handoff_ack', kind: 'handoff_ack' }));
    await ticket(a, await wrote(a, { outcome: 'error' }));
    // Went straight to support: the assistant never saw it.
    await ticket(a, 'wamid.only-support');
    const r = await report();
    expect(r.received).toMatchObject({ messages: 3, people: 1, answered: 1 });
    expect(r.results).toEqual([
      { result: 'person', messages: 2 },
      { result: 'failed', messages: 1 },
    ]);
    expect((await people()).items[0]).toMatchObject({ received: 3, answered: 1 });
  });

  it('a message handed over after midnight stays on the day it was written, in both days’ reports', async () => {
    const a = number();
    const wamid = await wrote(a, { at: ist('23:59:50'), outcome: 'error' });
    await ticket(a, wamid, ist('00:00:10', '2026-12-27'));
    expect((await report()).received.messages).toBe(1);
    expect((await report('2026-12-27')).received.messages).toBe(0);
    expect((await report(DAY, '2026-12-27')).received.messages).toBe(1);
    expect((await people({}, '2026-12-27')).items).toEqual([]);
  });

  it('what became of them adds up to the messages received', async () => {
    const a = number();
    for (const outcome of [
      'answer',
      'answer',
      'faq',
      'media_prompt',
      'photo_not_part',
      'handoff',
      'rate_limited',
    ])
      await wrote(a, { outcome, status: outcome === 'rate_limited' ? 'skipped' : 'sent' });
    await wrote(a, { outcome: 'send_failed', status: 'failed' });
    await wrote(a, { outcome: null });
    const r = await report();
    expect(r.results).toEqual([
      { result: 'answered', messages: 2 },
      { result: 'photo', messages: 2 },
      { result: 'faq', messages: 1 },
      { result: 'person', messages: 1 },
      { result: 'failed', messages: 1 },
      { result: 'none', messages: 1 },
      { result: 'waiting', messages: 1 },
    ]);
    expect(r.results.reduce((sum, x) => sum + x.messages, 0)).toBe(r.received.messages);
  });

  it('through the real webhook, bridge and opt-out code: "agent" is one message to a person, STOP is no answer', async () => {
    await db.insert(s.settings).values([
      { key: 'whatsapp.ai_autoreply', value: true },
      { key: 'whatsapp.ai_tickets', value: true },
    ]);
    const [a, b] = [number(), number()];
    const at = String(Math.floor(Date.now() / 1000));
    await recordWebhookEvent(t(), {
      id: 'wa:wamid.agent',
      provider: 'whatsapp',
      type: 'message',
      status: 'received',
      payload: { from: a.slice(1), type: 'text', timestamp: at, text: 'agent' },
    });
    await bridgeInboundWhatsApp(t(), { cityCode: 'RPR', autoReply: true });
    const job = await claimWhatsAppAiReply(t(), new Date());
    await finishWhatsAppAiReply(t(), {
      id: job!.id,
      status: 'sent',
      outcome: 'handoff_ack',
      reply: 'A person will reply here.',
      providerId: 'wamid.ack',
      release: false,
      now: new Date(),
    });
    await recordWebhookEvent(t(), {
      id: 'wa:wamid.stop',
      provider: 'whatsapp',
      type: 'optout',
      payload: { type: 'text', kind: 'stop_notifications', timestamp: at },
    });
    await recordBareStopTurn(t(), {
      phone: b,
      eventId: 'wa:wamid.stop',
      text: 'STOP NOTIFICATIONS',
      reply: 'Updates are off.',
      providerId: 'wamid.stopped',
      style: 'en',
      inboundAt: new Date(),
    });
    const now = new Date();
    const range = resolveAnalyticsRange({ from: null, to: null }, now);
    if (!range.ok) throw new Error(range.code);
    const r = await whatsappReport(t(), { range, now });
    expect(r.received).toMatchObject({ messages: 2, people: 2, answered: 2 });
    expect(r.results).toEqual([
      { result: 'person', messages: 1 },
      { result: 'updates', messages: 1 },
    ]);
  });

  it('says from which day incoming messages are still kept, only when the range is older', async () => {
    expect((await report()).receivedSince).toBeNull();
    // 90 days before 30 December, 11:30 IST: the rest of 1 October is gone, 2 October is the first whole day.
    expect((await report('2026-10-01', DAY)).receivedSince).toBe('2026-10-02');
    expect((await report('2026-10-02', DAY)).receivedSince).toBeNull();
    await db.insert(s.settings).values({ key: 'assistant.log_retention_days', value: 30 });
    expect((await report('2026-11-01', DAY)).receivedSince).toBe('2026-12-01');
  });
});

describe('Indian days', () => {
  it('00:00 to 23:59:59 IST, every day of the range in order, empty ones too', async () => {
    const a = number();
    await update(a, { at: ist('00:00:00') });
    await update(a, { at: ist('23:59:59') });
    await wrote(a, { at: ist('00:00:00', '2026-12-28') });
    await update(a, { at: ist('23:59:59', '2026-12-25') });
    await update(a, { at: ist('00:00:00', '2026-12-29'), state: 'refused' });
    const r = await report(DAY, '2026-12-28');
    expect(r.days).toEqual([
      { day: '2026-12-26', sent: 2, received: 0 },
      { day: '2026-12-27', sent: 0, received: 0 },
      { day: '2026-12-28', sent: 0, received: 1 },
    ]);
    expect(r.sent.messages).toBe(2);
    expect((await report('2026-12-29')).sent).toMatchObject({ messages: 1, failed: 1, people: 0 });
  });
});

describe('the people', () => {
  it('one row per number: both directions, first and last time, the last message, the name of its account', async () => {
    const asha = await person({ name: 'Asha Verma' });
    const writer = number();
    await update(asha.phone, { at: ist('09:00:00'), template: 'account.welcome', userId: asha.id });
    await wrote(asha.phone, { at: ist('10:00:00'), kind: 'photo', outcome: 'photo_exact' });
    await update(asha.phone, { at: ist('11:00:00'), template: 'order.confirmed' });
    await wrote(writer, { at: ist('10:30:00'), kind: 'media', outcome: 'media_prompt' });
    const page = await people();
    expect(page.access).toBe('full');
    expect(page.items.map(({ id: _id, ...row }) => row)).toEqual([
      {
        phone: asha.phone,
        name: 'Asha Verma',
        account: true,
        staff: false,
        sent: 2,
        failed: 0,
        received: 1,
        answered: 1,
        firstAt: ist('09:00:00').toISOString(),
        lastAt: ist('11:00:00').toISOString(),
        last: { by: 'us', template: 'order.confirmed' },
      },
      {
        phone: writer,
        name: null,
        account: false,
        staff: false,
        sent: 0,
        failed: 0,
        received: 1,
        answered: 1,
        firstAt: ist('10:30:00').toISOString(),
        lastAt: ist('10:30:00').toISOString(),
        last: { by: 'them', kind: 'media' },
      },
    ]);
  });

  it('a message to somebody else’s number never shows the name of the account it was about', async () => {
    const buyer = await person({ name: 'Asha Verma' });
    const neighbour = number();
    await update(neighbour, { userId: buyer.id });
    expect((await people()).items[0]).toMatchObject({ phone: neighbour, name: null, account: false });
  });

  it('filters: we sent, they wrote, both', async () => {
    const [sentOnly, wroteOnly, both] = [number(), number(), number()];
    await update(sentOnly);
    await wrote(wroteOnly);
    await update(both);
    await wrote(both);
    const phones = async (filter: WaPeopleFilter) =>
      (await people({ filter })).items.map((p) => p.phone).sort();
    expect(await phones('all')).toEqual([sentOnly, wroteOnly, both].sort());
    expect(await phones('sent')).toEqual([sentOnly, both].sort());
    expect(await phones('received')).toEqual([wroteOnly, both].sort());
    expect(await phones('both')).toEqual([both]);
  });

  it('a message that failed is not one we sent somebody: counted apart, and "we sent" lists exactly the people reached', async () => {
    const [arrived, partly, never, neverButWrote] = [number(), number(), number(), number()];
    await update(arrived, { state: 'read' });
    await update(partly, { state: 'sent' });
    await update(partly, { state: 'refused', at: ist('12:30:00') });
    await update(partly, { state: 'failed_later', at: ist('12:40:00') });
    await update(never, { state: 'refused' });
    await update(neverButWrote, { state: 'failed_later' });
    await wrote(neverButWrote);
    const rows = async (filter: WaPeopleFilter) =>
      Object.fromEntries((await people({ filter })).items.map((p) => [p.phone, [p.sent, p.failed]]));
    expect(await rows('all')).toEqual({
      [arrived]: [1, 0],
      [partly]: [1, 2],
      [never]: [0, 1],
      [neverButWrote]: [0, 1],
    });
    const reached = await rows('sent');
    expect(Object.keys(reached).sort()).toEqual([arrived, partly].sort());
    expect((await report()).sent.people).toBe(Object.keys(reached).length);
    // Somebody no message ever reached stands under "everyone", and under "they wrote" if they did.
    expect(Object.keys(await rows('received'))).toEqual([neverButWrote]);
    expect(await rows('both')).toEqual({});
  });

  it('pages of two through seven people, five of them at the very same moment: everybody once', async () => {
    const all = Array.from({ length: 7 }, number);
    for (const [i, phone] of all.entries())
      await (i % 2 ? wrote : update)(phone, { at: i < 5 ? ist('12:00:00') : ist(`1${String(i)}:00:00`) });
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 4; i += 1) {
      const page = await people({ limit: 2, cursor });
      expect(page.items).toHaveLength(i < 3 ? 2 : 1);
      seen.push(...page.items.map((p) => p.phone));
      cursor = page.nextCursor;
      // The way to the next page is readable by whoever holds it: no number in it.
      expect(readableAnswer({ nextCursor: cursor }).long).toEqual([]);
    }
    expect(cursor).toBeNull();
    expect(new Set(seen).size).toBe(7);
    expect(seen.slice(0, 2)).toEqual([all[6], all[5]]);
    // Somebody of the first page writes while the second is asked for: they move to the top and do not come again below.
    const one = await people({ limit: 2 });
    await wrote(one.items[1]!.phone, { at: ist('22:00:00') });
    const two = await people({ limit: 2, cursor: one.nextCursor });
    expect(two.items.map((p) => p.phone)).toEqual(seen.slice(2, 4));
    await expect(people({ cursor: 'nonsense' })).rejects.toMatchObject({ code: 'INVALID_CURSOR' });
  });
});

describe('every part adds up to its total', () => {
  it('types, days, results and the people say the same as the figures, with every kind of message in the range', async () => {
    const [a, b, c] = [number(), number(), number()];
    for (const [i, state] of (
      ['sent', 'delivered', 'read', 'failed_later', 'refused', 'held_back', 'pending'] as const
    ).entries())
      await update(i % 2 ? a : b, {
        state,
        at: ist('12:00:00', `2026-12-2${String(6 + (i % 3))}`),
        template: i % 3 ? 'order.confirmed' : 'cart.reminder',
      });
    await update(ownerPhone, { template: 'staff.application_new' });
    await wrote(ownerPhone);
    for (const [i, outcome] of ['answer', 'faq', 'handoff', 'media_throttled', null].entries())
      await wrote(i % 2 ? a : c, { outcome, at: ist('13:00:00', `2026-12-2${String(6 + (i % 3))}`) });
    await ticket(b, 'wamid.adds-up', ist('14:00:00', '2026-12-28'));
    const r = await report(DAY, '2026-12-28');
    const sum = <T>(rows: readonly T[], of: (row: T) => number) => rows.reduce((n0, row) => n0 + of(row), 0);
    const ours = r.types.filter((x) => x.staff);
    const theirs = r.types.filter((x) => !x.staff);
    for (const key of ['messages', 'delivered', 'read', 'failed'] as const) {
      expect(
        sum(theirs, (x) => x[key]),
        key,
      ).toBe(r.sent[key]);
      expect(
        sum(ours, (x) => x[key]),
        key,
      ).toBe(r.staff[key]);
    }
    expect(r.sent.messages).toBe(5);
    expect(r.received.messages).toBe(6);
    expect(sum(r.days, (d) => d.sent)).toBe(r.sent.messages);
    expect(sum(r.days, (d) => d.received)).toBe(r.received.messages);
    expect(sum(r.results, (x) => x.messages)).toBe(r.received.messages);
    const { items } = await people({}, DAY, '2026-12-28');
    const others = items.filter((p) => !p.staff);
    expect(sum(others, (p) => p.sent + p.failed)).toBe(r.sent.messages);
    expect(sum(others, (p) => p.failed)).toBe(r.sent.failed);
    expect(others.filter((p) => p.sent > 0)).toHaveLength(r.sent.people);
    expect(sum(others, (p) => p.received)).toBe(r.received.messages);
    expect(sum(others, (p) => p.answered)).toBe(r.received.answered);
    expect(others.filter((p) => p.received > 0)).toHaveLength(r.received.people);
  });
});

describe('who sees which number', () => {
  const audits = async () =>
    (
      await db.execute(
        sql`select actor_user_id, entity, after from audit_log where action = 'whatsapp.numbers_viewed' order by id`,
      )
    ).rows;

  it('an owner reads numbers and names, and that is written down without any of them', async () => {
    const asha = await person({ name: 'Asha Verma' });
    await update(asha.phone);
    const before = (await audits()).length;
    await people({ full: true });
    const log = (await audits()).slice(before);
    expect(log).toEqual([
      {
        actor_user_id: owner,
        entity: 'whatsapp',
        after: { filter: 'all', from: DAY, to: DAY, count: 1 },
      },
    ]);
    // Nobody shown, nothing to write down.
    await people({ full: true }, '2026-12-27');
    expect(await audits()).toHaveLength(before + 1);
  });

  it('anybody else gets the last four digits and no name, and nothing in the answer says more', async () => {
    const asha = await person({ name: 'Asha Verma' });
    const support = await person({ name: 'Ravi', role: 'support_agent' });
    await update(asha.phone, { userId: asha.id });
    await wrote(asha.phone, { wamid: 'wamid.HBgMOTE5ODEyMDA=' });
    await update(support.phone);
    const before = (await audits()).length;
    const page = await people({ full: false, viewer: support.id });
    expect(page.access).toBe('masked');
    expect(page.items.map((p) => [p.phone, p.name])).toEqual([
      [`••••••${asha.phone.slice(-4)}`, null],
      [`••••••${support.phone.slice(-4)}`, null],
    ]);
    const { text, long } = readableAnswer(page);
    expect(long).toEqual([]);
    for (const secret of ['Asha', 'Ravi', 'wamid']) expect(text).not.toContain(secret);
    expect(await audits()).toHaveLength(before);
  });

  it('the counts hold no number, no name and no message text', async () => {
    const asha = await person({ name: 'Asha Verma' });
    await update(asha.phone);
    await wrote(asha.phone);
    const { text, long } = readableAnswer(await report());
    expect(long).toEqual([]);
    for (const secret of ['Asha', 'brake pads', '899 rupees']) expect(text).not.toContain(secret);
    expect(JSON.stringify(await people())).not.toMatch(/brake pads|899 rupees/);
  });

  it('switched off in the settings: nobody gets the list, also no owner; the counts stay', async () => {
    await update(number());
    await db.insert(s.settings).values({ key: 'whatsapp.people_list', value: false });
    const before = (await audits()).length;
    expect(await people({ full: true })).toEqual({ access: 'off', items: [], nextCursor: null });
    expect(await audits()).toHaveLength(before);
    expect((await report()).sent.messages).toBe(1);
  });
});
