/**
 * WhatsApp campaigns in batches (founder 2026-12-25; spec 10 "Campaigns"; migration 0183): the list, the batches by the clock, every
 * automatic pause, STOP, and the deletion of the numbers. Every instant is explicit. What Meta answers is written into the outbox by
 * hand here; the dispatcher with its fake adapter is `apps/api/test/wa-campaigns.test.ts`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import type { CampaignCreate } from '@mechdost/shared/admin-campaigns-api';
import { NO_DAILY_LIMIT } from '@mechdost/shared/whatsapp-campaign';
import {
  applyWhatsAppOptMessage,
  buildCustomerList,
  campaignDetail,
  campaignRowVerdict,
  configureNumberIndex,
  createCampaign,
  editCampaign,
  grantRole,
  haltCampaignForCode,
  importCampaignList,
  lastCampaignMessage,
  listCampaigns,
  marketingOptedOut,
  moveCampaign,
  onMetaTemplateStatus,
  opsWhatsAppRecipients24h,
  pauseAllCampaigns,
  purgeCampaignLists,
  queueCampaignTest,
  queueWhatsApp,
  runCampaignSweep,
  saveOperationalSetting,
  saveWhatsAppTemplateStatuses,
  setNoticePreferences,
  stopIdleCampaigns,
  stopMarketingFromMeta,
  syncRbacCatalogue,
  type CampaignHealth,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, TEST_KEYRING, type TestDb } from '../src/testing';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let owner = '';
const t = () => db as unknown as Tx;

const INVITE = 'outreach.mechanic_invite';
const at = (time: string, day = '2026-12-28') => new Date(`${day}T${time}:00+05:30`);
const GREEN: CampaignHealth = { quality: 0, tierLimit: NO_DAILY_LIMIT };
const sweep = (now: Date, health: CampaignHealth | null = GREEN) =>
  runCampaignSweep(t(), { now, health: () => Promise.resolve(health) });

let n = 0;
const phones = (count: number, from: number) =>
  Array.from({ length: count }, (_, i) => `+9198${String(10_000_000 + from + i)}`);

const approve = (status: { en?: string; hi?: string } = {}) =>
  saveWhatsAppTemplateStatuses(t(), {
    [INVITE]: { en: 'approved', hi: 'approved', ...status },
    'offer.launch': { en: 'approved', hi: 'approved' },
    'offer.launch_parts': { hi: 'approved' },
    'quote.message': { en: 'approved' },
  });

async function person(opts: { phone?: string; language?: 'en' | 'hi'; offers?: boolean } = {}) {
  n += 1;
  const phone = opts.phone ?? `+9196${String(10_000_000 + n)}`;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `camp-${String(n)}`,
      phone,
      phoneVerifiedAt: new Date(),
      language: opts.language ?? 'en',
    })
    .returning();
  if (opts.offers) await setNoticePreferences(t(), u!.id, { promotions: true }, 'v1', 'prompt');
  return { userId: u!.id, phone };
}

const input = (over: Partial<CampaignCreate> = {}): CampaignCreate => ({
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
  ...over,
});
const create = (over: Partial<CampaignCreate> = {}) =>
  createCampaign(t(), { input: input(over), staffUserId: owner });
const importList = (key: string, list: string[], dryRun = false) =>
  importCampaignList(t(), { key, phones: list, staffUserId: owner, dryRun });
const campaign = async (id: string) =>
  (await db.select().from(s.waCampaigns).where(eq(s.waCampaigns.id, id)))[0]!;
const act = async (id: string, action: 'start' | 'pause' | 'resume' | 'stop', now = at('09:30')) =>
  moveCampaign(t(), { id, action, version: (await campaign(id)).version, staffUserId: owner, now });
/** The launch offer, for customers: English and Hindi under one picture, Hindi only under the other. */
const forCustomers = async (template: 'offer.launch' | 'offer.launch_parts' = 'offer.launch') => {
  const c = await create({
    template,
    audience: 'consenting_customers',
    consentBasis: 'marketing_consent',
    language: template === 'offer.launch' ? 'en' : 'hi',
  });
  return { ...c, version: (await campaign(c.id)).version };
};
/** A started campaign with `count` new numbers. */
async function started(count: number, over: Partial<CampaignCreate> = {}) {
  const c = await create(over);
  await importList(c.key, phones(count, 1_000 * (n += 1)));
  await tested(c.id);
  await act(c.id, 'start');
  return c;
}
/** An owner sent the message to themselves, days ago, and WhatsApp took it. */
async function tested(id: string) {
  await db.update(s.waCampaigns).set({ tests: 1 }).where(eq(s.waCampaigns.id, id));
  await db.insert(s.notificationOutbox).values({
    channel: 'whatsapp',
    templateKey: INVITE,
    locale: 'hi',
    dedupeKey: `campaign_test:${id}:1`,
    payload: {},
    status: 'sent',
    sentAt: at('10:00', '2026-12-20'),
  });
}
const people = (campaignId: string) =>
  db
    .select()
    .from(s.waCampaignRecipients)
    .where(eq(s.waCampaignRecipients.campaignId, campaignId))
    .orderBy(s.waCampaignRecipients.id);
const byStatus = async (campaignId: string) => {
  const out: Record<string, number> = {};
  for (const r of await people(campaignId)) out[r.status] = (out[r.status] ?? 0) + 1;
  return out;
};
/** The messages to people on a list; the owners' own tests stand apart. */
const outbox = () =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(sql`${s.notificationOutbox.dedupeKey} not like 'campaign_test:%'`)
    .orderBy(s.notificationOutbox.nextAttemptAt);
const waiting = async () => (await outbox()).filter((r) => r.status === 'pending');
/** Meta took and delivered these messages (all that wait, or the first `count`). */
async function deliver(count?: number, when = at('10:30')) {
  for (const r of (await waiting()).slice(0, count))
    await db
      .update(s.notificationOutbox)
      .set({ status: 'sent', sentAt: when, deliveredAt: when, providerId: `wamid.${r.id}`, attempts: 1 })
      .where(eq(s.notificationOutbox.id, r.id));
}
async function fail(count: number, code: string) {
  for (const r of (await waiting()).slice(0, count))
    await db
      .update(s.notificationOutbox)
      .set({ status: 'failed', lastError: code, attempts: 1 })
      .where(eq(s.notificationOutbox.id, r.id));
}
const events = async (name: string) =>
  (
    (await db.execute(
      sql`select props from events where event = ${name} order by occurred_at, id`,
    )) as unknown as { rows: { props: Record<string, unknown> }[] }
  ).rows.map((r) => r.props);
const history = async (id: string) =>
  (
    await db
      .select()
      .from(s.waCampaignEvents)
      .where(eq(s.waCampaignEvents.campaignId, id))
      .orderBy(s.waCampaignEvents.createdAt, s.waCampaignEvents.id)
  ).map((e) => [e.kind, e.toStatus, e.reason, e.code].filter((x) => x !== null).join(' '));
const setting = (
  key:
    | 'notifications.campaign_failed_pause_percent'
    | 'notifications.campaign_stopped_pause_percent'
    | 'notifications.campaign_list_keep_days',
  value: number,
) => saveOperationalSetting(t(), { key, cityId: null, value, expectedVersion: null, staffUserId: owner });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  owner = (await person()).userId;
  await grantRole(t(), { userId: owner, role: 'super_admin', grantedBy: null });
  await db
    .insert(s.notificationTemplates)
    .values({ key: 'quote.message', channel: 'whatsapp', locale: 'en', body: 'x {{1}}', enabled: true });
  // The offer both launch messages promise, running as on the live site (migration 0181 adds it switched off).
  await db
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
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  configureNumberIndex(TEST_KEYRING);
  await db.execute(
    sql`truncate wa_campaign_events, wa_campaign_recipients, wa_campaign_reached, wa_campaigns`,
  );
  for (const table of ['notification_outbox', 'whatsapp_optouts', 'notifications', 'webhook_events'])
    await db.execute(sql`delete from ${sql.raw(table)}`);
  await db.execute(sql`delete from settings where key like 'notifications.%'`);
  await approve();
});

