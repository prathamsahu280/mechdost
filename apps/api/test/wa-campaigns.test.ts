/**
 * WhatsApp campaigns end to end without Meta (founder 2026-12-25; spec 10 "Campaigns"): the worker's sweep queues a batch, the real
 * dispatcher sends it through a fake adapter, Meta's receipts and account news come in through the real signed webhook, and the admin
 * routes answer owners only. Nothing leaves this machine.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, sql } from '@mechdost/db/testing';
import {
  createCampaign,
  ensureUser,
  enqueueNotification,
  grantRole,
  importCampaignList,
  marketingOptedOut,
  moveCampaign,
  runCampaignSweep,
  saveWhatsAppTemplateStatuses,
  type OutboxRow,
  type Tx,
} from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import {
  CampaignDetailDto,
  CampaignListDto,
  CampaignResultsDto,
  type CampaignCreate,
} from '@mechdost/shared/admin-campaigns-api';
import { ROLES, type RoleKey } from '@mechdost/shared/rbac';
import { ChannelError, dispatchOnce, type ChannelAdapter } from '../src/notify/dispatcher';
import { campaignHealth } from '../src/notify/wa-campaigns';
import { createWhatsAppAdapter } from '../src/notify/whatsapp';
import { setLogSink } from '../src/logger';
import { bearer, buildApp } from './helpers';

const SECRET = 'app-secret-0123456789abcdef';
const INVITE = 'outreach.mechanic_invite';
const at = (time: string) => new Date(`2026-12-28T${time}:00+05:30`);

let ctx: Awaited<ReturnType<typeof buildApp>>;
let owner: { id: string; headers: Record<string, string> };
const t = () => ctx.db as unknown as Tx;
let n = 0;

async function staff(role: RoleKey | null, cityId?: string) {
  n += 1;
  const identity = {
    firebaseUid: `camp-api-${String(n)}`,
    phone: `+9198466${String(10_000 + n)}`,
    email: `camp-api-${String(n)}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-camp-api-${String(10_000 + n)}`, identity);
  const user = await ensureUser(ctx.db, identity);
  if (role)
    await grantRole(ctx.db, { userId: user.id, role, grantedBy: null, ...(cityId ? { cityId } : {}) });
  return {
    id: user.id,
    phone: identity.phone,
    headers: { ...bearer(token), 'content-type': 'application/json' },
  };
}

const body: CampaignCreate = {
  title: 'Invite to mechanics',
  template: INVITE,
  templateValues: {},
  audience: 'imported_list',
  consentBasis: 'number_given_to_us',
  consentNote: 'They gave them to us.',
  language: 'hi',
  batchSize: 150,
  windowFromHour: 10,
  windowToHour: 19,
  skipDates: [],
};
/** A campaign that sends, with a queued first batch. */
async function sending(count: number) {
  const c = await createCampaign(t(), { input: body, staffUserId: owner.id });
  n += 1;
  const phones = Array.from({ length: count }, (_, i) => `+9198${String(20_000_000 + n * 1_000 + i)}`);
  await importCampaignList(t(), {
    key: c.key,
    phones,
    dryRun: false,
  });
  const [row] = await ctx.db.select().from(s.waCampaigns).where(eq(s.waCampaigns.id, c.id));
  await moveCampaign(t(), {
    id: c.id,
    action: 'start',
    version: row!.version,
    staffUserId: owner.id,
    now: at('09:30'),
  });
  await sweep(at('10:00'));
  // The batch is spread over the hour of the test's clock; the database claims by its own.
  await ctx.db.update(s.notificationOutbox).set({ nextAttemptAt: new Date(Date.now() - 1_000) });
  return { ...c, phones };
}
const sweep = (now: Date) =>
  runCampaignSweep(t(), { now, health: () => Promise.resolve({ quality: 0, tierLimit: null }) });
const campaign = async (id: string) =>
  (await ctx.db.select().from(s.waCampaigns).where(eq(s.waCampaigns.id, id)))[0]!;
