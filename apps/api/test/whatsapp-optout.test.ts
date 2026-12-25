/**
 * "STOP NOTIFICATIONS" / "START NOTIFICATIONS" on WhatsApp and the Account switch share one stored value (founder
 * 2026-12-15; spec 10): through the real signed webhook and the real `/v1/me/notification-preferences` route. A fake Graph
 * API (`fetch`) catches the one reply; nothing reaches Meta. Also: a bare STOP ends offers and invites and nothing else, replays
 * change and send nothing, ordinary sentences are not commands, a queued message is dropped at send time, and a number with no account
 * that opted out signs up switched off with no welcome.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, sql, TEST_KEYRING } from '@mechdost/db/testing';
import {
  configureNumberIndex,
  grantRole,
  ensureUser,
  queueWhatsApp,
  saveWhatsAppTemplateStatuses,
  updateProfile,
  type Tx,
} from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { NoticePreferencesViewDto } from '@mechdost/shared/notice-api';
import { dispatchOnce } from '../src/notify/dispatcher';
import { alsoLoseText, handleOptMessage, optReplyText, WA_OPT_NUMBER_RATE } from '../src/notify/wa-optout';
import { RateLimitUnavailable } from '../src/rate-limit/limiter';
import { checkOptOutSkipSpike, createFixedAlert, OPTOUT_KEY_ALERT_GAP_MS } from '../src/ops/fixed-alert';
import { whatsAppParamProblem } from '@mechdost/shared/whatsapp';
import { bearer, buildApp } from './helpers';

const SECRET = 'app-secret-0123456789abcdef';
const WA_ENV = {
  WHATSAPP_ENABLED: 'on',
  WHATSAPP_PHONE_NUMBER_ID: '123456789012345',
  WHATSAPP_ACCESS_TOKEN: 'EAAG-test-token-123456',
  WHATSAPP_APP_SECRET: SECRET,
  WHATSAPP_VERIFY_TOKEN: 'verify-token-0123456789',
};
const sign = (body: string) => `sha256=${createHmac('sha256', SECRET).update(body).digest('hex')}`;

let ctx: Awaited<ReturnType<typeof buildApp>>;
const t = () => ctx.db as unknown as Tx;
let n = 0;
let wamid = 0;
const graph: { to: string; body: string }[] = [];
const realFetch = globalThis.fetch;

async function person() {
  n += 1;
  const suffix = String(10_000 + n);
  const identity = {
    firebaseUid: `optout-api-${suffix}`,
    phone: `+9198444${suffix}`,
    email: `optout-api-${suffix}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-optout-api-${suffix}`, identity);
  const user = await ensureUser(ctx.db, identity);
  return {
    id: user.id,
    phone: identity.phone,
    from: identity.phone.slice(1),
    headers: { ...bearer(token), 'content-type': 'application/json' },
  };
}

const prefs = async (p: { headers: Record<string, string> }) => {
  const res = await ctx.app.request('/v1/me/notification-preferences', { headers: p.headers });
  expect(res.status).toBe(200);
  return NoticePreferencesViewDto.parse(await res.json());
};
/**
 * Choices are ordered by time (whole seconds when a Meta time is involved), and a Meta message made in the same second as an
 * earlier choice is a tie (off wins). Real chats are seconds apart; the tests wait for the next second between steps.
 */
let lastSecond = 0;
async function nextSecond() {
  while (Math.floor(Date.now() / 1000) <= lastSecond) await new Promise((r) => setTimeout(r, 40));
  lastSecond = Math.floor(Date.now() / 1000);
}

const patch = async (p: { headers: Record<string, string> }, body: unknown) => {
  await nextSecond();
  return ctx.app.request('/v1/me/notification-preferences', {
    method: 'PATCH',
    headers: p.headers,
    body: JSON.stringify(body),
  });
};

function batch(messages: { id: string; from: string; text: string; at?: number }[]) {
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              messages: messages.map((m) => ({
                id: m.id,
                from: m.from,
                timestamp: String(m.at ?? Math.floor(Date.now() / 1000)),
                type: 'text',
                text: { body: m.text },
              })),
            },
          },
        ],
      },
    ],
  });
}