describe('making a campaign', () => {
  it('gives it a key for the command line, the tags of its button and a first line of history', async () => {
    const c = await create();
    expect(c.key).toBe('mechanic-network-invite-1');
    expect((await create()).key).toBe('mechanic-network-invite-2');
    expect(await campaign(c.id)).toMatchObject({
      status: 'draft',
      createdBy: owner,
      linkSource: 'whatsapp',
      linkMedium: 'message',
      linkCampaign: 'mechanic-invite',
      linkContent: '',
    });
    expect(await history(c.id)).toEqual(['created draft']);
  });

  it('refuses a template that is no campaign, an audience it is not for, and a basis that does not fit', async () => {
    await expect(create({ template: 'order.confirmed' })).rejects.toMatchObject({
      code: 'CAMPAIGN_TEMPLATE',
    });
    await expect(
      create({ audience: 'consenting_customers', consentBasis: 'marketing_consent' }),
    ).rejects.toMatchObject({ code: 'CAMPAIGN_AUDIENCE' });
    await expect(create({ consentBasis: 'marketing_consent' })).rejects.toMatchObject({
      code: 'CAMPAIGN_CONSENT',
    });
    await expect(create({ windowFromHour: 19, windowToHour: 11 })).rejects.toMatchObject({
      code: 'CAMPAIGN_WINDOW',
    });
    // The invite exists in Hindi only.
    await expect(create({ language: 'en' })).rejects.toMatchObject({ code: 'CAMPAIGN_LANGUAGE' });
    await expect(create({ templateValues: { nobody: 'x' } })).rejects.toMatchObject({
      code: 'CAMPAIGN_VALUES',
    });
  });

  it('hours and size can change until it has ended, on the version the person saw', async () => {
    const c = await create();
    const pace = { batchSize: 100, windowFromHour: 11, windowToHour: 18, skipDates: ['2027-01-26'] };
    const saved = await editCampaign(t(), { id: c.id, version: 1, ...pace, staffUserId: owner });
    expect(await campaign(c.id)).toMatchObject(pace);
    await expect(
      editCampaign(t(), { id: c.id, version: 1, ...pace, staffUserId: owner }),
    ).rejects.toMatchObject({ code: 'STALE_CAMPAIGN' });
    await act(c.id, 'stop');
    await expect(
      editCampaign(t(), { id: c.id, version: saved.version + 1, ...pace, staffUserId: owner }),
    ).rejects.toMatchObject({ code: 'CAMPAIGN_ENDED' });
  });
});

describe('the imported list', () => {
  it('leaves out who has an account, who applied, who said stop and who is in a campaign with this message', async () => {
    const list = phones(6, 100);
    await person({ phone: list[0]! });
    await db.insert(s.partnerApplications).values({
      code: 'PA-RPR-2026-7K3QWX',
      kind: 'mechanic',
      name: 'A',
      phone: list[1]!,
      pincode: '492001',
      consentAt: new Date(),
    });
    await applyWhatsAppOptMessage(t(), { phone: list[2]!, message: 'bare_stop' });
    const before = await create();
    await importList(before.key, [list[3]!]);
    const c = await create();
    const counts = {
      added: 2,
      hasAccount: 1,
      hasApplication: 1,
      orderedBefore: 0,
      optedOut: 1,
      elsewhere: 1,
      already: 0,
    };
    // A dry run counts the same and writes nothing.
    expect(await importList(c.key, list, true)).toEqual(counts);
    expect(await people(c.id)).toHaveLength(0);
    expect((await campaign(c.id)).status).toBe('draft');

    expect(await importList(c.key, list)).toEqual(counts);
    const added = await people(c.id);
    expect(added.map((r) => r.phone).sort()).toEqual([list[4], list[5]].sort());
    expect(added.every((r) => r.language === 'hi' && r.userId === null && r.status === 'pending')).toBe(true);
    expect((await campaign(c.id)).status).toBe('ready');
    // The same file again adds nobody.
    expect(await importList(c.key, list)).toMatchObject({ added: 0, already: 2 });
    expect(await people(c.id)).toHaveLength(2);
  });

  it('only counts leave: no number in the answer, the history, the audit log, the events or the screen', async () => {
    const list = phones(3, 200);
    const c = await create();
    const answer = await importList(c.key, list);
    const said = JSON.stringify([
      answer,
      await db.select().from(s.auditLog).where(eq(s.auditLog.entity, 'wa_campaign')),
      await db.select().from(s.waCampaignEvents),
      await events('wa_campaign_list_built'),
      await campaignDetail(t(), c.id, at('10:00')),
      await listCampaigns(t()),
    ]);
    for (const p of list) expect(said).not.toContain(p.slice(3));
    expect((await events('wa_campaign_list_built')).at(-1)).toMatchObject({ added: 3, campaignId: c.id });
  });

  it('who did not get it from an ended campaign may be asked again; who got it may not', async () => {
    const [got, left] = phones(2, 300);
    const c = await create();
    await importList(c.key, [got!, left!]);
    await db
      .update(s.waCampaignRecipients)
      .set({ status: 'sent', sentAt: at('10:00') })
      .where(eq(s.waCampaignRecipients.phone, got!));
    await act(c.id, 'stop');
    const next = await create();
    expect(await importList(next.key, [got!, left!])).toMatchObject({ added: 1, elsewhere: 1 });
    expect((await people(next.id))[0]!.phone).toBe(left);
  });

  it('refuses an unknown key and a started campaign, and cannot look at the opt-outs without the key', async () => {
    await expect(importList('not-there', phones(1, 1))).rejects.toMatchObject({ code: 'CAMPAIGN_NOT_FOUND' });
    const c = await started(1);
    await expect(importList(c.key, phones(1, 900))).rejects.toMatchObject({ code: 'CAMPAIGN_STARTED' });
    const other = await create();
    configureNumberIndex(null);
    await expect(importList(other.key, phones(1, 901))).rejects.toMatchObject({ code: 'optout_key_missing' });
    expect(await people(other.id)).toHaveLength(0);
  });
});

describe('customers who agreed to offers', () => {
  it('takes only them, each in their own language; a withdrawn yes, the switch and a STOP count', async () => {
    const hindi = await person({ offers: true, language: 'hi' });
    const english = await person({ offers: true });
    const neverAsked = await person();
    const withdrew = await person({ offers: true });
    await setNoticePreferences(t(), withdrew.userId, { promotions: false }, 'v1');
    const silent = await person({ offers: true });
    await applyWhatsAppOptMessage(t(), { phone: silent.phone, message: 'stop_notifications' });
    const stopped = await person({ offers: true });
    await applyWhatsAppOptMessage(t(), { phone: stopped.phone, message: 'bare_stop' });
    const shopkeeper = await person({ offers: true });
    await grantRole(t(), { userId: shopkeeper.userId, role: 'ops_manager', grantedBy: null });

    const c = await forCustomers();
    const built = await buildCustomerList(t(), { id: c.id, version: c.version, staffUserId: owner });
    const rows = await people(c.id);
    const languageOf = (id: string) => rows.find((r) => r.userId === id)?.language;
    expect(languageOf(hindi.userId)).toBe('hi');
    expect(languageOf(english.userId)).toBe('en');
    for (const no of [neverAsked, withdrew, silent, stopped, shopkeeper])
      expect(languageOf(no.userId)).toBeUndefined();
    expect(built.added).toBe(rows.length);
    expect((await campaign(c.id)).status).toBe('ready');
  });

  it('everybody gets the only language a message has', async () => {
    const english = await person({ offers: true });
    const c = await forCustomers('offer.launch_parts');
    await buildCustomerList(t(), { id: c.id, version: c.version, staffUserId: owner });
    const rows = await people(c.id);
    expect(rows.find((r) => r.userId === english.userId)?.language).toBe('hi');
    expect(new Set(rows.map((r) => r.language))).toEqual(new Set(['hi']));
  });

  it('nobody who got this message from an earlier campaign is on the list of the next', async () => {
    const p = await person({ offers: true });
    const first = await forCustomers();
    await buildCustomerList(t(), { id: first.id, version: first.version, staffUserId: owner });
    await tested(first.id);
    await act(first.id, 'start');
    expect((await people(first.id)).some((r) => r.userId === p.userId)).toBe(true);
    // Neither the same message again nor the other picture: both are the group `launch_offer`.
    for (const template of ['offer.launch', 'offer.launch_parts'] as const) {
      const next = await forCustomers(template);
      await buildCustomerList(t(), { id: next.id, version: next.version, staffUserId: owner });
      expect(
        (await people(next.id)).some((r) => r.userId === p.userId),
        template,
      ).toBe(false);
    }
  });

  it('the offer under both pictures at once: each customer gets one message, the first', async () => {
    const p = await person({ offers: true });
    const [first, spare] = [await forCustomers('offer.launch'), await forCustomers('offer.launch_parts')];
    for (const c of [first, spare]) {
      await buildCustomerList(t(), { id: c.id, version: c.version, staffUserId: owner });
      await tested(c.id);
    }
    // The second list leaves out whoever is on the first. Suppose it had not:
    expect((await people(spare.id)).some((r) => r.userId === p.userId)).toBe(false);
    await db
      .insert(s.waCampaignRecipients)
      .values({ campaignId: spare.id, phone: p.phone, userId: p.userId, language: 'hi' });
    await db.update(s.waCampaigns).set({ status: 'ready' }).where(eq(s.waCampaigns.id, spare.id));
    await act(first.id, 'start');
    await act(spare.id, 'start');
    for (const time of ['10:00', '11:00', '12:00']) await sweep(at(time));
    const got = (await outbox()).filter((r) => r.recipient === p.phone);
    expect(got.map((r) => r.templateKey)).toEqual(['offer.launch']);
    expect((await people(spare.id)).find((r) => r.userId === p.userId)).toMatchObject({
      status: 'skipped',
      reason: 'reached_before',
    });
  });

  it('a consent withdrawn after the list was made is seen right before the message', async () => {
    const p = await person({ offers: true });
    const c = await forCustomers();
    await buildCustomerList(t(), { id: c.id, version: c.version, staffUserId: owner });
    await setNoticePreferences(t(), p.userId, { promotions: false }, 'v1');
    await tested(c.id);
    await act(c.id, 'start');
    await sweep(at('10:00'));
    expect((await people(c.id)).find((r) => r.userId === p.userId)).toMatchObject({
      status: 'skipped',
      reason: 'consent_gone',
      outboxId: null,
    });
  });
});