const statuses = async (id: string) => {
  const rows = await ctx.db
    .select({ status: s.waCampaignRecipients.status })
    .from(s.waCampaignRecipients)
    .where(eq(s.waCampaignRecipients.campaignId, id));
  const out: Record<string, number> = {};
  for (const r of rows) out[r.status] = (out[r.status] ?? 0) + 1;
  return out;
};

/** Meta, as far as the dispatcher knows. */
function fakeAdapter(answer: (row: OutboxRow, nth: number) => string | ChannelError | Error = () => 'ok') {
  const sent: OutboxRow[] = [];
  const adapter: ChannelAdapter = {
    channel: 'whatsapp',
    send: (row) => {
      sent.push(row);
      const a = answer(row, sent.length);
      return typeof a === 'string' ? Promise.resolve({ providerId: `wamid.${row.id}` }) : Promise.reject(a);
    },
  };
  return { sent, adapter };
}
const dispatch = (adapter: ChannelAdapter, now = at('10:05')) =>
  dispatchOnce(t(), [adapter], { limit: 100, now: () => now });

const hook = (raw: unknown) => {
  const text = JSON.stringify(raw);
  return ctx.app.request('/webhooks/whatsapp', {
    method: 'POST',
    body: text,
    headers: {
      'content-type': 'application/json',
      'x-hub-signature-256': `sha256=${createHmac('sha256', SECRET).update(text).digest('hex')}`,
    },
  });
};
const news = (field: string, value: unknown, time = 1_798_000_000) => ({
  object: 'whatsapp_business_account',
  entry: [{ id: '102290129340398', time, changes: [{ field, value }] }],
});

beforeAll(async () => {
  // The invite is refused from 6 January 2027 on, and the sender and the routes read the clock themselves: these tests live before it.
  vi.useFakeTimers({ toFake: ['Date'], now: at('10:05') });
  ctx = await buildApp({
    env: {
      WHATSAPP_ENABLED: 'on',
      WHATSAPP_PHONE_NUMBER_ID: '123456789012345',
      WHATSAPP_ACCESS_TOKEN: 'EAAG-test-token-123456',
      WHATSAPP_APP_SECRET: SECRET,
      WHATSAPP_VERIFY_TOKEN: 'verify-token-0123456789',
    },
  });
  owner = await staff('super_admin');
});
afterAll(() => {
  vi.useRealTimers();
});
beforeEach(async () => {
  vi.setSystemTime(at('10:05'));
  await ctx.db.execute(sql`truncate wa_campaign_events, wa_campaign_recipients, wa_campaigns`);
  for (const table of ['notification_outbox', 'whatsapp_optouts', 'notifications', 'webhook_events'])
    await ctx.db.execute(sql`delete from ${sql.raw(table)}`);
  await saveWhatsAppTemplateStatuses(t(), { [INVITE]: { en: 'approved', hi: 'approved' } });
});