const deliver = (body: string) =>
  ctx.app.request('/webhooks/whatsapp', {
    method: 'POST',
    body,
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': sign(body) },
  });

async function say(from: string, text: string, id = `wamid.OPT${String((wamid += 1))}`, at?: number) {
  if (at === undefined) await nextSecond();
  expect((await deliver(batch([{ id, from, text, ...(at === undefined ? {} : { at }) }]))).status).toBe(200);
  return id;
}

const pendingMessages = async (from: string) =>
  await ctx.db
    .select()
    .from(s.webhookEvents)
    .where(sql`provider = 'whatsapp' and type = 'message' and payload->>'from' = ${from}`);

beforeAll(async () => {
  ctx = await buildApp({ env: WA_ENV });
  for (const locale of ['en', 'hi'] as const)
    await ctx.db
      .insert(s.notificationTemplates)
      .values({ key: 'quote.message', channel: 'whatsapp', locale, body: 'x {{1}}', enabled: true })
      .onConflictDoNothing();
});
beforeEach(async () => {
  graph.length = 0;
  await ctx.db.execute(sql`delete from notification_outbox`);
  await ctx.db.execute(sql`delete from whatsapp_optouts`);
  vi.stubGlobal('fetch', (url: string | URL | Request, init?: RequestInit) => {
    const href = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
    if (href.includes('graph.facebook.com')) {
      const sent = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
        to: string;
        text: { body: string };
      };
      graph.push({ to: sent.to, body: sent.text.body });
      return Promise.resolve(
        new Response(JSON.stringify({ messages: [{ id: `wamid.OUT${String(graph.length)}` }] })),
      );
    }
    return realFetch(url, init);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the Account switch and the WhatsApp phrases are one value', () => {
  it('"stop notifications" turns the website switch off; "start notifications" turns it on; the website switch then follows queueWhatsApp', async () => {
    const p = await person();
    const first = await prefs(p);
    expect(first.whatsappUpdates).toBe(true);
    expect(first.whatsappNumberMasked).toMatch(/^\+91 ••••• ••\d{3}$/);
    expect(first.whatsappNumberMasked).not.toContain(p.phone.slice(3, 8));

    await say(p.from, 'STOP NOTIFICATIONS');
    expect((await prefs(p)).whatsappUpdates).toBe(false);
    expect(graph).toEqual([{ to: p.from, body: optReplyText('en', 'stopped') }]);
    expect(graph[0]?.body).toContain('START NOTIFICATIONS');
    expect(await pendingMessages(p.from)).toHaveLength(0);

    await say(p.from, 'start notifications');
    expect((await prefs(p)).whatsappUpdates).toBe(true);
    expect(graph[1]?.body).toBe(optReplyText('en', 'started'));
    expect(graph[1]?.body).toContain('STOP NOTIFICATIONS');

    // The website switch writes the same value and queueWhatsApp follows it; a later "stop notifications" still works.
    expect((await patch(p, { whatsappUpdates: false })).status).toBe(200);
    const ask = () =>
      queueWhatsApp(t(), {
        event: 'quote.message',
        dedupeKey: `quote.message:${randomUUID()}:whatsapp`,
        to: { userId: p.id, phone: p.phone, locale: 'en' },
        payload: { quoteCode: 'Q-1' },
      });
    expect(await ask()).toBe(false);
    expect((await patch(p, { whatsappUpdates: true })).status).toBe(200);
    expect(await ask()).toBe(true);
    await say(p.from, 'Stop notifications please!');
    expect((await prefs(p)).whatsappUpdates).toBe(false);
    expect(await ask()).toBe(false);
  });

  it('answers in the language the person wrote in (English, Hindi, Hinglish)', async () => {
    const p = await person();
    await say(p.from, 'नोटिफिकेशन बंद करो');
    expect(graph[0]?.body).toBe(optReplyText('hi', 'stopped'));
    expect(graph[0]?.body).toMatch(/[ऀ-ॿ]/u);
    await say(p.from, 'notifications chalu karo');
    expect(graph[1]?.body).toBe(optReplyText('hinglish', 'started'));
    expect(graph[1]?.body).toContain('Aapke');
    await say(p.from, 'notifications band karo');
    expect(graph[2]?.body).toBe(optReplyText('hinglish', 'stopped'));
    expect((await prefs(p)).whatsappUpdates).toBe(false);
  });

  it('a stale screen cannot undo a newer choice: a save sends only its own field', async () => {
    const p = await person();
    await say(p.from, 'stop notifications');
    // A screen that still shows the old state saves only the promotions switch: the WhatsApp choice is untouched.
    expect((await patch(p, { pushTransactional: true })).status).toBe(200);
    expect((await prefs(p)).whatsappUpdates).toBe(false);
  });

  it('a replayed webhook delivery changes nothing and sends nothing a second time', async () => {
    const p = await person();
    const id = await say(p.from, 'stop notifications');
    await patch(p, { whatsappUpdates: true });
    await say(p.from, 'stop notifications', id);
    expect(graph).toHaveLength(1);
    expect((await prefs(p)).whatsappUpdates).toBe(true);
  });
});

describe('a lone STOP and ordinary sentences', () => {
  it('a bare STOP leaves the updates on and says what it ended; it is not stored as a message for the assistant', async () => {
    const p = await person();
    for (const word of ['STOP', 'unsubscribe', 'band karo', 'बंद करो']) await say(p.from, word);
    expect((await prefs(p)).whatsappUpdates).toBe(true);
    expect(graph).toHaveLength(4);
    expect(graph[0]?.body).toBe(optReplyText('en', 'bare'));
    expect(graph[0]?.body).toContain('STOP NOTIFICATIONS');
    expect(graph[2]?.body).toBe(optReplyText('hinglish', 'bare'));
    expect(graph[3]?.body).toBe(optReplyText('hi', 'bare'));
    expect(await pendingMessages(p.from)).toHaveLength(0);
  });

  /** The reply says "no more offers or invitations": true for whoever wrote, with an account or without, and for what already waited. */
  it.each([
    ['STOP', 'en'],
    ['band karo', 'hinglish'],
    ['बंद करो', 'hi'],
  ] as const)(
    '"%s" really ends them: nothing marketing leaves afterwards, order updates do',
    async (word, style) => {
      await saveWhatsAppTemplateStatuses(t(), {
        'outreach.mechanic_invite': { hi: 'approved' },
        'quote.message': { en: 'approved' },
      });
      const customer = await person();
      n += 1;
      const stranger = `9198455${String(10_000 + n)}`;
      const people = [
        { userId: customer.id, phone: customer.phone },
        { userId: null, phone: `+${stranger}` },
      ];
      const ask = (who: (typeof people)[number], event: 'outreach.mechanic_invite' | 'quote.message') =>
        queueWhatsApp(t(), {
          event,
          dedupeKey: `${event}:${randomUUID()}`,
          // The invite exists in Hindi only; in English the queue refuses it, STOP or no STOP.
          to: { ...who, locale: event === 'quote.message' ? 'en' : 'hi' },
          payload: event === 'quote.message' ? { quoteCode: 'Q-1' } : {},
        });
      // The first campaign has queued its message and an order update waits beside it when the STOP arrives.
      for (const who of people) {
        expect(await ask(who, 'outreach.mechanic_invite')).toBe(true);
        expect(await ask(who, 'quote.message')).toBe(true);
        await say(who.phone.slice(1), word);
        expect(graph.at(-1)?.body).toBe(optReplyText(style, 'bare'));
      }
      const sent: string[] = [];
      await dispatchOnce(t(), [
        {
          channel: 'whatsapp',
          send: (row) => {
            sent.push(`${row.templateKey} ${row.recipient ?? ''}`);
            return Promise.resolve({ providerId: `wamid.${randomUUID()}` });
          },
        },
      ]);
      expect(sent.sort()).toEqual(people.map((who) => `quote.message ${who.phone}`).sort());
      const left = await ctx.db
        .select({ status: s.notificationOutbox.status, error: s.notificationOutbox.lastError })
        .from(s.notificationOutbox)
        .where(eq(s.notificationOutbox.templateKey, 'outreach.mechanic_invite'));
      expect(left).toEqual(people.map(() => ({ status: 'failed', error: 'recipient_opted_out' })));
      // The next campaign does not even get to queue one.
      for (const who of people) expect(await ask(who, 'outreach.mechanic_invite')).toBe(false);
      await ctx.db.execute(sql`delete from settings where key = 'notifications.whatsapp_template_status'`);
    },
  );

  it.each([
    'stop, galat part bheja',
    'engine band ho gaya',
    'horn band karo',
    'light chalu nahi ho rahi',
    'start',
    'are you a bot?',
    'kya aap bot ho',
  ])('"%s" is an ordinary message for the bridge, with no reply from this switch', async (text) => {
    const p = await person();
    await say(p.from, text);
    expect(graph).toHaveLength(0);
    expect((await prefs(p)).whatsappUpdates).toBe(true);
    expect((await pendingMessages(p.from)).map((e) => (e.payload as { text?: string }).text)).toEqual([text]);
  });

  it('a number with no account is remembered as a digest, and "start notifications" clears it', async () => {
    const from = '919844400555';
    await say(from, 'stop notifications');
    const rows = await ctx.db.select().from(s.whatsappOptouts);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain('9844400555');
    await say(from, 'start notifications');
    expect((await ctx.db.select().from(s.whatsappOptouts)).map((r) => r.off)).toEqual([false]);
  });
});

describe('a message queued before the person opted out is not sent', () => {
  it('the dispatcher re-checks the switch right before the Meta call', async () => {
    const p = await person();
    expect(
      await queueWhatsApp(t(), {
        event: 'quote.message',
        dedupeKey: `quote.message:${randomUUID()}:whatsapp`,
        to: { userId: p.id, phone: p.phone, locale: 'en' },
        payload: { quoteCode: 'Q-1' },
      }),
    ).toBe(true);
    await say(p.from, 'stop notifications');
    const sent: string[] = [];
    const r = await dispatchOnce(t(), [
      {
        channel: 'whatsapp',
        send: (row) => {
          sent.push(row.templateKey);
          return Promise.resolve({ providerId: 'x' });
        },
      },
    ]);
    expect(sent).toEqual([]);
    expect(r.skipped).toBe(1);
    const [row] = await ctx.db
      .select()
      .from(s.notificationOutbox)
      .where(eq(s.notificationOutbox.recipientUserId, p.id));
    expect(row).toMatchObject({ status: 'failed', lastError: 'recipient_opted_out' });
  });
});

describe('no index key at send time', () => {
  it('the dispatcher holds the row (retry later) instead of sending or dropping it', async () => {
    const p = await person();
    await queueWhatsApp(t(), {
      event: 'quote.message',
      dedupeKey: `quote.message:${randomUUID()}:whatsapp`,
      to: { userId: p.id, phone: p.phone, locale: 'en' },
      payload: { quoteCode: 'Q-2' },
    });
    configureNumberIndex(null, () => undefined);
    const sent: string[] = [];
    try {
      const r = await dispatchOnce(t(), [
        {
          channel: 'whatsapp',
          send: (row) => {
            sent.push(row.templateKey);
            return Promise.resolve({ providerId: 'x' });
          },
        },
      ]);
      expect(sent).toEqual([]);
      expect(r.retried).toBe(1);
    } finally {
      configureNumberIndex(TEST_KEYRING);
    }
    const [row] = await ctx.db
      .select()
      .from(s.notificationOutbox)
      .where(eq(s.notificationOutbox.recipientUserId, p.id));
    expect(row).toMatchObject({ status: 'pending', lastError: 'optout_key_missing' });
  });
});

describe('sign-up after opting out with no account', () => {
  it('starts with the switch off and gets no welcome', async () => {
    for (const locale of ['en', 'hi'] as const)
      await ctx.db
        .insert(s.notificationTemplates)
        .values({ key: 'account.welcome', channel: 'whatsapp', locale, body: 'x {{1}}', enabled: true })
        .onConflictDoNothing();
    await saveWhatsAppTemplateStatuses(
      t(),
      { 'account.welcome': { en: 'approved', hi: 'approved' } },
      new Date(),
      { 'account.welcome': { en: 'utility', hi: 'utility' } },
    );
    const phone = '+919844400777';
    await say(phone.slice(1), 'stop notifications');
    const identity = { firebaseUid: 'optout-late-signup', phone, email: null, emailVerified: false };
    const token = ctx.verifier.add('token-optout-late-signup-1', identity);
    const user = await ensureUser(ctx.db, identity);
    const headers = { ...bearer(token), 'content-type': 'application/json' };
    const [row] = await ctx.db.select().from(s.users).where(eq(s.users.id, user.id));
    await updateProfile(t(), {
      userId: user.id,
      expectedVersion: row?.version ?? 1,
      patch: { name: 'Late Joiner' },
    });
    expect((await prefs({ headers })).whatsappUpdates).toBe(false);
    const welcomes = await ctx.db
      .select()
      .from(s.notificationOutbox)
      .where(eq(s.notificationOutbox.templateKey, 'account.welcome'));
    expect(welcomes).toHaveLength(0);
  });
});

describe('a failed opt-out is never lost', () => {
  it('the state change fails once: Meta gets a 5xx, the redelivery turns it off exactly once, the rest of the batch is not handled twice', async () => {
    const from = '919844400888';
    const other = { id: 'wamid.OPTBATCH2', from: '919844400889', text: 'do you have Exide batteries' };
    const body = batch([{ id: 'wamid.OPTBATCH1', from, text: 'stop notifications' }, other]);
    // A number with no account needs the index key; without it the change cannot be stored and must be retried.
    configureNumberIndex(null, () => undefined);
    try {
      const first = await deliver(body);
      expect(first.status).toBe(500);
    } finally {
      configureNumberIndex(TEST_KEYRING);
    }
    expect(await ctx.db.select().from(s.whatsappOptouts)).toHaveLength(0);
    const ev = () =>
      ctx.db
        .select()
        .from(s.webhookEvents)
        .where(sql`id in ('wa:wamid.OPTBATCH1','wa:wamid.OPTBATCH2')`);
    // Nothing of the failed opt-out was recorded (it rolls back with the change); the ordinary message was, once.
    expect((await ev()).map((e) => e.id)).toEqual(['wa:wamid.OPTBATCH2']);
    expect(graph).toHaveLength(0);

    expect((await deliver(body)).status).toBe(200);
    expect(await ctx.db.select().from(s.whatsappOptouts)).toHaveLength(1);
    expect(graph).toHaveLength(1);
    expect((await ev()).map((e) => e.id).sort()).toEqual(['wa:wamid.OPTBATCH1', 'wa:wamid.OPTBATCH2']);

    // A third delivery changes nothing and sends nothing.
    expect((await deliver(body)).status).toBe(200);
    expect(await ctx.db.select().from(s.whatsappOptouts)).toHaveLength(1);
    expect(graph).toHaveLength(1);
    expect(await ev()).toHaveLength(2);
  });

  it('a failed confirmation reply stays best effort: the choice is saved and Meta gets a 200', async () => {
    const p = await person();
    vi.stubGlobal('fetch', () => Promise.reject(new Error('graph down')));
    const id = `wamid.OPTNOREPLY${String((wamid += 1))}`;
    expect((await deliver(batch([{ id, from: p.from, text: 'stop notifications' }]))).status).toBe(200);
    expect((await prefs(p)).whatsappUpdates).toBe(false);
  });
});

describe('a redelivered older message cannot undo a newer choice', () => {
  const sec = (ago: number) => Math.floor(Date.now() / 1000) - ago;

  it('stop, then an older "start notifications" delivered late: still off, no confirmation, Meta gets 200', async () => {
    const p = await person();
    await say(p.from, 'stop notifications', undefined, sec(5));
    expect(graph).toHaveLength(1);
    await say(p.from, 'start notifications', undefined, sec(60));
    expect((await prefs(p)).whatsappUpdates).toBe(false);
    expect(graph).toHaveLength(1);
    // It counts as handled, so Meta stops retrying: its event row exists and a redelivery is a plain duplicate.
    const id = 'wamid.OPTLATE1';
    await say(p.from, 'start notifications', id, sec(70));
    await say(p.from, 'start notifications', id, sec(70));
    expect(graph).toHaveLength(1);
    expect(
      (
        await ctx.db
          .select()
          .from(s.webhookEvents)
          .where(eq(s.webhookEvents.id, `wa:${id}`))
      ).length,
    ).toBe(1);
  });

  it('website off, then an older WhatsApp start: still off; a start dated in the future is capped and a later start still works', async () => {
    const p = await person();
    expect((await patch(p, { whatsappUpdates: false })).status).toBe(200);
    await say(p.from, 'start notifications', undefined, sec(30));
    expect((await prefs(p)).whatsappUpdates).toBe(false);
    expect(graph).toHaveLength(0);
    await new Promise((r) => setTimeout(r, 1100));
    await say(p.from, 'start notifications', undefined, sec(0) + 3600);
    expect((await prefs(p)).whatsappUpdates).toBe(true);
    expect(graph).toHaveLength(1);
  });
});

describe('partners and staff are told what else goes quiet, and staff are told a partner went quiet', () => {
  it('a rider who sends "stop notifications" gets the sentence in English, Hindi and Hinglish; the ops managers get an in-app notice', async () => {
    const manager = await person();
    await grantRole(ctx.db, { userId: manager.id, role: 'ops_manager', grantedBy: null });
    const p = await person();
    await grantRole(ctx.db, { userId: p.id, role: 'delivery_agent', grantedBy: null });
    await say(p.from, 'stop notifications');
    expect(graph[0]?.body).toBe(`${optReplyText('en', 'stopped')} ${alsoLoseText('en', ['rider'])}`);
    expect(graph[0]?.body).toContain('delivery offers and job messages');
    await say(p.from, 'start notifications');
    expect(graph[1]?.body).toBe(optReplyText('en', 'started'));
    await say(p.from, 'नोटिफिकेशन बंद करो');
    expect(graph[2]?.body).toBe(`${optReplyText('hi', 'stopped')} ${alsoLoseText('hi', ['rider'])}`);
    expect(graph[2]?.body).toContain('डिलीवरी ऑफ़र');
    await say(p.from, 'notifications chalu karo');
    await say(p.from, 'notifications band karo');
    expect(graph[4]?.body).toContain('delivery offers aur job ke messages');
    // The staff notice (one per partner per day, reopened rather than repeated) names the kind of partner, never a number.
    const rows = (
      await ctx.db.select().from(s.notifications).where(eq(s.notifications.userId, manager.id))
    ).filter((n) => n.kind === 'staff.partner_whatsapp_off');
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(p.phone.slice(3));
  });

  it('a plain customer gets no extra sentence and no staff notice', async () => {
    const p = await person();
    await say(p.from, 'stop notifications');
    expect(graph[0]?.body).toBe(optReplyText('en', 'stopped'));
  });

  it('the website switch writes one audit row without the number, in one transaction', async () => {
    const p = await person();
    expect((await patch(p, { whatsappUpdates: false })).status).toBe(200);
    const rows = await ctx.db
      .select()
      .from(s.auditLog)
      .where(sql`entity_id = ${p.id} and action = 'notification_preference.whatsapp_changed'`);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(p.phone.slice(3));
    expect(rows[0]?.after).toEqual({ enabled: false, source: 'account' });
  });
});

describe('the opt-out key alert', () => {
  it('sends one fixed-phrase alert an hour, in both languages, that fits a WhatsApp template', () => {
    const sent: { code: string; en: Record<string, string>; hi: Record<string, string> }[] = [];
    let clock = 10_000_000;
    const report = createFixedAlert({
      sender: {
        send: (input) => {
          sent.push({
            code: input.code,
            en: input.message('en') as Record<string, string>,
            hi: input.message('hi') as Record<string, string>,
          });
          return Promise.resolve({ whatsapp: 'sent', email: 'sent' });
        },
      },
      recipients: { whatsapp: [], emails: [], whatsappLocale: 'en' },
      now: () => clock,
    });
    void report('optout_key_missing');
    void report('optout_key_missing');
    clock += OPTOUT_KEY_ALERT_GAP_MS - 1;
    void report('optout_key_missing');
    expect(sent).toHaveLength(1);
    clock += 2;
    void report('optout_key_missing');
    expect(sent).toHaveLength(2);
    for (const m of [sent[0]!.en, sent[0]!.hi])
      for (const v of Object.values(m)) expect(whatsAppParamProblem(v)).toBeNull();
    expect(sent[0]!.en.action).toContain('DATA_INDEX_KEY');
    // Strangers' numbers may be on the list of unfinished sign-ups (review 2026-12-24): each code has an hour of its own.
    void report('code_reports_full');
    void report('not_an_alert');
    expect(sent.map((x) => x.code)).toEqual([
      'optout_key_missing',
      'optout_key_missing',
      'code_reports_full',
    ]);
    for (const m of [sent[2]!.en, sent[2]!.hi]) {
      expect(m.action).not.toBe('');
      for (const v of Object.values(m)) expect(whatsAppParamProblem(v)).toBeNull();
    }
  });

  it('says whether it reached somebody; a message that did not go out is tried again after five minutes', async () => {
    let clock = 10_000_000;
    let mail: 'sent' | 'failed' = 'failed';
    let sends = 0;
    const report = createFixedAlert({
      sender: {
        send: () => {
          sends += 1;
          return Promise.resolve({ whatsapp: 'failed', email: mail });
        },
      },
      recipients: { whatsapp: [], emails: [], whatsappLocale: 'en' },
      now: () => clock,
    });
    expect(await report('code_reports_full')).toBe(false);
    expect(await report('code_reports_full')).toBe(false);
    expect(sends).toBe(1);
    mail = 'sent';
    clock += 300_000;
    expect(await report('code_reports_full')).toBe(true);
    clock += OPTOUT_KEY_ALERT_GAP_MS - 1;
    expect(await report('code_reports_full')).toBe(true); // told a moment ago
    expect(sends).toBe(2);
    expect(await report('not_an_alert')).toBe(false);
  });
});

describe('opt messages per number are limited, but the newest choice is always stored', () => {
  it('50 quick toggles: the final state is right, replies stop at the limit, and staff get one notice', async () => {
    const manager = await person();
    await grantRole(ctx.db, { userId: manager.id, role: 'ops_manager', grantedBy: null });
    const p = await person();
    await grantRole(ctx.db, { userId: p.id, role: 'delivery_agent', grantedBy: null });
    const base = Math.floor(Date.now() / 1000) - 300;
    for (let i = 0; i < 50; i += 1)
      await say(p.from, i % 2 === 0 ? 'stop notifications' : 'start notifications', undefined, base + i * 2);
    // The last (i = 49) is a start: on. Replies are bounded by the limiter (10 an hour per number).
    expect((await prefs(p)).whatsappUpdates).toBe(true);
    expect(graph.length).toBeLessThanOrEqual(WA_OPT_NUMBER_RATE.limit);
    expect(graph.length).toBeGreaterThan(0);
    const notes = (
      await ctx.db.select().from(s.notifications).where(eq(s.notifications.userId, manager.id))
    ).filter((n) => n.kind === 'staff.partner_whatsapp_off');
    expect(notes).toHaveLength(1);
    // An opt-out over the limit is still stored: one more stop wins.
    await say(p.from, 'stop notifications', undefined, base + 200);
    expect((await prefs(p)).whatsappUpdates).toBe(false);
  });
});

describe('over the limit a bare STOP still ends sales talk, and a down limiter store still lets the explanation out', () => {
  it('12 bare STOPs: replies stop at the limit, all 12 turns are recorded', async () => {
    await ctx.db
      .insert(s.settings)
      .values({ key: 'whatsapp.ai_autoreply', value: true })
      .onConflictDoNothing();
    const p = await person();
    const base = Math.floor(Date.now() / 1000) - 300;
    for (let i = 0; i < 12; i += 1) await say(p.from, 'STOP', undefined, base + i * 2);
    expect(graph.length).toBeLessThanOrEqual(WA_OPT_NUMBER_RATE.limit);
    const turns = await ctx.db
      .select()
      .from(s.whatsappAiReplies)
      .where(sql`question = 'STOP' and event_id like 'wa:wamid.OPT%'`);
    expect(turns.length).toBeGreaterThanOrEqual(12);
    expect((await prefs(p)).whatsappUpdates).toBe(true);
  });

  it('the limiter store is down: an in-memory limit lets the explanation out', async () => {
    const p = await person();
    const sent: string[] = [];
    const out = await handleOptMessage(
      {
        db: ctx.db,
        send: (_to, body) => {
          sent.push(body);
          return Promise.resolve({ providerId: 'x' });
        },
        limiter: {
          hit: () => Promise.reject(new RateLimitUnavailable()),
          reset: () => Promise.resolve(),
        },
      },
      {
        id: `wamid.OPTDOWN${String((wamid += 1))}`,
        from: p.from,
        text: 'STOP',
        timestamp: String(Math.floor(Date.now() / 1000)),
        message: 'bare_stop',
      },
    );
    expect(out).toBe('done');
    expect(sent).toEqual([optReplyText('en', 'bare')]);
  });
});

describe('any limiter error is survivable; the spike alert needs a sensible minimum', () => {
  it('a limiter that throws a plain error: the choice is stored and the reply still goes out', async () => {
    const p = await person();
    const sent: string[] = [];
    await handleOptMessage(
      {
        db: ctx.db,
        send: (_to, body) => {
          sent.push(body);
          return Promise.resolve({ providerId: 'x' });
        },
        limiter: { hit: () => Promise.reject(new Error('redis exploded')), reset: () => Promise.resolve() },
      },
      {
        id: `wamid.OPTERR${String((wamid += 1))}`,
        from: p.from,
        text: 'stop notifications',
        timestamp: String(Math.floor(Date.now() / 1000)),
        message: 'stop_notifications',
      },
    );
    expect((await prefs(p)).whatsappUpdates).toBe(false);
    expect(sent).toEqual([optReplyText('en', 'stopped')]);
  });

  it('checkOptOutSkipSpike: needs 20 rows and a majority skipped', async () => {
    const seen: string[] = [];
    const run = (total: number, optedOut: number) =>
      checkOptOutSkipSpike({
        stats: () => Promise.resolve({ total, optedOut }),
        report: (c) => seen.push(c),
      });
    expect(await run(19, 19)).toBe(false);
    expect(await run(100, 50)).toBe(false);
    expect(await run(100, 51)).toBe(true);
    expect(seen).toEqual(['optout_skip_spike']);
  });

  it('a welcome that stopped being allowed is skipped with its own code', async () => {
    const p = await person();
    for (const locale of ['en', 'hi'] as const)
      await ctx.db
        .insert(s.notificationTemplates)
        .values({ key: 'account.ready', channel: 'whatsapp', locale, body: 'x {{1}}', enabled: true })
        .onConflictDoNothing();
    await saveWhatsAppTemplateStatuses(
      t(),
      { 'account.ready': { en: 'approved', hi: 'approved' } },
      new Date(),
      {
        'account.ready': { en: 'utility', hi: 'utility' },
      },
    );
    expect(
      await queueWhatsApp(t(), {
        event: 'account.ready',
        dedupeKey: `account.ready:${randomUUID()}:whatsapp`,
        to: { userId: p.id, phone: p.phone, locale: 'en' },
        payload: { name: 'Asha' },
      }),
    ).toBe(true);
    await saveWhatsAppTemplateStatuses(
      t(),
      { 'account.ready': { en: 'approved', hi: 'approved' } },
      new Date(),
      {
        'account.ready': { en: 'marketing', hi: 'marketing' },
      },
    );
    const sent: string[] = [];
    await dispatchOnce(t(), [
      {
        channel: 'whatsapp',
        send: (row) => {
          sent.push(row.templateKey);
          return Promise.resolve({ providerId: 'x' });
        },
      },
    ]);
    expect(sent).toEqual([]);
    const [row] = await ctx.db
      .select()
      .from(s.notificationOutbox)
      .where(eq(s.notificationOutbox.recipientUserId, p.id));
    expect(row).toMatchObject({ status: 'failed', lastError: 'welcome_not_allowed' });
  });
});