describe('starting', () => {
  it('needs a list, and Meta’s approval on record in the language of the list', async () => {
    const c = await create();
    await expect(act(c.id, 'start')).rejects.toMatchObject({ code: 'ILLEGAL_TRANSITION' });
    await importList(c.key, phones(2, 400));
    for (const hi of ['pending', 'rejected', 'paused']) {
      await approve({ hi });
      await expect(act(c.id, 'start'), hi).rejects.toMatchObject({ code: 'CAMPAIGN_NOT_APPROVED' });
    }
    // Never looked up counts as no.
    await db.execute(sql`delete from settings where key = 'notifications.whatsapp_template_status'`);
    await expect(act(c.id, 'start')).rejects.toMatchObject({ code: 'CAMPAIGN_NOT_APPROVED' });
    // English is not needed for a list in Hindi.
    await approve({ en: 'pending' });
    // And an owner has to have the message on their own phone first.
    await expect(act(c.id, 'start')).rejects.toMatchObject({ code: 'CAMPAIGN_NOT_TESTED' });
    expect((await campaignDetail(t(), c.id, at('09:30'))).startProblems).toEqual(['not_tested']);
    await tested(c.id);
    await act(c.id, 'start');
    expect(await campaign(c.id)).toMatchObject({ status: 'sending', startedBy: owner, reason: null });
    expect((await events('wa_campaign_moved')).at(-1)).toMatchObject({ from: 'ready', to: 'sending' });
  });

  it('a button pressed on an old screen does nothing', async () => {
    const c = await create();
    await importList(c.key, phones(1, 450));
    await expect(
      moveCampaign(t(), { id: c.id, action: 'start', version: 1, staffUserId: owner, now: at('10:00') }),
    ).rejects.toMatchObject({ code: 'STALE_CAMPAIGN' });
  });
});

describe('batches by the clock', () => {
  it('nothing before the window; then a pilot of 50, spread over the hour, through the outbox', async () => {
    const c = await started(120);
    await sweep(at('09:59'));
    expect(await outbox()).toHaveLength(0);
    const now = at('10:00');
    expect((await sweep(now)).queued).toBe(50);
    const rows = await outbox();
    expect(rows).toHaveLength(50);
    expect(rows[0]).toMatchObject({
      channel: 'whatsapp',
      templateKey: INVITE,
      locale: 'hi',
      recipientUserId: null,
      payload: { campaign: c.id },
    });
    expect(rows[0]!.nextAttemptAt.getTime()).toBe(now.getTime());
    const last = rows.at(-1)!.nextAttemptAt.getTime() - now.getTime();
    expect(last).toBeGreaterThan(45 * 60_000);
    expect(last).toBeLessThan(50 * 60_000);
    expect(await byStatus(c.id)).toEqual({ queued: 50, pending: 70 });
  });

  it('one batch an hour, and never a larger one before the pilot went through', async () => {
    const c = await started(400);
    for (const time of ['10:00', '10:01', '10:59']) await sweep(at(time));
    expect(await outbox()).toHaveLength(50);
    // An hour later one of the pilot still waits: no second batch.
    await deliver(49);
    await sweep(at('11:00'));
    expect(await outbox()).toHaveLength(50);
    await deliver();
    expect((await sweep(at('11:05'))).queued).toBe(150);
    expect((await campaign(c.id)).batches).toBe(2);
    expect((await events('wa_campaign_batch_queued')).slice(-2)).toEqual([
      { campaignId: c.id, batch: 1, queued: 50, skipped: 0 },
      { campaignId: c.id, batch: 2, queued: 150, skipped: 0 },
    ]);
  });

  it('nothing after the window, at night or on a day that was left out; the next day it goes on', async () => {
    const c = await started(400, { skipDates: ['2026-12-29'] });
    await sweep(at('10:00'));
    await deliver();
    for (const when of [at('19:00'), at('23:00'), at('12:00', '2026-12-29')]) {
      await sweep(when);
      expect((await campaign(c.id)).batches, when.toISOString()).toBe(1);
    }
    expect((await sweep(at('10:00', '2026-12-30'))).queued).toBe(150);
  });

  it('two campaigns share the one number: together one batch an hour, in turns', async () => {
    const a = await started(200);
    const b = await started(200);
    await sweep(at('10:00'));
    expect((await campaign(a.id)).batches + (await campaign(b.id)).batches).toBe(1);
    await deliver();
    await sweep(at('11:00'));
    expect([(await campaign(a.id)).batches, (await campaign(b.id)).batches]).toEqual([1, 1]);
  });

  it('several workers at once never queue anybody twice', async () => {
    const c = await started(300);
    await Promise.all([sweep(at('10:00')), sweep(at('10:00')), sweep(at('10:00'))]);
    const rows = await outbox();
    expect(rows).toHaveLength(50);
    expect(new Set(rows.map((r) => r.recipient)).size).toBe(50);
    expect((await campaign(c.id)).batches).toBe(1);
    // The database itself refuses the same person twice on a campaign, and a second message under the same key.
    const [first] = await people(c.id);
    await expect(
      db.insert(s.waCampaignRecipients).values({ campaignId: c.id, phone: first!.phone, language: 'hi' }),
    ).rejects.toThrow();
    expect(
      await queueWhatsApp(t(), {
        event: INVITE,
        dedupeKey: rows[0]!.dedupeKey,
        to: { userId: null, phone: rows[0]!.recipient!, locale: 'hi' },
        payload: { campaign: c.id },
      }),
    ).toBe(false);
  });

  it('a message Meta refused uses no room of the day: the room goes to the next people', async () => {
    const c = await started(400);
    await sweep(at('10:00'));
    await deliver();
    const tight: CampaignHealth = { quality: 0, tierLimit: 250 };
    for (const hour of ['11:00', '12:00', '13:00', '14:00', '15:00', '16:00']) {
      await sweep(at(hour), tight);
      await deliver(undefined, at(hour.replace(':00', ':30')));
    }
    expect(await opsWhatsAppRecipients24h(t(), at('16:59'))).toBe(170);
    // Meta took thirty of them and then did not deliver: sent, and failed by its receipt.
    const rows = (await outbox()).slice(-30);
    for (const r of rows)
      await db
        .update(s.notificationOutbox)
        .set({ status: 'failed', lastError: 'meta_131049' })
        .where(eq(s.notificationOutbox.id, r.id));
    expect(await opsWhatsAppRecipients24h(t(), at('16:59'))).toBe(140);
    expect((await sweep(at('17:00'), tight)).queued).toBe(20);
    // Somebody one message did not reach and another one did is still one person of the day.
    await db
      .update(s.notificationOutbox)
      .set({ recipient: (await outbox())[0]!.recipient })
      .where(eq(s.notificationOutbox.id, rows[0]!.id));
    expect(await opsWhatsAppRecipients24h(t(), at('16:59'))).toBe(140);
    expect((await campaign(c.id)).held).toBeNull();
  });

  it('leaves room under Meta’s daily limit for orders, and says when it waits for it', async () => {
    const c = await started(400);
    await sweep(at('10:00'));
    await deliver();
    // The lowest limit: 70 % of 250 is 175 a day, over nine hours twenty an hour, whatever the campaign asks for.
    const tight: CampaignHealth = { quality: 0, tierLimit: 250 };
    const hours = ['11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00'];
    const sizes: number[] = [];
    for (const hour of hours) {
      sizes.push((await sweep(at(hour), tight)).queued);
      await deliver(undefined, at(hour.replace(':00', ':30')));
    }
    // 50 + 6 x 20 = 170: the five that are left of the day are no batch, so it waits.
    expect(sizes).toEqual([20, 20, 20, 20, 20, 20, 0]);
    await sweep(at('17:01'), tight);
    expect(await campaign(c.id)).toMatchObject({ status: 'sending', held: 'daily_limit', batches: 7 });
    expect((await history(c.id)).filter((h) => h === 'held_daily_limit')).toHaveLength(1);
    // The next day the pilot of yesterday no longer counts, and it goes on by itself.
    expect((await sweep(at('10:31', '2026-12-29'), tight)).queued).toBe(20);
    expect((await campaign(c.id)).held).toBeNull();
  });

  it('starts no batch while Meta does not say its limit; it goes on by itself, and a new limit is told', async () => {
    const c = await started(400);
    for (const time of ['10:00', '10:01', '10:02']) expect((await sweep(at(time), null)).queued).toBe(0);
    expect(await campaign(c.id)).toMatchObject({ status: 'sending', held: 'meta_silent', batches: 0 });
    expect((await history(c.id)).filter((h) => h === 'held_no_answer')).toHaveLength(1);
    expect((await sweep(at('10:03'), { quality: 0, tierLimit: 250 })).queued).toBe(50);
    expect(await campaign(c.id)).toMatchObject({ held: null, tierLimit: 250 });
    await deliver();
    // The limit rose: larger batches at once, and the owners see it in the history.
    expect((await sweep(at('11:10'), { quality: 0, tierLimit: 2_000 })).queued).toBe(150);
    const raised = (await campaignDetail(t(), c.id, at('11:11'), 2_000)).events.find(
      (e) => e.kind === 'limit_changed',
    );
    expect(raised).toMatchObject({ count: 2_000, system: true });
  });

  it('tells before Start how long the list takes at today’s limit', async () => {
    const c = await create();
    await importList(c.key, phones(400, 71_000));
    const { plan } = await campaignDetail(t(), c.id, at('09:00'), 250);
    expect(plan).toEqual({
      dailyLimit: 250,
      perDay: 175,
      days: 3,
      until: '2026-12-30',
      unreached: 0,
    });
    // Ninety people got an order update in the last 24 hours: they are inside the same limit.
    await db.insert(s.notificationOutbox).values(
      phones(90, 72_000).map((recipient) => ({
        channel: 'whatsapp',
        templateKey: 'quote.message',
        recipient,
        dedupeKey: `order:${recipient}`,
        status: 'sent',
        sentAt: at('20:00', '2026-12-27'),
      })),
    );
    expect((await campaignDetail(t(), c.id, at('09:00'), 250)).plan).toMatchObject({ perDay: 85, days: 5 });
    expect((await campaignDetail(t(), c.id, at('09:00'), null)).plan).toEqual({
      dailyLimit: null,
      perDay: null,
      days: null,
      until: null,
      unreached: null,
    });
  });

  it('locks before it looks: the number’s hour, the campaign, and one entry per number', async () => {
    // The test database has one connection, so two workers at once cannot be shown; the statements and their order can.
    await started(3);
    const said: string[] = [];
    const listening = drizzle({
      client,
      schema: s,
      casing: 'snake_case',
      logger: { logQuery: (text) => said.push(text.replace(/\s+/gu, ' ').toLowerCase()) },
    }) as unknown as Tx;
    const { queued } = await runCampaignSweep(listening, {
      now: at('10:00'),
      health: () => Promise.resolve(GREEN),
    });
    expect(queued).toBe(3);
    const lock = said.findIndex((q) => q.includes('pg_advisory_xact_lock'));
    const after = (part: RegExp) => said.findIndex((q, i) => i > lock && part.test(q));
    const order = {
      lock,
      campaign: after(/^select .* from "wa_campaigns" where .* for update/u),
      lastBatch: after(/max\((?:"wa_campaigns"\.)?"last_batch_at"\)/u),
      people: after(/^select .* from "wa_campaign_recipients" where .* for update/u),
      entry: after(/^insert into "wa_campaign_reached" .* on conflict do nothing/u),
      message: after(/^insert into "notification_outbox"/u),
    };
    expect(Object.entries(order).filter(([, at]) => at < 0)).toEqual([]);
    const inOrder = Object.values(order);
    expect(inOrder).toEqual(inOrder.toSorted((x, y) => x - y));
  });

  it('who signed up or applied meanwhile gets no invite, and the batch is filled with the next ones', async () => {
    const c = await started(70);
    const all = await people(c.id);
    const u = await person({ phone: all[0]!.phone });
    await db.insert(s.partnerApplications).values({
      code: 'PA-RPR-2026-7K3QWY',
      kind: 'mechanic',
      name: 'A',
      phone: all[1]!.phone,
      pincode: '492001',
      consentAt: new Date(),
    });
    expect((await sweep(at('10:00'))).queued).toBe(50);
    const now = await people(c.id);
    expect(now[0]).toMatchObject({ status: 'skipped', reason: 'has_account', userId: u.userId });
    expect(now[1]).toMatchObject({ status: 'skipped', reason: 'has_application' });
    expect(await byStatus(c.id)).toEqual({ skipped: 2, queued: 50, pending: 18 });
  });

  it('ends by itself when everybody was written to', async () => {
    const c = await started(3);
    await sweep(at('10:00'));
    await sweep(at('10:10'));
    expect((await campaign(c.id)).status).toBe('sending');
    await deliver();
    expect((await sweep(at('10:40'))).done).toBe(1);
    expect(await campaign(c.id)).toMatchObject({ status: 'done', reason: null });
    expect(await byStatus(c.id)).toEqual({ delivered: 3 });
  });

  it('receipts that come after the end are still written down', async () => {
    const c = await started(1);
    await sweep(at('10:00'));
    await deliver();
    await sweep(at('10:40'));
    await db.update(s.notificationOutbox).set({ readAt: at('20:00') });
    await sweep(at('20:01'));
    expect(await byStatus(c.id)).toEqual({ read: 1 });
  });
});