describe('from the batch to Meta', () => {
  it('each person gets the message once; the worker and the dispatcher can run again and again', async () => {
    const c = await sending(20);
    const meta = fakeAdapter();
    expect(await dispatch(meta.adapter)).toMatchObject({ claimed: 20, sent: 20 });
    await dispatch(meta.adapter);
    await sweep(at('10:06'));
    await dispatch(meta.adapter);
    expect(meta.sent).toHaveLength(20);
    expect(new Set(meta.sent.map((r) => r.recipient))).toEqual(new Set(c.phones));
    expect(await statuses(c.id)).toEqual({ sent: 20 });
    expect((await campaign(c.id)).status).toBe('done');
  });

  it('the first stop code pauses at once: the rest of the batch never reaches Meta', async () => {
    const c = await sending(20);
    const meta = fakeAdapter((_, nth) => (nth === 4 ? new ChannelError('retry', 'meta_131048') : 'ok'));
    await dispatch(meta.adapter);
    // Four calls: three went out, the fourth was refused. The sixteen after it were already claimed and stay home.
    expect(meta.sent).toHaveLength(4);
    expect(await campaign(c.id)).toMatchObject({
      status: 'paused',
      reason: 'meta_rate_limit',
      reasonCode: 'meta_131048',
    });
    await sweep(at('10:06'));
    expect(await statuses(c.id)).toEqual({ sent: 3, pending: 17 });
    expect(await ctx.db.select().from(s.notifications)).toHaveLength(1);
  });

  it.each(['meta_132015', 'meta_132016'])('a paused or disabled template (%s) ends it', async (code) => {
    const c = await sending(5);
    await dispatch(fakeAdapter(() => new ChannelError('permanent', code)).adapter);
    expect((await campaign(c.id)).status).toBe('stopped');
    expect(await statuses(c.id)).toEqual({ skipped: 5 });
  });

  it('nobody is tried twice when it is unclear whether the message arrived, or when WhatsApp held it back', async () => {
    const c = await sending(4);
    const answers = [
      new ChannelError('retry', 'network'),
      new ChannelError('later', 'meta_131049'),
      new Error('socket hang up'),
      new ChannelError('retry', 'meta_no_id'),
    ];
    const meta = fakeAdapter((_, nth) => answers[nth - 1] ?? 'ok');
    await dispatch(meta.adapter);
    await ctx.db.update(s.notificationOutbox).set({ nextAttemptAt: new Date(Date.now() - 1_000) });
    await dispatch(meta.adapter);
    expect(meta.sent).toHaveLength(4);
    await sweep(at('10:06'));
    const detail = await ctx.app.request(`/v1/admin/campaigns/${c.id}`, { headers: owner.headers });
    expect(CampaignDetailDto.parse(await detail.json()).failures).toEqual([
      { reason: 'send_unknown', count: 3 },
      { reason: 'meta_131049', count: 1 },
    ]);
  });

  it('a passing error of Meta is tried again like any message', async () => {
    const c = await sending(1);
    const meta = fakeAdapter((_, nth) => (nth === 1 ? new ChannelError('retry', 'meta_131000') : 'ok'));
    await dispatch(meta.adapter);
    await ctx.db.update(s.notificationOutbox).set({ nextAttemptAt: new Date(Date.now() - 1_000) });
    await dispatch(meta.adapter);
    expect(meta.sent).toHaveLength(2);
    await sweep(at('10:06'));
    expect(await statuses(c.id)).toEqual({ sent: 1 });
  });

  it('after the hours nothing goes out; an order update beside it does', async () => {
    const c = await sending(3);
    await enqueueNotification(t(), {
      dedupeKey: `order:${randomUUID()}`,
      channel: 'whatsapp',
      recipient: '+919800000001',
      templateKey: 'order.confirmed',
      payload: { orderCode: 'MD-RPR-2026-7K3QWX' },
    });
    const meta = fakeAdapter();
    await dispatch(meta.adapter, at('19:00'));
    expect(meta.sent.map((r) => r.templateKey)).toEqual(['order.confirmed']);
    expect(await statuses(c.id)).toEqual({ pending: 3 });
  });

  it('no log line carries a number', async () => {
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    try {
      const c = await sending(3);
      await dispatch(fakeAdapter(() => new ChannelError('permanent', 'meta_131026')).adapter);
      await dispatch(fakeAdapter().adapter);
      for (const phone of c.phones) expect(lines.join('\n')).not.toContain(phone.slice(3));
    } finally {
      setLogSink(() => undefined);
    }
  });
});

