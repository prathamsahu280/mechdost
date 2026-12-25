/**
 * WhatsApp campaigns end to end without Meta (founder 2026-12-25; spec 10 "Campaigns"): the worker's sweep queues a batch, the real
 * dispatcher sends it through a fake adapter, Meta's receipts and account news come in through the real signed webhook, and the admin
 * routes answer owners only. Nothing leaves this machine.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, sql, TEST_KEYRING } from '@mechdost/db/testing';
import { NO_DAILY_LIMIT } from '@mechdost/shared/whatsapp-campaign';
import {
  buildCustomerList,
  configureNumberIndex,
  type CampaignHealth,
  createCampaign,
  ensureUser,
  enqueueNotification,
  grantRole,
  importCampaignList,
  marketingOptedOut,
  moveCampaign,
  runCampaignSweep,
  saveWhatsAppTemplateStatuses,
  setNoticePreferences,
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
import { campaignHealth, pictureReady } from '../src/notify/wa-campaigns';
import { optReplyText } from '../src/notify/wa-optout';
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
    staffUserId: owner.id,
    dryRun: false,
  });
  await tested(c.id);
  await moveCampaign(t(), {
    id: c.id,
    action: 'start',
    version: (await campaign(c.id)).version,
    staffUserId: owner.id,
    now: at('09:30'),
  });
  await sweep(at('10:00'));
  // The batch is spread over the hour of the test's clock; the database claims by its own.
  await ctx.db.update(s.notificationOutbox).set({ nextAttemptAt: new Date(Date.now() - 1_000) });
  return { ...c, phones };
}
/** The owner had the message on their own phone days ago. */
async function tested(id: string) {
  await ctx.db.update(s.waCampaigns).set({ tests: 1 }).where(eq(s.waCampaigns.id, id));
  await ctx.db.insert(s.notificationOutbox).values({
    channel: 'whatsapp',
    templateKey: INVITE,
    locale: 'hi',
    dedupeKey: `campaign_test:${id}:1`,
    payload: {},
    status: 'sent',
    sentAt: new Date('2026-12-20T10:00:00+05:30'),
  });
}
/** What Meta says about our number; null = it does not answer. */
let meta: CampaignHealth | null = null;
const ready = { quality: 0, tierLimit: NO_DAILY_LIMIT };
let pictureThere = true;
/** Everything the code would have sent into the world. Nothing leaves this machine: the global `fetch` is this list. */
const world: { url: string; body: string }[] = [];
const replies = () =>
  world.flatMap(({ body }) => {
    const m = JSON.parse(body === '' ? '{}' : body) as { to?: string; text?: { body?: string } };
    return m.text?.body ? [{ to: m.to, body: m.text.body }] : [];
  });
/** The messages to people on a list, without the owners' own tests. */
const queuedRows = async () =>
  (await ctx.db.select().from(s.notificationOutbox)).filter((r) => !r.dedupeKey.startsWith('campaign_test:'));
/** The next try is due, whatever the back-off said. */
const due = () => ctx.db.update(s.notificationOutbox).set({ nextAttemptAt: new Date(Date.now() - 1_000) });
const sweep = (now: Date) => runCampaignSweep(t(), { now, health: () => Promise.resolve(meta) });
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
/** A text message of this person, as Meta delivers it. */
const typed = (phone: string, body: string) =>
  news('messages', {
    messages: [
      {
        id: `wamid.${randomUUID()}`,
        from: phone.slice(1),
        timestamp: String(Math.floor(Date.now() / 1000)),
        type: 'text',
        text: { body },
      },
    ],
  });
const news = (field: string, value: unknown, time = 1_798_000_000) => ({
  object: 'whatsapp_business_account',
  entry: [{ id: '102290129340398', time, changes: [{ field, value }] }],
});