describe('it stops by itself', () => {
  const bells = async () =>
    (await db.select().from(s.notifications).where(eq(s.notifications.kind, 'staff.campaign_paused'))).map(
      (b) => b.body,
    );

  it('when more than 8 in 100 of a batch fail; the owners hear why; what did not go out yet stays home', async () => {
    const c = await started(200);
    await sweep(at('10:00'));
    await deliver(26);
    await fail(2, 'provider_131000');
    await sweep(at('10:20'));
    expect((await campaign(c.id)).status).toBe('sending');
    await fail(1, 'meta_131000');
    expect((await sweep(at('10:21'))).paused).toBe(1);
    expect(await campaign(c.id)).toMatchObject({
      status: 'paused',
      reason: 'failed_share',
      reasonCode: 'meta_131000',
    });
    expect(await waiting()).toHaveLength(0);
    expect(await byStatus(c.id)).toEqual({ delivered: 26, failed: 3, pending: 171 });
    expect(await bells()).toEqual([expect.stringMatching(/^Invite to mechanics: too many messages/u)]);
    expect(await history(c.id)).toContain('moved paused failed_share meta_131000');
  });

  it('never on a handful, and never because numbers are not on WhatsApp: an old list has many (second review)', async () => {
    const c = await started(200);
    await sweep(at('10:00'));
    // Half of the pilot is not on WhatsApp; of the 24 others four failed for another reason.
    await fail(26, 'provider_131026');
    await deliver(20);
    await fail(4, 'provider_131000');
    await sweep(at('10:55'));
    expect((await campaign(c.id)).status).toBe('sending');
    const page = await campaignDetail(t(), c.id, at('10:56'));
    expect(page.counts).toMatchObject({ sent: 20, failed: 4, notOnWhatsApp: 26 });
    expect(page.failures).toEqual([{ reason: 'meta_131000', count: 4 }]);
    // One more answer makes 25, and four of them are too many.
    await sweep(at('11:00'));
    await deliver(1);
    await sweep(at('11:05'));
    expect(await campaign(c.id)).toMatchObject({
      status: 'paused',
      reason: 'failed_share',
      reasonCode: 'meta_131000',
    });
  });

  it('over the last hundred answers: an hour of failures weighs, one from days ago does not', async () => {
    const c = await started(500, { batchSize: 100 });
    await sweep(at('10:00'));
    await fail(4, 'provider_131000');
    await deliver();
    await sweep(at('11:00'));
    await deliver();
    await sweep(at('11:59'));
    // The four of the pilot are no longer among the last hundred: eight new ones are eight in a hundred, nine are too many.
    await sweep(at('12:00'));
    await fail(8, 'provider_131000');
    await deliver();
    await sweep(at('12:59'));
    expect((await campaign(c.id)).status).toBe('sending');
    await sweep(at('13:00'));
    await fail(9, 'provider_131000');
    await deliver();
    await sweep(at('13:59'));
    expect(await campaign(c.id)).toMatchObject({ status: 'paused', reason: 'failed_share' });
  });

  it('never because of failures about the one person: too many offers lately, an experiment (live, 2026-12-26)', async () => {
    const c = await started(200);
    await sweep(at('10:00'));
    await deliver(30);
    await fail(14, 'provider_131049');
    await fail(3, 'provider_130472');
    await fail(3, 'provider_131056');
    await sweep(at('10:55'));
    expect((await campaign(c.id)).status).toBe('sending');
    // The page still says how many and why.
    const page = await campaignDetail(t(), c.id, at('10:56'));
    expect(page.counts).toMatchObject({ sent: 30, failed: 20 });
    expect(page.failures[0]).toEqual({ reason: 'meta_131049', count: 14 });
  });

  it('the share is a setting', async () => {
    await setting('notifications.campaign_failed_pause_percent', 20);
    const c = await started(100);
    await sweep(at('10:00'));
    await fail(10, 'provider_131026');
    await sweep(at('10:20'));
    expect((await campaign(c.id)).status).toBe('sending');
  });

  it.each([
    ['provider_131048', 'meta_rate_limit'],
    ['provider_130429', 'meta_rate_limit'],
    ['provider_368', 'meta_policy'],
    ['meta_131031', 'meta_policy'],
    ['meta_131042', 'meta_account'],
    ['meta_132001', 'template_error'],
  ])('at the first %s (%s)', async (code, reason) => {
    const c = await started(100);
    await sweep(at('10:00'));
    await deliver(10);
    await fail(1, code);
    await sweep(at('10:05'));
    expect(await campaign(c.id)).toMatchObject({
      status: 'paused',
      reason,
      reasonCode: code.replace('provider_', 'meta_'),
    });
    expect(await waiting()).toHaveLength(0);
  });

  it('for good when Meta pauses or disables the message: in a receipt, or told by Meta', async () => {
    const c = await started(100);
    await sweep(at('10:00'));
    await fail(1, 'provider_132015');
    expect((await sweep(at('10:05'))).stopped).toBe(1);
    expect(await campaign(c.id)).toMatchObject({ status: 'stopped', reason: 'template_paused' });
    expect(await byStatus(c.id)).toEqual({ failed: 1, skipped: 99 });

    const other = await started(5);
    const ready = await create();
    await importList(ready.key, phones(2, 4_400));
    const told = (language: 'en' | 'hi', event: 'paused' | 'disabled', name = 'mechanic_network_invite') =>
      onMetaTemplateStatus(t(), { name, language, event, now: at('10:06') });
    // Another message, or a language nobody of this list reads, is none of its business.
    expect(await told('hi', 'paused', 'order_confirmed')).toBe(0);
    expect(await told('en', 'paused')).toBe(0);
    expect((await campaign(other.id)).status).toBe('sending');
    expect(await told('hi', 'disabled')).toBe(1);
    expect(await campaign(other.id)).toMatchObject({ status: 'stopped', reason: 'template_disabled' });
    // And no other campaign can start with it until it is approved again.
    await expect(act(ready.id, 'start')).rejects.toMatchObject({ code: 'CAMPAIGN_NOT_APPROVED' });
  });

  it('for good when the last day of its words is over; nothing of it goes out, starts or can be tried after that', async () => {
    const c = await started(100);
    const waiting = await create();
    await importList(waiting.key, phones(2, 4_600));
    await sweep(at('18:30', '2027-01-05'));
    expect((await outbox()).length).toBeGreaterThan(0);
    const [row] = await outbox();
    // A message of the last evening that is still held by a sender at midnight goes back on the list.
    const night = at('10:00', '2027-01-06');
    const claimToken = '00000000-0000-4000-8000-000000000006';
    await db
      .update(s.notificationOutbox)
      .set({ claimedAt: new Date(), claimToken, attempts: 1 })
      .where(eq(s.notificationOutbox.id, row!.id));
    expect(await campaignRowVerdict(t(), { id: row!.id, claimToken }, night)).toEqual({ kind: 'released' });
    expect((await sweep(night)).stopped).toBe(1);
    expect(await campaign(c.id)).toMatchObject({ status: 'stopped', reason: 'template_over' });
    expect(await outbox()).toHaveLength(0);
    expect((await campaignDetail(t(), waiting.id, night)).startProblems).toEqual(['template_over']);
    await expect(act(waiting.id, 'start', night)).rejects.toMatchObject({ code: 'CAMPAIGN_OVER' });
    await expect(
      queueCampaignTest(t(), { id: waiting.id, language: 'hi', staffUserId: owner, now: night }),
    ).rejects.toMatchObject({ code: 'CAMPAIGN_OVER' });
  });

  it('when the saved approval is gone', async () => {
    const c = await started(10);
    await approve({ hi: 'rejected' });
    await sweep(at('10:00'));
    expect(await campaign(c.id)).toMatchObject({ status: 'paused', reason: 'template_not_approved' });
    expect(await outbox()).toHaveLength(0);
  });

  it('when Meta rates the number yellow or red, before the next message; an unknown rating is no drop', async () => {
    const c = await started(100);
    await sweep(at('10:00'), { quality: null, tierLimit: NO_DAILY_LIMIT });
    await sweep(at('10:01'), null);
    expect((await campaign(c.id)).status).toBe('sending');
    await sweep(at('10:02'), { quality: 1, tierLimit: NO_DAILY_LIMIT });
    expect(await campaign(c.id)).toMatchObject({ status: 'paused', reason: 'quality_drop' });
    // Resumed while it is still yellow: not one more goes out.
    await act(c.id, 'resume', at('11:10'));
    await sweep(at('11:11'), { quality: 1, tierLimit: NO_DAILY_LIMIT });
    expect((await campaign(c.id)).status).toBe('paused');
    expect(await waiting()).toHaveLength(0);
  });

  it('when Meta restricts the account: every campaign that sends', async () => {
    const a = await started(100);
    const b = await started(100);
    await sweep(at('10:00'));
    expect(
      await pauseAllCampaigns(t(), {
        reason: 'account_restricted',
        code: 'account_restriction',
        now: at('10:02'),
      }),
    ).toBe(2);
    for (const c of [a, b])
      expect(await campaign(c.id)).toMatchObject({ status: 'paused', reason: 'account_restricted' });
    expect(await waiting()).toHaveLength(0);
  });

  it('a person who resumes has seen the failures: they do not pause it again, new ones do', async () => {
    const c = await started(400);
    await sweep(at('10:00'));
    await fail(10, 'provider_131000');
    await deliver(20);
    await sweep(at('10:20'));
    expect((await campaign(c.id)).status).toBe('paused');
    await act(c.id, 'resume', at('11:30'));
    expect((await sweep(at('11:31'))).queued).toBe(150);
    expect((await campaign(c.id)).status).toBe('sending');
    await fail(13, 'provider_131000');
    await deliver(80);
    await sweep(at('11:40'));
    expect((await campaign(c.id)).status).toBe('paused');
  });

  it('without the opt-out key nothing is queued: the check cannot be made', async () => {
    const c = await started(10);
    configureNumberIndex(null);
    const errors: unknown[] = [];
    const r = await runCampaignSweep(t(), {
      now: at('10:00'),
      health: () => Promise.resolve(GREEN),
      onError: (_, err) => errors.push(err),
    });
    expect(r.queued).toBe(0);
    expect(errors).toHaveLength(1);
    expect(await outbox()).toHaveLength(0);
    expect(await byStatus(c.id)).toEqual({ pending: 10 });
  });
});