describe('the message Meta gets', () => {
  const post = async (row: Partial<OutboxRow>) => {
    const calls: string[] = [];
    const adapter = createWhatsAppAdapter(
      { phoneNumberId: '1', accessToken: 'x', apiVersion: 'v23.0' },
      {
        fetchImpl: ((_: string, init: RequestInit) => {
          calls.push(init.body as string);
          return Promise.resolve(new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] })));
        }) as unknown as typeof fetch,
      },
    );
    await adapter.send({
      id: randomUUID(),
      channel: 'whatsapp',
      recipientUserId: null,
      recipient: '+919876543210',
      templateKey: INVITE,
      locale: 'hi',
      payload: { campaign: randomUUID() },
      attempts: 1,
      claimToken: randomUUID(),
      ...row,
    });
    return calls[0] ?? '';
  };

  it('is the template in the language of the list, and nothing about the campaign', async () => {
    const sent = await post({});
    expect(JSON.parse(sent)).toMatchObject({
      to: '919876543210',
      template: {
        name: 'mechanic_network_invite',
        language: { code: 'hi' },
        components: [
          {
            type: 'header',
            parameters: [
              { type: 'image', image: { link: 'https://mechdost.com/wa/outreach/mechanic-invite-hi.png' } },
            ],
          },
          { type: 'body', parameters: [] },
        ],
      },
    });
    expect(sent).not.toContain('campaign');
  });

  it('is refused by the sender once its last day is over, whoever asks', async () => {
    vi.setSystemTime(new Date('2027-01-05T23:59:00+05:30'));
    expect(await post({})).toContain('mechanic_network_invite');
    vi.setSystemTime(new Date('2027-01-06T00:00:00+05:30'));
    await expect(post({})).rejects.toMatchObject({ code: 'template_over' });
  });
});

