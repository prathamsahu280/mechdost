/**
 * A location sent in the WhatsApp chat (founder 2026-12-25; spec 18), through the real signed webhook. A fake Graph API
 * (`fetch`) catches the one answer; nothing reaches Meta. Whose workshop it may touch is proved in the repository tests
 * (`packages/db/test/workshop-listing.test.ts`); here: the message as Meta sends it, redelivery, the answers, and that such a
 * message never reaches the support bridge or the assistant.
 */
import { createHmac } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, sql, TEST_KEYRING } from '@mechdost/db/testing';
import {
  bridgeInboundWhatsApp,
  configureNumberIndex,
  ensureUser,
  grantRole,
  listWorkshopChanges,
  marketingOptedOut,
  syncRbacCatalogue,
  type Tx,
} from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { setLogSink } from '../src/logger';
import { placeReplyText, WA_PLACE_RATE } from '../src/notify/wa-place';
import { buildApp } from './helpers';

const SECRET = 'app-secret-0123456789abcdef';
const WA_ENV = {
  WHATSAPP_ENABLED: 'on',
  WHATSAPP_PHONE_NUMBER_ID: '123456789012345',
  WHATSAPP_ACCESS_TOKEN: 'EAAG-test-token-123456',
  WHATSAPP_APP_SECRET: SECRET,
  WHATSAPP_VERIFY_TOKEN: 'verify-token-0123456789',
};
const PLACE = { latitude: 21.2335, longitude: 81.6612 };
const PORTAL = 'https://mechdost.com/partner/workshop?listing=finish';

let ctx: Awaited<ReturnType<typeof buildApp>>;
const t = () => ctx.db as unknown as Tx;
const answers: { to: string; body: string }[] = [];
const logged: string[] = [];
let n = 0;

const message = (
  from: string,
  over: Record<string, unknown> = {},
  id = `wamid.PLACE${String((n += 1))}`,
) => ({
  id,
  from: from.slice(1),
  timestamp: String(Math.floor(Date.now() / 1000)),
  type: 'location',
  // As Meta sends it: the name, the address and the link are more than we keep.
  location: { ...PLACE, name: 'Raju Garage', address: 'Pachpedi Naka, Raipur', url: 'https://example.com' },
  ...over,
});
async function deliver(messages: unknown[], secret = SECRET) {
  const body = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: { messages } }] }],
  });
  return ctx.app.request('/webhooks/whatsapp', {
    method: 'POST',
    body,
    headers: {
      'content-type': 'application/json',
      'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`,
    },
  });
}
const changes = () => listWorkshopChanges(t(), { all: true });

/** An owner with one workshop as an approval without a place leaves it. */
async function owner(language: 'en' | 'hi' = 'en') {
  n += 1;
  const phone = `+9197100${String(n).padStart(5, '0')}`;
  const user = await ensureUser(ctx.db, {
    firebaseUid: `place-${String(n)}`,
    phone,
    email: `place-${String(n)}@example.com`,
    emailVerified: true,
  });
  await ctx.db.update(s.users).set({ language }).where(eq(s.users.id, user.id));
  const [pin] = await ctx.db.select().from(s.pincodes).where(eq(s.pincodes.pincode, '492001'));
  const [w] = await ctx.db
    .insert(s.workshops)
    .values({
      cityId: pin!.cityId!,
      slug: `place-${String(n)}`,
      name: 'Sahu Auto Works',
      addressLine: 'PIN 492001',
      area: 'Raipur',
      pincode: '492001',
      location: { lat: 21.2514, lng: 81.6296 },
      vehicleTypes: ['2W'],
      hours: { open: '09:00', close: '19:00', days: [1, 2, 3, 4, 5, 6] },
    })
    .returning();
  await grantRole(ctx.db, { userId: user.id, role: 'workshop_owner', workshopId: w!.id, grantedBy: null });
  return { phone, workshopId: w!.id, userId: user.id };
}