describe('pause, resume, end', () => {
  it('a pause takes back what waits; resuming sends it, once', async () => {
    const c = await started(80);
    await sweep(at('10:00'));
    await deliver(20);
    await act(c.id, 'pause', at('10:20'));
    expect(await waiting()).toHaveLength(0);
    expect(await campaign(c.id)).toMatchObject({ status: 'paused', reason: 'staff' });
    await sweep(at('12:00'));
    expect(await byStatus(c.id)).toEqual({ delivered: 20, pending: 60 });
    await act(c.id, 'resume', at('12:01'));
    expect((await sweep(at('12:02'))).queued).toBe(60);
    await deliver();
    const rows = await outbox();
    expect(rows).toHaveLength(80);
    expect(new Set(rows.map((r) => r.recipient)).size).toBe(80);
  });

  it('a message a sender already holds is not pulled from under it', async () => {
    const c = await started(3);
    await sweep(at('10:00'));
    await claimFirst();
    await act(c.id, 'pause', at('10:01'));
    expect(await byStatus(c.id)).toEqual({ queued: 1, pending: 2 });
  });

  it('ending leaves out everybody who did not get it, and nothing brings it back', async () => {
    const c = await started(80);
    await sweep(at('10:00'));
    await deliver(20);
    await act(c.id, 'stop', at('10:20'));
    await sweep(at('10:21'));
    expect(await byStatus(c.id)).toEqual({ delivered: 20, skipped: 60 });
    await expect(act(c.id, 'resume')).rejects.toMatchObject({ code: 'ILLEGAL_TRANSITION' });
  });
});