describe('what Meta tells us', () => {
  it('receipts: delivered, read, failed; a stopped or blocked number is opted out for good', async () => {
    const c = await sending(4);
    const meta = fakeAdapter();
    await dispatch(meta.adapter);
    const receipt = (i: number, status: string, code?: number) => ({
      id: `wamid.${meta.sent[i]!.id}`,
      status,
      timestamp: '1798000000',
      ...(code ? { errors: [{ code }] } : {}),
    });
    const res = await hook(
      news('messages', {
        statuses: [
          receipt(0, 'delivered'),
          receipt(1, 'read'),
          receipt(2, 'failed', 131026),
          receipt(3, 'failed', 131050),
        ],
      }),
    );
    expect(res.status).toBe(200);
    await sweep(at('10:10'));
    expect(await statuses(c.id)).toEqual({ delivered: 1, read: 1, failed: 1, opted_out: 1 });
    expect(await marketingOptedOut(t(), meta.sent[3]!.recipient!)).toBe(true);
    expect(await marketingOptedOut(t(), meta.sent[2]!.recipient!)).toBe(false);
  });

  it('WhatsApp’s own switch for offers counts like a STOP', async () => {
    const c = await sending(2);
    const phone = c.phones[0]!;
    const preference = (value: string, wa_id: string | undefined) =>
      news('user_preferences', {
        messaging_product: 'whatsapp',
        user_preferences: [
          {
            wa_id,
            category: 'marketing_messages',
            value,
            detail: 'User requested',
            timestamp: 1_731_705_721,
          },
        ],
      });
    expect((await hook(preference('stop', phone.slice(1)))).status).toBe(200);
    expect(await marketingOptedOut(t(), phone)).toBe(true);
    expect(await statuses(c.id)).toEqual({ opted_out: 1, queued: 1 });
    // Somebody without a visible number, or who switches offers on again there, changes nothing.
    expect((await hook(preference('stop', undefined))).status).toBe(200);
    expect((await hook(preference('resume', phone.slice(1)))).status).toBe(200);
    expect(await marketingOptedOut(t(), phone)).toBe(true);
    // The number is nowhere in what the webhook keeps.
    expect(JSON.stringify(await ctx.db.select().from(s.webhookEvents))).not.toContain(phone.slice(3));
  });

  describe('a batch of switches: nobody’s stop is lost because of another entry (security review 2026-12-25)', () => {
    const stop = (wa_id: unknown, over: object = {}) => ({
      wa_id,
      category: 'marketing_messages',
      value: 'stop',
      timestamp: 1_731_705_721,
      ...over,
    });
    const deliver = async (entries: unknown[]) => {
      const lines: string[] = [];
      setLogSink((line) => lines.push(line));
      const { status } = await hook(news('user_preferences', { user_preferences: entries }));
      setLogSink(() => undefined);
      return { status, unread: lines.filter((l) => l.includes('wa_preferences_unread')) };
    };
    const off = (phones: readonly string[]) => Promise.all(phones.map((p) => marketingOptedOut(t(), p)));

    it('entries that cannot be read stand between good ones: every good one counts, and the log says how many could not', async () => {
      const { phones } = await sending(4);
      const [a, b, c, d] = phones.map((p) => p.slice(1));
      const bad = stop('not-a-number-9812312312');
      const { status, unread } = await deliver([
        bad,
        stop(a),
        7,
        stop(b, { category: undefined }),
        null,
        // The date is ours to guess, the stop is not: it counts from now.
        stop(c, { timestamp: 'yesterday' }),
        stop(d),
      ]);
      expect(status).toBe(200);
      expect(await off(phones)).toEqual([true, false, true, true]);
      expect(unread).toHaveLength(1);
      expect(JSON.parse(unread[0]!)).toMatchObject({ severity: 'WARN', count: 4 });
      // The count and nothing of the entries.
      expect(unread[0]).not.toMatch(/98123|not-a-number|yesterday/u);
    });

    it('a hidden number (none, null, empty) is nobody we can name: skipped, not counted as unread', async () => {
      const { phones } = await sending(1);
      const hidden = [stop(undefined), stop(null), stop('')];
      const { status, unread } = await deliver([...hidden, stop(phones[0]!.slice(1))]);
      expect(status).toBe(200);
      expect(await off(phones)).toEqual([true]);
      expect(unread).toEqual([]);
    });

    it('a batch larger than Meta’s own 1,000 is read to its end', async () => {
      const { phones } = await sending(2);
      const filler = Array.from({ length: 1_100 }, () => ({ value: 'resume' }));
      const [first, last] = phones.map((p) => stop(p.slice(1)));
      const { status, unread } = await deliver([first, ...filler, last]);
      expect(status).toBe(200);
      expect(await off(phones)).toEqual([true, true]);
      expect(JSON.parse(unread[0]!)).toMatchObject({ count: 1_100 });
    });

    it('one that cannot be written does not hold up the others, and Meta sends the batch again', async () => {
      const { phones } = await sending(2);
      const [first, second] = phones;
      // A lock that fails for the first person only: their row refuses the change.
      await ctx.db.execute(sql`
        create or replace function test_refuse_stop() returns trigger language plpgsql as
        $$ begin if new.phone = ${sql.raw(`'${first!}'`)} then raise exception 'refused'; end if; return new; end $$`);
      await ctx.db.execute(sql`
        create trigger test_refuse_stop before update on wa_campaign_recipients
        for each row execute function test_refuse_stop()`);
      try {
        const entries = phones.map((p) => stop(p.slice(1)));
        expect((await deliver(entries)).status).toBe(500);
        expect(await off([first!, second!])).toEqual([false, true]);
        await ctx.db.execute(sql`drop trigger test_refuse_stop on wa_campaign_recipients`);
        expect((await deliver(entries)).status).toBe(200);
        expect(await off([first!, second!])).toEqual([true, true]);
      } finally {
        await ctx.db.execute(sql`drop trigger if exists test_refuse_stop on wa_campaign_recipients`);
      }
    });
  });

  it('a typed STOP counts although another message of the same delivery cannot be read', async () => {
    const { phones } = await sending(1);
    const text = (from: unknown, body: string) => ({
      id: `wamid.${randomUUID()}`,
      from,
      timestamp: String(Math.floor(Date.now() / 1000)),
      type: 'text',
      text: { body },
    });
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    const res = await hook(
      news('messages', {
        statuses: [{ id: 7 }],
        messages: [text(null, 'hello'), text(phones[0]!.slice(1), 'STOP')],
      }),
    );
    setLogSink(() => undefined);
    expect(res.status).toBe(200);
    expect(await marketingOptedOut(t(), phones[0]!)).toBe(true);
    const warned = lines.filter((l) => l.includes('whatsapp_webhook_unread'));
    expect(warned.map((l) => (JSON.parse(l) as { count: number }).count)).toEqual([2]);
  });

  it('a restricted account pauses; the same news delivered again does not undo a person’s Resume', async () => {
    const c = await sending(5);
    const restricted = news('account_update', {
      event: 'ACCOUNT_RESTRICTION',
      restriction_info: [
        { restriction_type: 'RESTRICTED_BIZ_INITIATED_MESSAGING', expiration: 1_798_100_000 },
      ],
    });
    expect((await hook(restricted)).status).toBe(200);
    expect(await campaign(c.id)).toMatchObject({ status: 'paused', reason: 'account_restricted' });
    const { version } = await campaign(c.id);
    await moveCampaign(t(), { id: c.id, action: 'resume', version, staffUserId: owner.id, now: at('11:00') });
    expect((await hook(restricted)).status).toBe(200);
    expect((await campaign(c.id)).status).toBe('sending');
  });

  it('a flagged number pauses, a template Meta paused ends; good news changes nothing', async () => {
    const c = await sending(5);
    await hook(
      news('phone_number_quality_update', { event: 'THROUGHPUT_UPGRADE', current_limit: 'TIER_UNLIMITED' }),
    );
    await hook(news('account_update', { event: 'MM_LITE_TERMS_SIGNED' }));
    await hook(
      news('message_template_status_update', {
        event: 'APPROVED',
        message_template_name: 'mechanic_network_invite',
        message_template_language: 'hi',
      }),
    );
    expect((await campaign(c.id)).status).toBe('sending');
    await hook(news('phone_number_quality_update', { display_phone_number: '1', event: 'FLAGGED' }));
    expect(await campaign(c.id)).toMatchObject({
      status: 'paused',
      reason: 'quality_drop',
      reasonCode: 'flagged',
    });
    await hook(
      news('message_template_status_update', {
        event: 'PAUSED',
        message_template_id: 1_689_556_908_129_832,
        message_template_name: 'mechanic_network_invite',
        message_template_language: 'hi',
        reason: 'NONE',
      }),
    );
    expect(await campaign(c.id)).toMatchObject({ status: 'stopped', reason: 'template_paused' });
  });

  it('a news item of a shape we do not know is taken without an error and changes nothing', async () => {
    const c = await sending(2);
    for (const value of [{ event: 7 }, {}, { user_preferences: 'x' }])
      for (const field of ['account_update', 'user_preferences', 'message_template_status_update'])
        expect((await hook(news(field, value))).status).toBe(200);
    expect((await campaign(c.id)).status).toBe('sending');
  });
});