beforeAll(async () => {
  ctx = await buildApp({ env: WA_ENV });
  await syncRbacCatalogue(ctx.db);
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
    centroid: { lng: 81.6296, lat: 21.2514 },
  });
});
beforeEach(() => {
  answers.length = 0;
  logged.length = 0;
  vi.stubGlobal('fetch', (_url: string, init: { body: string }) => {
    const b = JSON.parse(init.body) as { to: string; text?: { body: string } };
    answers.push({ to: b.to, body: b.text?.body ?? '' });
    return Promise.resolve(
      new Response(JSON.stringify({ messages: [{ id: `out-${String(answers.length)}` }] })),
    );
  });
  // Our own lines do not go through the console (they went unseen here before).
  setLogSink((line) => logged.push(line));
  for (const m of ['log', 'info', 'warn', 'error'] as const)
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logged.push(a.join(' ')));
});
afterEach(() => {
  setLogSink(() => undefined);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a location in the chat', () => {
  it('of an owner becomes one change request and one answer; Meta delivering it again changes nothing', async () => {
    const o = await owner('hi');
    const m = message(o.phone);
    for (let i = 0; i < 3; i += 1) expect((await deliver([m])).status).toBe(200);
    const mine = (await changes()).filter((c) => c.workshopId === o.workshopId);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.payload).toMatchObject({ lat: 21.2335, lng: 81.6612, source: 'whatsapp' });
    expect(answers).toHaveLength(1);
    expect(answers[0]!.body).toBe(
      `${hi.waNotices.place_saved}\n\n${hi.waNotices.place_address.replace('{link}', 'https://mechdost.com/hi/partner/workshop?listing=finish')}`,
    );
  });

  it('never reaches the support bridge or the assistant, and keeps no place, name or number', async () => {
    const o = await owner();
    const m = message(o.phone);
    await deliver([m, message('+919700000001')]);
    const [event] = await ctx.db
      .select()
      .from(s.webhookEvents)
      .where(eq(s.webhookEvents.id, `wa:${m.id}`));
    expect(event).toMatchObject({ type: 'place' });
    expect(Object.keys(event!.payload as object).sort()).toEqual(['timestamp', 'type']);
    const waiting = await ctx.db
      .select()
      .from(s.webhookEvents)
      .where(sql`type = 'message' and payload->>'type' = 'location'`);
    expect(waiting).toEqual([]);
    expect(JSON.stringify((await changes()).map((c) => c.payload))).not.toMatch(/Raju|Pachpedi|example/);
    expect(logged.join('\n')).not.toMatch(/21\.23|81\.66|97100|Raju/);
  });

  it('from a number we do not know: a plain answer in both languages, and nothing is written', async () => {
    const before = (await changes()).length;
    await deliver([message('+919700000002')]);
    expect(answers.map((x) => x.body)).toEqual([placeReplyText({ kind: 'unknown' }, null)]);
    expect(answers[0]!.to).toContain('919700000002');
    expect(answers[0]!.body).toContain('https://mechdost.com/roadside');
    expect(answers[0]!.body).toMatch(/[\u0900-\u097F]/);
    expect((await changes()).length).toBe(before);
  });

  it('a broken or impossible place is answered, the rest of the batch still works', async () => {
    const [a, b] = [await owner(), await owner()];
    const before = (await changes()).length;
    await deliver([
      message(a.phone, { location: { latitude: 'north', longitude: null } }),
      message(b.phone),
      message(a.phone, { location: { latitude: 28.61, longitude: 77.2 } }),
      message(a.phone, { location: undefined }),
    ]);
    expect((await changes()).length).toBe(before + 1);
    expect(answers.map((x) => x.body)).toEqual([
      en.waNotices.place_unreadable.replace('{link}', PORTAL),
      expect.stringContaining(en.waNotices.place_saved),
      en.waNotices.place_outside.replace('{link}', PORTAL),
      en.waNotices.place_unreadable.replace('{link}', PORTAL),
    ]);
    // It was read as a location without a place, not dropped as a message that nobody can read.
    expect(logged.join('\n')).not.toContain('whatsapp_webhook_unread');
  });

  it('beside a message nobody can read, a location of any shape is still answered', async () => {
    const o = await owner();
    await deliver([{ id: 7 }, message(o.phone, { location: 'here' }), message(o.phone)]);
    expect(answers.map((x) => x.body)).toEqual([
      en.waNotices.place_unreadable.replace('{link}', PORTAL),
      expect.stringContaining(en.waNotices.place_saved),
    ]);
    expect(logged.filter((l) => l.includes('whatsapp_webhook_unread'))).toEqual([
      expect.stringContaining('"count":1'),
    ]);
  });

  it('is never a STOP, whatever words come with it', async () => {
    const o = await owner();
    configureNumberIndex(TEST_KEYRING);
    for (const words of [{ text: { body: 'STOP' } }, { image: { id: 'm1', caption: 'STOP' } }])
      await deliver([message(o.phone, words)]);
    expect(await marketingOptedOut(t(), o.phone)).toBe(false);
    expect(answers.map((x) => x.body).join('\n')).not.toContain(en.waNotices.bare);
  });

  it('that could not be stored is asked for again, like a stop: Meta gets a 500 and the redelivery files it once', async () => {
    const o = await owner();
    const m = message(o.phone);
    await ctx.db.execute(sql`
      create or replace function test_refuse_place() returns trigger language plpgsql as
      $$ begin if new.type = 'place' then raise exception 'not now'; end if; return new; end $$`);
    await ctx.db.execute(sql`
      create trigger test_refuse_place before insert on webhook_events for each row execute function test_refuse_place()`);
    try {
      expect((await deliver([m])).status).toBe(500);
    } finally {
      await ctx.db.execute(sql`drop trigger test_refuse_place on webhook_events`);
    }
    expect((await changes()).filter((c) => c.workshopId === o.workshopId)).toEqual([]);
    expect((await deliver([m])).status).toBe(200);
    expect((await changes()).filter((c) => c.workshopId === o.workshopId)).toHaveLength(1);
  });

  it('while staff answer the sender, their location goes to the ticket like every message, without its coordinates', async () => {
    const phone = '+919700000021';
    const m = message(phone);
    await ctx.db.insert(s.supportTickets).values({
      code: 'REQ-RPR-2026-PLACE2',
      guestPhone: phone,
      kind: 'other',
      status: 'awaiting_customer',
      channel: 'whatsapp',
      accessKeyHash: 'a'.repeat(64),
      slaAckDue: new Date(),
      slaResolveDue: new Date(),
    });
    await deliver([m]);
    expect(answers).toEqual([]);
    const [event] = await ctx.db
      .select()
      .from(s.webhookEvents)
      .where(eq(s.webhookEvents.id, `wa:${m.id}`));
    expect(event).toMatchObject({ type: 'message', status: 'received', payload: { type: 'location' } });
    expect(JSON.stringify(event!.payload)).not.toMatch(/21\.23|81\.66|Raju|Pachpedi/);
    await bridgeInboundWhatsApp(t(), { cityCode: 'RPR' });
    const [ticket] = await ctx.db
      .select()
      .from(s.supportTickets)
      .where(eq(s.supportTickets.code, 'REQ-RPR-2026-PLACE2'));
    expect(ticket!.status).toBe('in_review');
    const said = await ctx.db
      .select({ body: s.ticketMessages.body })
      .from(s.ticketMessages)
      .where(eq(s.ticketMessages.ticketId, ticket!.id));
    expect(said).toEqual([{ body: '[location]' }]);
  });

  it('the owner of a workshop without a place is heard here, although a ticket of theirs is open', async () => {
    const o = await owner();
    await ctx.db.insert(s.supportTickets).values({
      code: 'REQ-RPR-2026-PLACE3',
      userId: o.userId,
      kind: 'other',
      slaAckDue: new Date(),
      slaResolveDue: new Date(),
    });
    await deliver([message(o.phone)]);
    expect((await changes()).filter((c) => c.workshopId === o.workshopId)).toHaveLength(1);
    expect(answers).toHaveLength(1);
  });

  it('an old message that Meta delivers after a newer one changes nothing and is not answered', async () => {
    const o = await owner();
    const now = Math.floor(Date.now() / 1000);
    await deliver([message(o.phone, { timestamp: String(now) })]);
    await deliver([
      message(o.phone, { timestamp: String(now - 60), location: { latitude: 21.3, longitude: 81.7 } }),
    ]);
    const mine = (await changes()).filter((c) => c.workshopId === o.workshopId);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.payload).toMatchObject({ lat: 21.2335 });
    expect(answers).toHaveLength(1);
  });

  it('a wrong signature writes nothing', async () => {
    const o = await owner();
    expect((await deliver([message(o.phone)], 'another-secret-0123456789')).status).toBe(401);
    expect((await changes()).filter((c) => c.workshopId === o.workshopId)).toEqual([]);
    expect(answers).toEqual([]);
  });

  it('a flood from one number is answered ten times an hour at most', async () => {
    const from = '+919700000003';
    await deliver(Array.from({ length: WA_PLACE_RATE.limit + 5 }, () => message(from)));
    expect(answers).toHaveLength(WA_PLACE_RATE.limit);
  });
});

it('every answer exists in both languages and ends where the owner can go on', () => {
  // A paused workshop has nothing to do there: its owner writes to us.
  expect(placeReplyText({ kind: 'stopped' }, 'en')).not.toContain('http');
  expect(placeReplyText({ kind: 'stopped' }, 'hi')).toMatch(/[\u0900-\u097F]/);
  for (const kind of ['several', 'live', 'checked', 'outside', 'unreadable'] as const) {
    expect(placeReplyText({ kind }, 'en')).toContain(PORTAL);
    expect(placeReplyText({ kind }, 'hi')).toContain('https://mechdost.com/hi/partner/workshop');
    expect(placeReplyText({ kind }, 'hi')).toMatch(/[\u0900-\u097F]/);
  }
  for (const locale of ['en', 'hi'] as const)
    expect(placeReplyText({ kind: 'unknown' }, locale)).not.toContain('{');
});