/** An earlier try ended without an answer: nobody knows whether Meta has the message (security review 2026-12-25). */
describe('a message that may have arrived is never sent again', () => {
  const UNCLEAR = ['network', 'send_timeout', 'unexpected', 'meta_no_id', 'lease_expired'];
  /** Five people in the first batch, each waiting for another try after an unclear one; a sixth waits after a plain refusal of Meta. */
  async function unclear() {
    const c = await started(6);
    await sweep(at('10:00'));
    const rows = await waiting();
    for (const [i, error] of [...UNCLEAR, 'meta_429'].entries())
      await db
        .update(s.notificationOutbox)
        .set({ attempts: 1, lastError: error })
        .where(eq(s.notificationOutbox.id, rows[i]!.id));
    return {
      ...c,
      maybe: rows.slice(0, 5).map((r) => r.recipient!),
      refused: rows[5]!.recipient!,
    };
  }
  const failedRows = async (id: string) =>
    (await people(id)).filter((r) => r.status === 'failed').map((r) => [r.phone, r.reason]);

  it('pause and resume: not one more message to them; who was plainly refused is tried again', async () => {
    const c = await unclear();
    await act(c.id, 'pause', at('10:20'));
    expect((await failedRows(c.id)).sort()).toEqual(c.maybe.map((p) => [p, 'send_unknown']).sort());
    expect((await outbox()).map((r) => [r.status, r.lastError])).toEqual(
      c.maybe.map(() => ['failed', 'send_unknown']),
    );
    await act(c.id, 'resume', at('11:30'));
    await sweep(at('11:31'));
    expect((await waiting()).map((r) => r.recipient)).toEqual([c.refused]);
    await deliver();
    await sweep(at('12:40'));
    expect(await waiting()).toHaveLength(0);
    expect((await campaign(c.id)).status).toBe('done');
  });

  it('ending the campaign keeps them as "may have got it": a second campaign with this message leaves them out', async () => {
    const c = await unclear();
    await act(c.id, 'stop', at('10:20'));
    expect(await byStatus(c.id)).toEqual({ failed: 5, skipped: 1 });
    const next = await create();
    expect(await importList(next.key, [...c.maybe, c.refused])).toMatchObject({ added: 1, elsewhere: 5 });
    expect((await people(next.id)).map((r) => r.phone)).toEqual([c.refused]);
  });

  it('an automatic pause and a stop code at the send treat them the same', async () => {
    const c = await unclear();
    await pauseAllCampaigns(t(), { reason: 'account_restricted', code: null, now: at('10:20') });
    expect(await failedRows(c.id)).toHaveLength(5);

    const d = await started(1);
    await act(c.id, 'stop', at('10:30'));
    await sweep(at('11:30'));
    const row = await claimFirst();
    await db
      .update(s.notificationOutbox)
      .set({ lastError: 'network' })
      .where(eq(s.notificationOutbox.id, row.id));
    await haltCampaignForCode(t(), row, 'meta_131048', at('11:31'));
    expect(await failedRows(d.id)).toEqual([[expect.any(String), 'send_unknown']]);
  });

  it('after the list was deleted nobody is remembered by number, and still nobody gets it twice', async () => {
    const c = await unclear();
    await act(c.id, 'stop', at('10:20'));
    const got = await started(1);
    await sweep(at('11:30'));
    await deliver();
    await sweep(at('11:40'));
    const reached = (await people(got.id))[0]!.phone;
    const month = new Date(at('12:00').getTime() + 31 * 86_400_000);
    expect(await purgeCampaignLists(t(), month)).toMatchObject({ campaigns: 2, deleted: 7 });
    expect(await db.select().from(s.waCampaignRecipients)).toHaveLength(0);
    const kept = JSON.stringify(await db.select().from(s.waCampaignReached));
    for (const phone of [...c.maybe, reached]) expect(kept).not.toContain(phone.slice(3));
    const next = await create();
    expect(await importList(next.key, [...c.maybe, c.refused, reached])).toMatchObject({
      added: 1,
      elsewhere: 6,
    });
    // A year later even that is forgotten.
    await purgeCampaignLists(t(), new Date(month.getTime() + 366 * 86_400_000));
    expect(await db.select().from(s.waCampaignReached)).toHaveLength(0);
  });
});

/** The dispatcher took the first waiting message. */
async function claimFirst() {
  const [r] = await waiting();
  const claimToken = '00000000-0000-4000-8000-000000000009';
  await db
    .update(s.notificationOutbox)
    .set({ claimedAt: new Date(), claimToken, attempts: 1 })
    .where(eq(s.notificationOutbox.id, r!.id));
  return { id: r!.id, claimToken };
}

describe('right before a message goes out', () => {
  it('goes while the campaign sends inside its hours', async () => {
    await started(1);
    await sweep(at('10:00'));
    expect(await campaignRowVerdict(t(), await claimFirst(), at('10:01'))).toEqual({ kind: 'send' });
  });

  it('goes back on the list when the hours are over', async () => {
    const c = await started(2);
    await sweep(at('18:00'));
    const row = await claimFirst();
    expect(await campaignRowVerdict(t(), row, at('19:01'))).toEqual({ kind: 'released' });
    expect(await byStatus(c.id)).toEqual({ queued: 1, pending: 1 });
    expect((await outbox()).some((r) => r.id === row.id)).toBe(false);
  });

  it('goes back on the list when it was paused meanwhile', async () => {
    const c = await started(2);
    await sweep(at('10:00'));
    const row = await claimFirst();
    await act(c.id, 'pause', at('10:01'));
    expect(await campaignRowVerdict(t(), row, at('10:02'))).toEqual({ kind: 'released' });
    expect(await byStatus(c.id)).toEqual({ pending: 2 });
  });

  it('is left out when the campaign was ended meanwhile', async () => {
    const c = await started(1);
    await sweep(at('10:00'));
    const row = await claimFirst();
    await act(c.id, 'stop', at('10:01'));
    expect(await campaignRowVerdict(t(), row, at('10:02'))).toEqual({ kind: 'released' });
    expect(await byStatus(c.id)).toEqual({ skipped: 1 });
  });

  it('a message whose sender died half way is never sent a second time', async () => {
    await started(1);
    await sweep(at('10:00'));
    const row = await claimFirst();
    await db
      .update(s.notificationOutbox)
      .set({ lastError: 'lease_expired' })
      .where(eq(s.notificationOutbox.id, row.id));
    expect(await campaignRowVerdict(t(), row, at('10:05'))).toEqual({ kind: 'skip', code: 'send_unknown' });
  });

  it('a stop code at the send pauses at once and puts the refused message back on the list', async () => {
    const c = await started(5);
    await sweep(at('10:00'));
    expect(await haltCampaignForCode(t(), await claimFirst(), 'meta_131048', at('10:01'))).toBe(true);
    expect(await campaign(c.id)).toMatchObject({
      status: 'paused',
      reason: 'meta_rate_limit',
      reasonCode: 'meta_131048',
    });
    expect(await byStatus(c.id)).toEqual({ pending: 5 });
    expect(await outbox()).toHaveLength(0);
  });

  it('a code about one number pauses nothing', async () => {
    const c = await started(5);
    await sweep(at('10:00'));
    expect(await haltCampaignForCode(t(), await claimFirst(), 'meta_131026', at('10:01'))).toBe(false);
    expect((await campaign(c.id)).status).toBe('sending');
  });
});

describe('STOP', () => {
  it('from somebody without an account: at once in this campaign, and in every later one', async () => {
    const c = await started(60);
    await sweep(at('10:00'));
    const queuedOne = (await outbox())[0]!.recipient!;
    const pendingOne = (await people(c.id)).find((r) => r.status === 'pending')!.phone;
    for (const phone of [queuedOne, pendingOne]) {
      expect(await applyWhatsAppOptMessage(t(), { phone, message: 'bare_stop' })).toMatchObject({
        scope: 'number',
        on: true,
      });
      expect((await people(c.id)).find((r) => r.phone === phone)).toMatchObject({
        status: 'opted_out',
        reason: 'replied_stop',
      });
      expect((await outbox()).some((r) => r.recipient === phone)).toBe(false);
    }
    // The next campaign: the import leaves them out …
    const later = await create();
    expect(await importList(later.key, [queuedOne, pendingOne])).toMatchObject({ added: 0, optedOut: 2 });
    // … and if a number got on a list all the same, the batch does.
    await importList(later.key, phones(1, 8_800));
    await db
      .insert(s.waCampaignRecipients)
      .values({ campaignId: later.id, phone: queuedOne, language: 'hi' });
    await act(c.id, 'stop');
    await tested(later.id);
    await act(later.id, 'start');
    await sweep(at('11:30'));
    expect(await byStatus(later.id)).toEqual({ opted_out: 1, queued: 1 });
    expect((await outbox()).some((r) => r.recipient === queuedOne)).toBe(false);
  });

  it('after reading it: counted as said stop, and still as read', async () => {
    const c = await started(1);
    await sweep(at('10:00'));
    const [r] = await outbox();
    await db
      .update(s.notificationOutbox)
      .set({
        status: 'sent',
        sentAt: at('10:01'),
        deliveredAt: at('10:01'),
        readAt: at('10:02'),
        providerId: 'w1',
      })
      .where(eq(s.notificationOutbox.id, r!.id));
    await sweep(at('10:03'));
    await applyWhatsAppOptMessage(t(), {
      phone: r!.recipient!,
      message: 'stop_notifications',
      at: at('10:03'),
    });
    await sweep(at('10:04'));
    expect((await campaignDetail(t(), c.id, at('10:05'))).counts).toMatchObject({
      total: 1,
      sent: 1,
      delivered: 1,
      read: 1,
      optedOut: 1,
      failed: 0,
    });
  });

  it('WhatsApp’s own switch counts like a STOP, and not as a failure', async () => {
    const c = await started(3);
    await sweep(at('10:00'));
    const [a, b, d] = (await outbox()).map((r) => r.recipient!);
    const failed = (phone: string, lastError: string) =>
      db
        .update(s.notificationOutbox)
        .set({ status: 'failed', lastError })
        .where(eq(s.notificationOutbox.recipient, phone));
    await failed(a!, 'provider_131050');
    // 130403: OUR number has blocked this person. That is no stop of theirs.
    await failed(b!, 'provider_130403');
    await stopMarketingFromMeta(t(), { phone: d!, at: at('10:02') });
    await sweep(at('10:03'));
    expect(await byStatus(c.id)).toEqual({ opted_out: 2, failed: 1 });
    for (const phone of [a, d]) expect(await marketingOptedOut(t(), phone!)).toBe(true);
    expect(await marketingOptedOut(t(), b!)).toBe(false);
    expect((await events('wa_marketing_stopped')).slice(-2).map((e) => e.source)).toEqual([
      'meta_switch',
      'meta_error',
    ]);
  });
});