describe('Meta’s rating and daily limit, asked before a batch', () => {
  const health = (phone: unknown, more: unknown = {}) => {
    const urls: string[] = [];
    const fetchImpl = ((url: string) => {
      urls.push(url);
      const answer = url.includes('debug_token') ? {} : url.includes('business_manager') ? more : phone;
      return Promise.resolve(new Response(JSON.stringify(answer)));
    }) as unknown as typeof fetch;
    return {
      urls,
      ask: campaignHealth({ phoneNumberId: '1', accessToken: 'x', apiVersion: 'v23.0' }, fetchImpl),
    };
  };

  it('reads both, also under the new name of the limit, and asks at most every five minutes', async () => {
    const old = health({ quality_rating: 'YELLOW', messaging_limit_tier: 'TIER_2K', status: 'CONNECTED' });
    expect(await old.ask()).toEqual({ quality: 1, tierLimit: 2_000 });
    const calls = old.urls.length;
    await old.ask();
    expect(old.urls).toHaveLength(calls);
    const renamed = health(
      { quality_rating: 'GREEN', status: 'CONNECTED' },
      { whatsapp_business_manager_messaging_limit: 'TIER_250' },
    );
    expect(await renamed.ask()).toEqual({ quality: 0, tierLimit: 250 });
    expect(await health({ quality_rating: 'UNKNOWN', status: 'FLAGGED' }).ask()).toEqual({
      quality: 2,
      tierLimit: null,
    });
  });
});