beforeAll(async () => {
  // The invite is refused from 6 January 2027 on, and the sender and the routes read the clock themselves: these tests live before it.
  vi.useFakeTimers({ toFake: ['Date'], now: at('10:05') });
  ctx = await buildApp({
    campaigns: { health: () => Promise.resolve(meta), pictureReady: () => Promise.resolve(pictureThere) },
    env: {
      WHATSAPP_ENABLED: 'on',
      WHATSAPP_PHONE_NUMBER_ID: '123456789012345',
      WHATSAPP_ACCESS_TOKEN: 'EAAG-test-token-123456',
      WHATSAPP_APP_SECRET: SECRET,
      WHATSAPP_VERIFY_TOKEN: 'verify-token-0123456789',
    },
  });
  owner = await staff('super_admin');
  // The offer both launch messages promise, running as on the live site (migration 0181 adds it switched off).
  await ctx.db
    .update(s.coupons)
    .set({
      active: true,
      pausedReason: null,
      cityId: null,
      startsAt: new Date('2026-12-25T16:15:00+05:30'),
      endsAt: new Date('2027-01-05T23:59:59+05:30'),
    })
    .where(eq(s.coupons.code, 'FIRSTORDER'));
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
beforeEach(async () => {
  vi.setSystemTime(at('10:05'));
  meta = ready;
  pictureThere = true;
  world.length = 0;
  vi.stubGlobal('fetch', (url: string | URL | Request, init?: RequestInit) => {
    const href = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
    world.push({ url: href, body: typeof init?.body === 'string' ? init.body : '' });
    return Promise.resolve(Response.json({ messages: [{ id: `wamid.OUT${String(world.length)}` }] }));
  });
  await ctx.db.execute(
    sql`truncate wa_campaign_events, wa_campaign_reached, wa_campaign_recipients, wa_campaigns`,
  );
  for (const table of ['notification_outbox', 'whatsapp_optouts', 'notifications', 'webhook_events'])
    await ctx.db.execute(sql`delete from ${sql.raw(table)}`);
  await saveWhatsAppTemplateStatuses(t(), {
    [INVITE]: { en: 'approved', hi: 'approved' },
    'offer.launch': { en: 'approved', hi: 'approved' },
    'offer.launch_parts': { hi: 'approved' },
  });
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

  /** The real sender, with Meta answering this to every message. */
  const meta5xx = (status: number, code: number | null) => {
    const posts: string[] = [];
    const adapter = createWhatsAppAdapter(
      { phoneNumberId: '1', accessToken: 'x', apiVersion: 'v23.0' },
      {
        fetchImpl: ((_: string, init: RequestInit) => {
          posts.push((JSON.parse(init.body as string) as { to: string }).to);
          return Promise.resolve(Response.json(code === null ? {} : { error: { code } }, { status }));
        }) as unknown as typeof fetch,
      },
    );
    return { posts, adapter };
  };

  // Whatever the body says, a 5xx may come after Meta took the message (review 2026-12-25).
  it.each([
    [500, 99, 'sending'],
    [500, -1, 'sending'],
    [500, 100, 'paused'],
    [503, 4, 'paused'],
  ] as const)(
    'HTTP %i with code %i: that person is never written to again, not after Resume either',
    async (status, code, state) => {
      const c = await sending(3);
      const down = meta5xx(status, code);
      await dispatch(down.adapter);
      await due();
      await dispatch(down.adapter);
      expect(new Set(down.posts).size).toBe(down.posts.length);
      expect((await campaign(c.id)).status).toBe(state);
      expect(down.posts).toHaveLength(state === 'paused' ? 1 : 3);
      if (state !== 'paused') return;
      await moveCampaign(t(), {
        id: c.id,
        action: 'resume',
        version: (await campaign(c.id)).version,
        staffUserId: owner.id,
        now: at('11:05'),
      });
      await sweep(at('11:06'));
      await due();
      const up = fakeAdapter();
      await dispatch(up.adapter, at('11:07'));
      expect(up.sent.map((r) => r.recipient?.slice(1)).sort()).toEqual(
        c.phones
          .map((p) => p.slice(1))
          .filter((p) => p !== down.posts[0])
          .sort(),
      );
      const [lost] = await ctx.db
        .select({ status: s.waCampaignRecipients.status, reason: s.waCampaignRecipients.reason })
        .from(s.waCampaignRecipients)
        .where(eq(s.waCampaignRecipients.phone, `+${down.posts[0] ?? ''}`));
      expect(lost).toEqual({ status: 'failed', reason: 'send_unknown' });
    },
  );

  it('HTTP 429 without a code: one post, then the campaign pauses, and nobody is lost', async () => {
    const c = await sending(5);
    const busy = meta5xx(429, null);
    await dispatch(busy.adapter);
    await due();
    await dispatch(busy.adapter);
    expect(busy.posts).toHaveLength(1);
    expect(await campaign(c.id)).toMatchObject({ status: 'paused', reason: 'meta_rate_limit' });
    expect(await statuses(c.id)).toEqual({ pending: 5 });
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

  it('a plain refusal "not now" is tried again like any message', async () => {
    const c = await sending(1);
    const fake = fakeAdapter((_, nth) => (nth === 1 ? new ChannelError('retry', 'meta_131056') : 'ok'));
    await dispatch(fake.adapter);
    await due();
    await dispatch(fake.adapter);
    expect(fake.sent).toHaveLength(2);
    await sweep(at('10:06'));
    expect(await statuses(c.id)).toEqual({ sent: 1 });
  });

  /** Review 2026-12-25, blocker: Meta may have taken the message while its gateway answers with an error page. */
  it.each([
    ['502 with a page of HTML', () => new Response('<html>Bad Gateway</html>', { status: 502 })],
    ['504 with nothing', () => new Response('', { status: 504 })],
    ['500 with code 1', () => Response.json({ error: { code: 1, message: 'x' } }, { status: 500 })],
    ['500 with code 131000', () => Response.json({ error: { code: 131_000 } }, { status: 500 })],
    ['200 without an id', () => Response.json({})],
  ])('%s: one post for one person, also after a pause and a resume', async (_, answer) => {
    const c = await sending(1);
    const posts: string[] = [];
    const real = createWhatsAppAdapter(
      { phoneNumberId: '1', accessToken: 'x', apiVersion: 'v23.0' },
      {
        fetchImpl: ((_url: string, init: RequestInit) => {
          posts.push(init.body as string);
          return Promise.resolve(answer());
        }) as unknown as typeof fetch,
      },
    );
    await dispatch(real);
    await due();
    await dispatch(real);
    expect(posts).toHaveLength(1);
    await moveCampaign(t(), { id: c.id, action: 'pause', staffUserId: owner.id, now: at('10:20') });
    const { version } = await campaign(c.id);
    await moveCampaign(t(), { id: c.id, action: 'resume', version, staffUserId: owner.id, now: at('11:20') });
    await sweep(at('11:21'));
    await due();
    await dispatch(real, at('11:25'));
    expect(posts).toHaveLength(1);
    const detail = await ctx.app.request(`/v1/admin/campaigns/${c.id}`, { headers: owner.headers });
    expect(CampaignDetailDto.parse(await detail.json()).failures).toEqual([
      { reason: 'send_unknown', count: 1 },
    ]);
  });

  it('a sender that died with the message, and then no key for the opt-out list: still one post at most', async () => {
    await sending(1);
    await ctx.db.update(s.notificationOutbox).set({ lastError: 'lease_expired', attempts: 1 });
    const fake = fakeAdapter();
    configureNumberIndex(null, () => undefined);
    try {
      await dispatch(fake.adapter);
    } finally {
      configureNumberIndex(TEST_KEYRING);
    }
    await due();
    await dispatch(fake.adapter);
    expect(fake.sent).toHaveLength(0);
    expect((await queuedRows())[0]).toMatchObject({ status: 'failed', lastError: 'send_unknown' });
  });

  it('a STOP while the sender already holds the row: that person gets nothing', async () => {
    const c = await sending(2);
    const [first, second] = c.phones;
    const fake = fakeAdapter();
    // Both rows are claimed in one go. While the first is on its way to Meta, the second person writes STOP.
    const during: ChannelAdapter = {
      channel: 'whatsapp',
      send: async (row) => {
        const other = row.recipient === first ? second! : first!;
        if (fake.sent.length === 0) expect((await hook(typed(other, 'स्टॉप'))).status).toBe(200);
        return fake.adapter.send(row);
      },
    };
    await dispatch(during);
    expect(fake.sent).toHaveLength(1);
    await sweep(at('10:06'));
    expect(await statuses(c.id)).toEqual({ sent: 1, opted_out: 1 });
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

  // The whole way: the list, the batch, the queue's row as it is, the real sender. A row the sender refuses would pause the campaign.
  it.each([
    ['offer.launch', { en: 'offers/launch-en.png', hi: 'offers/launch-hi.png' }],
    ['offer.launch_parts', { en: 'offers/launch-parts-hi.png', hi: 'offers/launch-parts-hi.png' }],
  ] as const)(
    '%s reaches customers with its own picture, in a language it has',
    async (template, pictures) => {
      const readers = [await staff(null), await staff(null)] as const;
      await ctx.db.update(s.users).set({ language: 'hi' }).where(eq(s.users.id, readers[1].id));
      for (const { id } of readers) await setNoticePreferences(t(), id, { promotions: true }, 'v1', 'prompt');
      const c = await createCampaign(t(), {
        input: { ...body, template, audience: 'consenting_customers', consentBasis: 'marketing_consent' },
        staffUserId: owner.id,
      });
      await buildCustomerList(t(), { id: c.id, version: c.version, staffUserId: owner.id });
      await tested(c.id);
      const { version } = await campaign(c.id);
      await moveCampaign(t(), {
        id: c.id,
        action: 'start',
        version,
        staffUserId: owner.id,
        now: at('09:30'),
      });
      await sweep(at('10:00'));
      const sent = new Map<string | null, string>();
      for (const { recipientUserId, recipient, templateKey, locale, payload } of await queuedRows())
        sent.set(
          recipientUserId,
          await post({
            recipient,
            templateKey,
            locale: locale === 'hi' ? 'hi' : 'en',
            payload: payload as OutboxRow['payload'],
          }),
        );
      expect(sent.get(readers[0].id)).toContain(`"https://mechdost.com/wa/${pictures.en}"`);
      expect(sent.get(readers[1].id)).toContain(`"https://mechdost.com/wa/${pictures.hi}"`);
    },
  );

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

  /** What the support bridge and the assistant will find: the messages handed on as ordinary ones. */
  const handedOn = async () =>
    (await ctx.db.select().from(s.webhookEvents)).filter((e) => e.type === 'message').length;

  it('a complaint that begins like a stop ends the offers AND is handed on, so somebody answers it (second review)', async () => {
    const { phones } = await sending(4);
    const words = ['stop, galat part bheja', 'band gaadi ka kya karu', 'nahi chahiye', 'STOP'];
    for (const [i, text] of words.entries()) {
      const delivery = typed(phones[i]!, text);
      expect((await hook(delivery)).status).toBe(200);
      expect(await marketingOptedOut(t(), phones[i]!), text).toBe(true);
      // Meta delivers it again: nothing twice.
      await hook(delivery);
    }
    // The plain STOP has said everything; the other three are messages too.
    expect(await handedOn()).toBe(3);
    expect(replies().filter((r) => r.body.includes('ऑफ़र चालू करो'))).toHaveLength(4);
  });

  it('the same words from somebody no campaign wrote to are about their order', async () => {
    const stranger = '+919700000001';
    for (const text of ['mat bhejo', 'ruko', 'nahi chahiye', 'stop, galat part bheja'])
      await hook(typed(stranger, text));
    expect(await marketingOptedOut(t(), stranger)).toBe(false);
    expect(await handedOn()).toBe(4);
  });

  it('START OFFERS is the way back, also without an account; an older one does not undo a later STOP', async () => {
    const stranger = '+919700000002';
    await hook(typed(stranger, 'STOP'));
    expect(await marketingOptedOut(t(), stranger)).toBe(true);
    const early = typed(stranger, 'start offers');
    const [message] = (early.entry[0]!.changes[0]!.value as { messages: { timestamp: string }[] }).messages;
    message!.timestamp = String(Number(message!.timestamp) - 600);
    await hook(early);
    expect(await marketingOptedOut(t(), stranger)).toBe(true);
    // And nobody is told that offers are on.
    expect(replies()).toHaveLength(1);
    await hook(typed(stranger, 'START NOTIFICATIONS'));
    expect(await marketingOptedOut(t(), stranger)).toBe(true);
    await hook(typed(stranger, 'START OFFERS'));
    expect(await marketingOptedOut(t(), stranger)).toBe(false);
    expect(replies().at(-1)?.body).toBe(optReplyText('en', 'offersOn'));
    expect(replies()[0]?.body).toContain('START OFFERS');
    expect(await handedOn()).toBe(0);
  });

  it('whoever may have got the message is answered as its reader', async () => {
    const c = await sending(1);
    await dispatch(fakeAdapter(() => new ChannelError('retry', 'meta_500', 500)).adapter);
    await sweep(at('10:10'));
    expect(await statuses(c.id)).toEqual({ failed: 1 });
    await hook(typed(c.phones[0]!, 'nahi chahiye'));
    expect(await marketingOptedOut(t(), c.phones[0]!)).toBe(true);
    expect(replies().at(-1)?.body).toBe(optReplyText('hi', 'bare'));
  });

  it('nothing of an unsigned delivery is read; a NUL in a signed one costs nothing', async () => {
    for (const signature of [undefined, 'sha256=short', `sha1=${'0'.repeat(64)}`]) {
      let read = 0;
      const res = await ctx.app.request('/webhooks/whatsapp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': '2000000',
          ...(signature ? { 'x-hub-signature-256': signature } : {}),
        },
        body: new ReadableStream(
          {
            pull: (out) => {
              read += 1;
              out.enqueue(new Uint8Array(1_000));
            },
          },
          { highWaterMark: 0 },
        ),
        duplex: 'half',
      } as RequestInit);
      expect(res.status).toBe(401);
      expect(read).toBe(0);
    }
    const stranger = '+919700000003';
    const nul = String.fromCharCode(0);
    expect((await hook(typed(stranger, `kal ${nul}milega?`))).status).toBe(200);
    expect(await handedOn()).toBe(1);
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

  it('a delivery of more than 1 MB is read (Meta: up to 3 MB), and the STOP at its end counts; the signature still decides', async () => {
    const { phones } = await sending(1);
    const receipts = Array.from({ length: 900 }, (_, i) => ({
      id: `wamid.${'x'.repeat(200)}${String(i)}`,
      status: 'delivered',
      timestamp: '1798000000',
      note: 'y'.repeat(1_300),
    }));
    const stop = typed(phones[0]!, 'STOP').entry[0]!.changes[0]!.value as { messages: unknown[] };
    const large = news('messages', { statuses: receipts, messages: stop.messages });
    expect(JSON.stringify(large).length).toBeGreaterThan(1024 * 1024);
    const unsigned = await ctx.app.request('/webhooks/whatsapp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${'0'.repeat(64)}` },
      body: JSON.stringify(large),
    });
    expect(unsigned.status).toBe(401);
    expect(await marketingOptedOut(t(), phones[0]!)).toBe(false);
    expect((await hook(large)).status).toBe(200);
    expect(await marketingOptedOut(t(), phones[0]!)).toBe(true);
    // Past Meta's own limit it is not Meta.
    expect((await hook(news('messages', { statuses: [{ note: 'z'.repeat(3 * 1024 * 1024) }] }))).status).toBe(
      413,
    );
  });

  it('answers a STOP in the language of the message, and takes any short "stop …" for one there', async () => {
    const c = await sending(4);
    const fake = fakeAdapter();
    await dispatch(fake.adapter);
    const [a, b, d, e] = c.phones;
    for (const [phone, text] of [
      [a, 'STOP'],
      [b, 'stop, galat part bheja'],
      [d, 'मैसेज मत भेजो'],
    ] as const) {
      await hook(typed(phone!, text));
      expect(await marketingOptedOut(t(), phone!), text).toBe(true);
      // The invite was in Hindi, so is the answer.
      expect(replies().at(-1), text).toEqual({ to: phone!.slice(1), body: optReplyText('hi', 'bare') });
    }
    // An ordinary question of somebody on the list is a question.
    const said = replies().length;
    await hook(typed(e!, 'kaise judna hai'));
    expect(await marketingOptedOut(t(), e!)).toBe(false);
    expect(replies()).toHaveLength(said);
    // And "stop, galat part bheja" of somebody no campaign wrote to goes to the team, not to the list of stops.
    await hook(typed('+919812345670', 'stop, galat part bheja'));
    expect(await marketingOptedOut(t(), '+919812345670')).toBe(false);
  });

  it('a restriction with empty fields beside it is still a restriction; news nobody can read is said in the log', async () => {
    const c = await sending(2);
    await hook(news('account_update', { event: 'ACCOUNT_RESTRICTION', ban_info: null, current_limit: null }));
    expect(await campaign(c.id)).toMatchObject({ status: 'paused', reason: 'account_restricted' });
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    await hook(news('account_update', { event: { name: 'x' }, phone: '919812345670' }));
    setLogSink(() => undefined);
    const [unread] = lines.filter((l) => l.includes('wa_news_unread'));
    expect(JSON.parse(unread!)).toMatchObject({ field: 'account_update', unread: 'event' });
    expect(unread).not.toContain('9812345670');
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
  const NEW = 'whatsapp_business_manager_messaging_limit';
  const OLD = 'messaging_limit_tier';
  /** Meta with these fields; a field that is not there is not in the answer, `null` = that request fails. */
  const number = (fields: Record<string, string | null>) => {
    const urls: string[] = [];
    const fetchImpl = ((url: string) => {
      urls.push(url);
      const asked = new URL(url).searchParams.get('fields')!.split(',');
      if (asked.some((f) => fields[f] === null)) return Promise.resolve(new Response('', { status: 500 }));
      return Promise.resolve(
        Response.json(Object.fromEntries(asked.flatMap((f) => (fields[f] ? [[f, fields[f]]] : [])))),
      );
    }) as unknown as typeof fetch;
    return {
      urls,
      ask: campaignHealth({ phoneNumberId: '1', accessToken: 'x', apiVersion: 'v23.0' }, fetchImpl),
    };
  };
  const GOOD = { quality_rating: 'GREEN', status: 'CONNECTED', [NEW]: 'TIER_250' };

  it('asks for the rating and the limit apart, the new name of the limit first, at most every five minutes', async () => {
    const n = number(GOOD);
    expect(await n.ask()).toEqual({ quality: 0, tierLimit: 250 });
    expect(n.urls.map((u) => new URL(u).searchParams.get('fields')).sort()).toEqual([
      'quality_rating,status',
      NEW,
    ]);
    await n.ask();
    expect(n.urls).toHaveLength(2);
    vi.setSystemTime(at('10:11'));
    await n.ask();
    expect(n.urls).toHaveLength(4);
  });

  it('falls back to the old name, and knows "no limit"', async () => {
    const old = number({ ...GOOD, [NEW]: '', [OLD]: 'TIER_2K', quality_rating: 'YELLOW' });
    expect(await old.ask()).toEqual({ quality: 1, tierLimit: 2_000 });
    expect(await number({ ...GOOD, [NEW]: 'TIER_UNLIMITED' }).ask()).toEqual({
      quality: 0,
      tierLimit: NO_DAILY_LIMIT,
    });
    expect(await number({ ...GOOD, quality_rating: 'UNKNOWN', status: 'FLAGGED' }).ask()).toMatchObject({
      quality: 2,
    });
  });

  it('no answer to either of the two is no answer at all, and is asked again at once', async () => {
    const answers: Record<string, string | null>[] = [
      { quality_rating: null },
      { [NEW]: null, [OLD]: null },
      { [NEW]: 'TIER_OF_TOMORROW', [OLD]: '' },
    ];
    for (const broken of answers) {
      const n = number({ ...GOOD, ...broken });
      expect(await n.ask()).toBeNull();
      const asked = n.urls.length;
      expect(await n.ask()).toBeNull();
      expect(n.urls.length).toBe(asked * 2);
    }
  });

  it('while Meta does not answer no batch starts, and the owner sees why', async () => {
    const c = await createCampaign(t(), { input: body, staffUserId: owner.id });
    await importCampaignList(t(), {
      key: c.key,
      phones: ['+919811111301', '+919811111302'],
      staffUserId: owner.id,
      dryRun: false,
    });
    await tested(c.id);
    const { version } = await campaign(c.id);
    await moveCampaign(t(), { id: c.id, action: 'start', version, staffUserId: owner.id, now: at('09:30') });
    meta = null;
    await sweep(at('10:00'));
    expect(await queuedRows()).toHaveLength(0);
    const read = async () => {
      const res = await ctx.app.request(`/v1/admin/campaigns/${c.id}`, { headers: owner.headers });
      return CampaignDetailDto.parse(await res.json());
    };
    expect(await read()).toMatchObject({
      status: 'sending',
      held: 'meta_silent',
      plan: { dailyLimit: null },
    });
    meta = { quality: 0, tierLimit: 250 };
    await sweep(at('10:01'));
    expect(await queuedRows()).toHaveLength(2);
    expect(await read()).toMatchObject({ held: null, plan: { dailyLimit: 250, perDay: 175 } });
  });
});

describe('the picture, before a campaign starts', () => {
  const ask = async (url: string, answer: () => Response | Promise<Response>) => {
    const asked: { url: string; method: string | undefined; redirect: string | undefined }[] = [];
    const ok = await pictureReady(url, ((u: string, init: RequestInit) => {
      asked.push({ url: u, method: init.method, redirect: init.redirect });
      return Promise.resolve(answer());
    }) as unknown as typeof fetch);
    return { ok, asked };
  };
  const PICTURE = 'https://mechdost.com/wa/outreach/mechanic-invite-hi.png';
  const image =
    (type: string, status = 200) =>
    () =>
      new Response(null, { status, headers: { 'content-type': type } });

  it('is there when our own site answers 200 with a picture; asked with HEAD, no redirect followed', async () => {
    expect(await ask(PICTURE, image('image/png'))).toEqual({
      ok: true,
      asked: [{ url: PICTURE, method: 'HEAD', redirect: 'error' }],
    });
    expect((await ask(PICTURE, image('text/html'))).ok).toBe(false);
    expect((await ask(PICTURE, image('image/png', 404))).ok).toBe(false);
    expect((await ask(PICTURE, () => Promise.reject(new Error('down')))).ok).toBe(false);
  });

  it('no other host is ever asked', async () => {
    for (const url of [
      'http://mechdost.com/a.png',
      'https://mechdost.com.evil.example/a.png',
      'https://169.254.169.254/a.png',
    ])
      expect(await ask(url, image('image/png')), url).toEqual({ ok: false, asked: [] });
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
      staffUserId: owner.id,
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
      const free = action === 'pause' || action === 'stop';
      const seen = free ? {} : { version: (await read()).version };
      const res = await call(`/${id}/${action}`, owner.headers, 'POST', seen);
      expect(res.status, action).toBe(200);
      return (await read()).status;
    };
    const refused = async (action: string, json: object) => {
      const res = await call(`/${id}/${action}`, owner.headers, 'POST', json);
      expect(res.status, action).toBe(422);
      return ((await res.json()) as { error: { code: string } }).error.code;
    };
    const pace = { batchSize: 60, windowFromHour: 11, windowToHour: 17, skipDates: ['2027-01-26'] };
    const edited = await call(`/${id}`, owner.headers, 'PATCH', { version: (await read()).version, ...pace });
    expect(edited.status).toBe(200);
    expect(await read()).toMatchObject({ ...pace, status: 'ready', startProblems: ['not_tested'] });
    expect(await refused('start', { version: (await read()).version })).toBe('CAMPAIGN_NOT_TESTED');
    expect((await call(`/${id}/test`, owner.headers, 'POST', { language: 'hi' })).status).toBe(200);
    expect(await ctx.db.select().from(s.notificationOutbox)).toHaveLength(1);
    await due();
    await dispatch(fakeAdapter().adapter);
    expect(await read()).toMatchObject({ startProblems: [] });
    // The picture has to be on the site, and the version is needed for everything but Pause and End.
    pictureThere = false;
    expect(await refused('start', { version: (await read()).version })).toBe('CAMPAIGN_PICTURE');
    pictureThere = true;
    expect(await refused('start', {})).toBe('CAMPAIGN_VERSION');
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