describe('a test to myself', () => {
  it('goes to the person’s own number only, in the language asked, and is in no count', async () => {
    const c = await create();
    await queueCampaignTest(t(), { id: c.id, language: 'hi', staffUserId: owner, now: at('10:00') });
    const ownTest = async () =>
      (
        await db
          .select()
          .from(s.notificationOutbox)
          .where(eq(s.notificationOutbox.dedupeKey, `campaign_test:${c.id}:1`))
      )[0];
    const row = await ownTest();
    expect(await outbox()).toHaveLength(0);
    const [me] = await db.select().from(s.users).where(eq(s.users.id, owner));
    expect(row).toMatchObject({
      recipient: me!.phone,
      recipientUserId: owner,
      locale: 'hi',
      templateKey: INVITE,
      payload: {},
    });
    expect((await campaignDetail(t(), c.id, at('10:00'))).counts.total).toBe(0);
    // Start waits until WhatsApp has taken it.
    await importList(c.key, phones(2, 74_000));
    await expect(act(c.id, 'start')).rejects.toMatchObject({ code: 'CAMPAIGN_NOT_TESTED' });
    await db
      .update(s.notificationOutbox)
      .set({ status: 'sent', sentAt: at('10:01') })
      .where(eq(s.notificationOutbox.id, row!.id));
    expect((await campaignDetail(t(), c.id, at('10:02'))).startProblems).toEqual([]);
    await approve({ hi: 'pending' });
    await expect(
      queueCampaignTest(t(), { id: c.id, language: 'hi', staffUserId: owner, now: at('10:00') }),
    ).rejects.toMatchObject({ code: 'CAMPAIGN_NOT_APPROVED' });
    await approve();
    const noPhone = await person();
    await db.update(s.users).set({ phoneVerifiedAt: null }).where(eq(s.users.id, noPhone.userId));
    await expect(
      queueCampaignTest(t(), { id: c.id, language: 'hi', staffUserId: noPhone.userId, now: at('10:00') }),
    ).rejects.toMatchObject({ code: 'CAMPAIGN_TEST_NO_PHONE' });
  });
});