describe('the admin routes', () => {
  const call = (path: string, headers: Record<string, string>, method = 'GET', json?: unknown) =>
    ctx.app.request(`/v1/admin/campaigns${path}`, {
      method,
      headers,
      ...(json === undefined ? {} : { body: JSON.stringify(json) }),
    });
  const everyRoute = (id: string): [string, string, unknown?][] => [
    ['GET', ''],
    ['POST', '', body],
    ['GET', '/results'],
    ['GET', `/${id}`],
    ['PATCH', `/${id}`, { version: 1, batchSize: 50, windowFromHour: 10, windowToHour: 12, skipDates: [] }],
    ['POST', `/${id}/test`, { language: 'hi' }],
    ...['build', 'start', 'pause', 'resume', 'stop'].map((action): [string, string, unknown] => [
      'POST',
      `/${id}/${action}`,
      { version: 1 },
    ]),
  ];

  it('are for owners: every other role gets 403 on every route, and not one count', async () => {
    const c = await sending(3);
    const others = (Object.keys(ROLES) as RoleKey[]).filter(
      (r) => ROLES[r].staff && r !== 'super_admin' && ROLES[r].scope === 'global',
    );
    expect(others).toContain('marketing');
    for (const role of others) {
      const { headers } = await staff(role);
      for (const [method, path, json] of everyRoute(c.id)) {
        const res = await call(path, headers, method, json);
        expect(res.status, `${role} ${method} ${path}`).toBe(403);
        expect(Object.keys((await res.json()) as object)).toEqual(['error']);
      }
    }
    for (const [method, path, json] of everyRoute(c.id)) {
      expect((await call(path, (await staff(null)).headers, method, json)).status).toBe(403);
      expect((await call(path, { 'content-type': 'application/json' }, method, json)).status).toBe(401);
    }
    expect((await campaign(c.id)).status).toBe('sending');
  });

  it('one of the two permissions is not enough, nor both for one city', async () => {
    const c = await sending(1);
    const both = ['customers:read_pii', 'notifications:manage'];
    const [state] = await ctx.db
      .insert(s.states)
      .values({ code: 'CX', name: 'C', gstStateCode: '22' })
      .returning();
    const [city] = await ctx.db
      .insert(s.cities)
      .values({ stateId: state!.id, code: 'CXA', slug: 'cxa', name: 'C', status: 'live' })
      .returning();
    for (const [key, permissions, cityId] of [
      ['only_pii', [both[0]!], undefined],
      ['only_notify', [both[1]!], undefined],
      ['both_one_city', both, city!.id],
    ] as const) {
      const [role] = await ctx.db.insert(s.roles).values({ key, name: key, isSystem: false }).returning();
      await ctx.db
        .insert(s.rolePermissions)
        .values(permissions.map((permissionKey) => ({ roleId: role!.id, permissionKey })));
      const { headers } = await staff(key as RoleKey, cityId);
      expect((await call(`/${c.id}`, headers)).status, key).toBe(403);
      expect((await call('', headers)).status, key).toBe(403);
    }
  });

  it('an owner makes one, changes its hours, tries it, starts, pauses, resumes and ends it', async () => {
    const made = await call('', owner.headers, 'POST', body);
    expect(made.status).toBe(201);
    const { id, key } = (await made.json()) as { id: string; key: string };
    const phones = ['+919811111101', '+919811111102'];
    await importCampaignList(t(), {
      key,
      phones,
      dryRun: false,
    });
    const read = async () => {
      const res = await call(`/${id}`, owner.headers);
      expect(res.headers.get('cache-control')).toBe('no-store');
      const text = await res.text();
      for (const phone of phones) expect(text).not.toContain(phone.slice(3));
      return CampaignDetailDto.parse(JSON.parse(text));
    };
    const press = async (action: string) => {
      const res = await call(`/${id}/${action}`, owner.headers, 'POST', { version: (await read()).version });
      expect(res.status, action).toBe(200);
      return (await read()).status;
    };
    const pace = { batchSize: 60, windowFromHour: 11, windowToHour: 17, skipDates: ['2027-01-26'] };
    const edited = await call(`/${id}`, owner.headers, 'PATCH', { version: (await read()).version, ...pace });
    expect(edited.status).toBe(200);
    expect(await read()).toMatchObject({ ...pace, status: 'ready', startProblems: [] });
    expect((await call(`/${id}/test`, owner.headers, 'POST', { language: 'hi' })).status).toBe(200);
    expect(await ctx.db.select().from(s.notificationOutbox)).toHaveLength(1);
    expect(await press('start')).toBe('sending');
    expect(await press('pause')).toBe('paused');
    expect(await press('resume')).toBe('sending');
    expect(await press('stop')).toBe('stopped');
    const stale = await call(`/${id}/start`, owner.headers, 'POST', { version: 1 });
    expect(stale.status).toBe(409);

    const list = CampaignListDto.parse(await (await call('', owner.headers)).json());
    expect(list.items.map((i) => i.key)).toEqual([key]);
    expect(list.templates.find((x) => x.key === INVITE)?.status).toEqual({ en: 'approved', hi: 'approved' });
    expect(list.defaults).toEqual({ batchSize: 150, windowFromHour: 10, windowToHour: 19 });
  });

  it('refuses what does not fit before the database sees it', async () => {
    const bad = async (over: object) => (await call('', owner.headers, 'POST', { ...body, ...over })).status;
    expect(await bad({ batchSize: 251 })).toBe(400);
    expect(await bad({ skipDates: ['2026-02-30'] })).toBe(400);
    expect(await bad({ phones: ['+919811111101'] })).toBe(400);
    expect(await bad({ template: 'order.confirmed' })).toBe(422);
    expect((await call('/not-an-id', owner.headers)).status).toBe(400);
    expect((await call(`/${randomUUID()}`, owner.headers)).status).toBe(404);
    expect((await call(`/${randomUUID()}/fly`, owner.headers, 'POST', { version: 1 })).status).toBe(400);
  });

  it('visits, sign-ups and mechanic applications come from the Links report by the tags of the button', async () => {
    const c = await sending(1);
    await ctx.db.update(s.waCampaigns).set({ startedAt: new Date(Date.now() - 3_600_000) });
    const tags = { Source: 'whatsapp', Medium: 'message', Campaign: 'mechanic-invite' };
    const props = (prefix: string, more: object = {}) =>
      JSON.stringify({
        ...Object.fromEntries(Object.entries(tags).map(([k, v]) => [prefix + k, v])),
        ...more,
      });
    const event = (name: string, anonymous: string, json: string) =>
      ctx.db.execute(sql`
        insert into events (id, source, event, anonymous_id, session_id, props)
        values (${randomUUID()}::uuid, 'web', ${name}, ${anonymous}, ${anonymous}, ${json}::jsonb)`);
    await event('page_view', 'a', props('utm'));
    await event('page_view', 'b', props('utm'));
    await event('auth_signup_completed', 'a', props('ft'));
    await event(
      'page_view',
      'c',
      JSON.stringify({ utmSource: 'poster', utmMedium: 'qr', utmCampaign: 'oil' }),
    );
    const res = CampaignResultsDto.parse(await (await call('/results', owner.headers)).json());
    expect(res.items).toEqual([
      { id: c.id, visits: 2, visitors: 2, signUps: 1, mechanicApplications: 0, orders: 0 },
    ]);
  });
});