describe('what the owner sees', () => {
  it('counts, the cost from the setting, why messages failed, the next batch, what is in the way', async () => {
    const c = await started(100);
    await sweep(at('10:00'));
    await deliver(40);
    await fail(2, 'provider_131026');
    await fail(1, 'provider_131049');
    await sweep(at('10:10'));
    const d = await campaignDetail(t(), c.id, at('10:10'));
    expect(d.counts).toEqual({
      total: 100,
      pending: 50,
      queued: 7,
      sent: 40,
      delivered: 40,
      read: 0,
      failed: 1,
      notOnWhatsApp: 2,
      optedOut: 0,
      skipped: 0,
    });
    expect(d.estimatePaise).toBe(8_458);
    expect(d.failures).toEqual([{ reason: 'meta_131049', count: 1 }]);
    expect(d.nextBatchAt).toBe(at('11:00').toISOString());
    expect(d.startProblems).toEqual([]);
    expect(d.message.hi?.body).toContain('MechDost');
    // It exists in Hindi only, and its words are true until 5 January.
    expect(d.message.en).toBeNull();
    expect(d.lastDay).toBe('2027-01-05');
    expect(d.templateStatus).toEqual({ en: 'approved', hi: 'approved' });
    expect((await listCampaigns(t())).items[0]).toMatchObject({
      id: c.id,
      status: 'sending',
      counts: d.counts,
    });
    const draft = await create();
    expect((await campaignDetail(t(), draft.id, at('10:10'))).startProblems).toEqual(['no_list']);
    await expect(
      campaignDetail(t(), '00000000-0000-4000-8000-000000000000', at('10:00')),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('the numbers are deleted after the campaign', () => {
  const DAY = 86_400_000;
  const later = (days: number) => new Date(at('12:00').getTime() + days * DAY);

  it('after 30 days, everywhere a campaign put them; also of who signed up; the counts stay', async () => {
    const c = await started(4);
    await sweep(at('10:00'));
    await deliver();
    const [joined, gone] = (await outbox()).map((r) => ({
      phone: r.recipient!,
      wamid: r.providerId!,
      id: r.id,
    }));
    for (const x of ['sent', 'delivered'])
      await db.insert(s.webhookEvents).values({
        id: `wa:${gone!.wamid}:${x}`,
        provider: 'whatsapp',
        type: 'status',
        payload: {},
        status: 'processed',
      });
    await person({ phone: joined!.phone });
    await sweep(at('10:40'));
    await db.update(s.waCampaigns).set({ endedAt: at('12:00') });
    const before = (await campaignDetail(t(), c.id, later(29))).counts;

    expect(await purgeCampaignLists(t(), later(29))).toEqual({ campaigns: 0, deleted: 0 });
    expect(await people(c.id)).toHaveLength(4);
    expect(await purgeCampaignLists(t(), later(31))).toEqual({ campaigns: 1, deleted: 4 });
    expect(await people(c.id)).toEqual([]);
    // The outbox keeps the message for the statistics, without the number and without Meta's id (the number is inside it).
    const kept = (await outbox()).find((r) => r.id === gone!.id);
    expect(kept).toMatchObject({ recipient: null, providerId: null, templateKey: INVITE });
    expect((await outbox()).find((r) => r.id === joined!.id)?.recipient).toBeNull();
    expect(await db.select().from(s.webhookEvents)).toHaveLength(0);
    expect(JSON.stringify([await outbox(), await people(c.id)])).not.toContain(gone!.phone.slice(3));
    const after = await campaignDetail(t(), c.id, later(31));
    expect(after.counts).toEqual(before);
    expect(after.listDeletedAt).not.toBeNull();
    // Once is enough.
    expect(await purgeCampaignLists(t(), later(40))).toMatchObject({ campaigns: 0 });
  });

  it('the days are a setting, and a running campaign keeps its list', async () => {
    await setting('notifications.campaign_list_keep_days', 5);
    const running = await started(2);
    const ended = await create();
    await importList(ended.key, phones(2, 7_700));
    await act(ended.id, 'stop', at('12:00'));
    expect(await purgeCampaignLists(t(), later(6))).toMatchObject({ campaigns: 1, deleted: 2 });
    expect(await people(running.id)).toHaveLength(2);
  });

  it('a list nobody touched for 30 days ends its campaign, so that it is deleted too', async () => {
    const c = await create();
    await importList(c.key, phones(2, 7_800));
    const touched = (await campaign(c.id)).updatedAt.getTime();
    expect(await stopIdleCampaigns(t(), new Date(touched + 29 * DAY))).toBe(0);
    expect(await stopIdleCampaigns(t(), new Date(touched + 31 * DAY))).toBe(1);
    expect(await campaign(c.id)).toMatchObject({ status: 'stopped', reason: 'idle' });
  });
});

describe('one message per number, whichever version (review 2026-12-25; founder: "one invitation per number is fine")', () => {
  /** The next version of the invite: another template and name at Meta, the same group. */
  async function nextVersion() {
    const c = await create();
    await db
      .update(s.waCampaigns)
      .set({ templateKey: 'outreach.mechanic_invite_v2' })
      .where(eq(s.waCampaigns.id, c.id));
    return c;
  }

  it('a new version of the message does not reach the same people again', async () => {
    const first = await started(3);
    await sweep(at('10:00'));
    const got = (await people(first.id)).map((r) => r.phone);
    const second = await nextVersion();
    expect(await importList(second.key, [...got, ...phones(1, 81_000)])).toMatchObject({
      added: 1,
      elsewhere: 3,
    });
  });

  it('the database refuses the second one, also when both lists were made before either was sent', async () => {
    const list = phones(4, 82_000);
    const a = await create();
    await importList(a.key, list);
    const b = await create();
    await db
      .insert(s.waCampaignRecipients)
      .values(list.map((phone) => ({ campaignId: b.id, phone, language: 'hi' })));
    await db.update(s.waCampaigns).set({ status: 'ready' }).where(eq(s.waCampaigns.id, b.id));
    for (const c of [a, b]) {
      await tested(c.id);
      await act(c.id, 'start');
    }
    await sweep(at('10:00'));
    await deliver();
    await sweep(at('11:00'));
    await sweep(at('12:00'));
    expect((await outbox()).map((r) => r.recipient).sort()).toEqual([...list].sort());
    const states = [await byStatus(a.id), await byStatus(b.id)];
    expect(states).toContainEqual({ delivered: 4 });
    expect(states).toContainEqual({ skipped: 4 });
    expect((await db.select().from(s.waCampaignRecipients)).find((r) => r.status === 'skipped')?.reason).toBe(
      'reached_before',
    );
  });

  it('a message that certainly never went out frees the number; one nobody knows about does not', async () => {
    const c = await started(5);
    await sweep(at('10:00'));
    const reached = () => db.select().from(s.waCampaignReached);
    expect(await reached()).toHaveLength(5);
    const [one] = await outbox();
    await db
      .update(s.notificationOutbox)
      .set({ lastError: 'meta_504' })
      .where(eq(s.notificationOutbox.id, one!.id));
    await act(c.id, 'pause', at('10:05'));
    expect(await reached()).toHaveLength(1);
    expect(await byStatus(c.id)).toEqual({ failed: 1, pending: 4 });
    // Resumed: the four go out once, the fifth never again.
    await act(c.id, 'resume', at('11:10'));
    await sweep(at('11:11'));
    expect((await waiting()).map((r) => r.recipient)).not.toContain(one!.recipient);
    expect(await waiting()).toHaveLength(4);
  });
});

describe('people who mind the message stop it (review 2026-12-25)', () => {
  it('more than five in a hundred of a batch said stop: it pauses, and the next batch does not go out', async () => {
    const c = await started(300);
    await sweep(at('10:00'));
    await deliver();
    const got = (await outbox()).map((r) => r.recipient!);
    for (const phone of got.slice(0, 2)) await stopMarketingFromMeta(t(), { phone, at: at('10:35') });
    await sweep(at('10:36'));
    expect((await campaign(c.id)).status).toBe('sending');
    await applyWhatsAppOptMessage(t(), { phone: got[2]!, message: 'bare_stop' });
    expect(await sweep(at('11:00'))).toMatchObject({ paused: 1, queued: 0 });
    expect(await campaign(c.id)).toMatchObject({ status: 'paused', reason: 'stopped_share' });
    // Whoever resumes has seen it.
    await act(c.id, 'resume', at('11:05'));
    expect((await sweep(at('11:06'))).queued).toBe(150);
  });
});

describe('what is too many is a setting', () => {
  it('ten in a hundred allowed: three of fifty go on', async () => {
    await setting('notifications.campaign_stopped_pause_percent', 10);
    try {
      const c = await started(60);
      await sweep(at('10:00'));
      await deliver();
      for (const r of (await outbox()).slice(0, 3))
        await applyWhatsAppOptMessage(t(), { phone: r.recipient!, message: 'bare_stop' });
      await sweep(at('10:36'));
      expect((await campaign(c.id)).status).toBe('sending');
    } finally {
      await db.execute(sql`delete from settings where key = 'notifications.campaign_stopped_pause_percent'`);
    }
  });
});

describe('customers, up to the last moment (review 2026-12-25)', () => {
  /** Two customers who said yes, one of each language, on a campaign with the launch offer. */
  async function running(template: Parameters<typeof forCustomers>[0]) {
    const english = await person({ offers: true, language: 'en' });
    const hindi = await person({ offers: true, language: 'hi' });
    const c = await forCustomers(template);
    await buildCustomerList(t(), { id: c.id, version: c.version, staffUserId: owner });
    await tested(c.id);
    await act(c.id, 'start');
    await sweep(at('10:00'));
    return { ...c, english, hindi };
  }

  /** Whom the queue took, and in which language: it refuses a language the message does not have, so nobody may be offered to it in one. */
  const languages = async (c: Awaited<ReturnType<typeof running>>) => {
    const rows = await people(c.id);
    const queue = await outbox();
    return [c.english, c.hindi].map(({ userId }) => {
      const row = rows.find((r) => r.userId === userId);
      return [row?.status, row?.language, queue.find((q) => q.recipientUserId === userId)?.locale];
    });
  };

  it('a message with both languages reaches each reader in their own', async () => {
    expect(await languages(await running('offer.launch'))).toEqual([
      ['queued', 'en', 'en'],
      ['queued', 'hi', 'hi'],
    ]);
  });

  it('a message with one language goes to everybody in it, through the batch and the queue too', async () => {
    const c = await running('offer.launch_parts');
    expect(await languages(c)).toEqual([
      ['queued', 'hi', 'hi'],
      ['queued', 'hi', 'hi'],
    ]);
    expect((await people(c.id)).filter((r) => r.reason === 'not_queued')).toEqual([]);
  });

  it.each([
    ['offer.launch', 'offer.launch_parts'],
    ['offer.launch_parts', 'offer.launch'],
  ] as const)('%s goes by its own approval, not by that of %s', async (own, other) => {
    const both = { en: 'approved', hi: 'approved' };
    await saveWhatsAppTemplateStatuses(t(), { [own]: both, [other]: { en: 'pending', hi: 'rejected' } });
    expect((await languages(await running(own))).map(([status]) => status)).toEqual(['queued', 'queued']);
    await saveWhatsAppTemplateStatuses(t(), { [own]: { en: 'pending', hi: 'pending' }, [other]: both });
    await expect(running(own)).rejects.toMatchObject({ code: 'CAMPAIGN_NOT_APPROVED' });
  });

  it('who takes the yes back while the message waits does not get it', async () => {
    const c = await running('offer.launch');
    const claimToken = '00000000-0000-4000-8000-000000000007';
    const row = (await outbox()).find((r) => r.recipientUserId === c.english.userId)!;
    await db
      .update(s.notificationOutbox)
      .set({ claimedAt: new Date(), claimToken, attempts: 1 })
      .where(eq(s.notificationOutbox.id, row.id));
    await setNoticePreferences(t(), c.english.userId, { promotions: false }, 'v1');
    expect(await campaignRowVerdict(t(), { id: row.id, claimToken }, at('10:05'))).toEqual({
      kind: 'released',
    });
    expect((await people(c.id)).find((r) => r.userId === c.english.userId)).toMatchObject({
      status: 'skipped',
      reason: 'consent_gone',
    });
    expect((await outbox()).some((r) => r.recipientUserId === c.english.userId)).toBe(false);
  });

  it('their numbers are deleted like the others', async () => {
    const c = await running('offer.launch');
    await act(c.id, 'stop', at('10:10'));
    const month = new Date(at('12:00').getTime() + 31 * 86_400_000);
    expect((await purgeCampaignLists(t(), month)).campaigns).toBeGreaterThan(0);
    expect(await people(c.id)).toHaveLength(0);
    expect((await campaign(c.id)).listDeletedAt).not.toBeNull();
  });
});

describe('a message that promises the first order offer', () => {
  it('cannot start while the offer is off, not begun, over, or only in a city that is not live', async () => {
    await person({ offers: true });
    const c = await forCustomers();
    await buildCustomerList(t(), { id: c.id, version: c.version, staffUserId: owner });
    await tested(c.id);
    const offer = (set: Partial<typeof s.coupons.$inferInsert>) => db.update(s.coupons).set(set);
    const usual = {
      active: true,
      pausedReason: null,
      startsAt: new Date('2026-12-25T16:15:00+05:30'),
      endsAt: new Date('2027-01-05T23:59:59+05:30'),
      cityId: null,
    };
    const [state] = await db
      .insert(s.states)
      .values({ code: 'ZZ', name: 'Nowhere', gstStateCode: '99' })
      .returning();
    const [away] = await db
      .insert(s.cities)
      .values({ code: 'ZZZ', slug: 'not-yet', name: 'Not Yet', stateId: state!.id })
      .returning();
    try {
      for (const wrong of [
        { active: false, pausedReason: 'test' },
        { startsAt: at('10:00', '2026-12-29') },
        { endsAt: at('09:00') },
        { cityId: away!.id },
      ]) {
        await offer({ ...usual, ...wrong });
        await expect(act(c.id, 'start')).rejects.toMatchObject({ code: 'CAMPAIGN_OFFER_OFF' });
        expect((await campaignDetail(t(), c.id, at('09:30'))).startProblems).toContain('offer_off');
      }
    } finally {
      await offer(usual);
    }
    await act(c.id, 'start');
    // The invite is an invitation: it does not ask for the offer.
    await offer({ active: false, pausedReason: 'test' });
    try {
      expect((await campaign((await started(1)).id)).status).toBe('sending');
    } finally {
      await offer(usual);
    }
  });
});

describe('Pause and End, whatever the page still showed (review 2026-12-25)', () => {
  it('need no version, and pressed twice change nothing', async () => {
    const c = await started(100);
    await sweep(at('10:00'));
    const press = (action: 'pause' | 'stop') =>
      moveCampaign(t(), { id: c.id, action, staffUserId: owner, now: at('10:05') });
    const { version } = await press('pause');
    expect(await press('pause')).toEqual({ version });
    expect((await campaign(c.id)).status).toBe('paused');
    await press('stop');
    await press('stop');
    await press('pause');
    expect((await campaign(c.id)).status).toBe('stopped');
    // Starting again still asks what the person saw.
    const d = await started(1);
    await act(d.id, 'pause');
    await expect(
      moveCampaign(t(), { id: d.id, action: 'resume', version: 1, staffUserId: owner, now: at('10:06') }),
    ).rejects.toMatchObject({ code: 'STALE_CAMPAIGN' });
  });
});

describe('the last campaign message of a number', () => {
  it('is known by its language for 30 days, also in the minute it went out', async () => {
    const c = await started(1);
    const phone = (await people(c.id))[0]!.phone;
    const ask = (now: Date) => lastCampaignMessage(t(), { phone, now });
    expect(await ask(at('09:59'))).toBeNull();
    await sweep(at('10:00'));
    expect(await ask(at('10:01'))).toBe('hi');
    await deliver();
    await sweep(at('10:40'));
    expect(await ask(at('10:00', '2027-01-20'))).toBe('hi');
    expect(await ask(at('10:00', '2027-02-10'))).toBeNull();
    expect(await lastCampaignMessage(t(), { phone: '+919999999999', now: at('10:41') })).toBeNull();
  });
});
