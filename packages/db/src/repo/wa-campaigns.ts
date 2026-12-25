import { and, asc, desc, eq, inArray, isNotNull, like, sql } from 'drizzle-orm';
import type {
  CampaignCounts,
  CampaignCreate,
  CampaignDetail,
  CampaignEdit,
  CampaignList,
  CampaignSummary,
} from '@mechdost/shared/admin-campaigns-api';
import type { CampaignStatus } from '@mechdost/shared/state/wa-campaign';
import {
  campaignImageUrl,
  campaignPlan,
  type CampaignHold,
  campaignCostPaise,
  campaignTemplate,
  campaignTemplateKeys,
  NOT_ON_WHATSAPP,
  nextBatchAt,
  type CampaignAudience,
  type CampaignConsentBasis,
  type CampaignEventKind,
  type CampaignReason,
} from '@mechdost/shared/whatsapp-campaign';
import {
  isWhatsAppTemplateKey,
  WHATSAPP_TEMPLATES,
  whatsAppParamProblem,
  whatsAppTemplateLanguages,
  whatsAppTemplateLastDay,
  whatsAppTemplateOver,
  type WhatsAppLocale,
  type WhatsAppTemplateKey,
} from '@mechdost/shared/whatsapp';
import { campaignLinkTags, campaignMessage, whatsAppTemplateApproved } from '@mechdost/shared/whatsapp-meta';
import {
  auditLog,
  notificationOutbox,
  users,
  waCampaignEvents,
  waCampaignRecipients,
  waCampaigns,
} from '../schema';
import { firstOrderOfferRuns } from './coupon-offers';
import { ConflictError, NotFoundError, ValidationError } from './errors';
import { recordServerEvent } from './events';
import { getWhatsAppTemplateStatuses } from './notification-admin';
import type { Tx } from './orders';
import { globalIntSetting } from './settings-admin';
import { num, rowsOf } from './sql-rows';
import { neededLanguages } from './wa-campaign-batches';
import { campaignCounts, NO_COUNTS } from './wa-campaign-counts';
import { applyMove, lockCampaign, recordCampaignEvent, type Campaign } from './wa-campaign-moves';
import { queueWhatsApp } from './whatsapp-send';

/**
 * What an owner does with a WhatsApp campaign (Admin → Notifications → Campaigns; spec 08, spec 10): make it, look at it, try the message on
 * themselves, start, pause, resume and end it. Called only by routes that ask for `customers:read_pii` and `notifications:manage`, both for
 * every city. Every change is on the version the person saw. No answer holds a number.
 */
const EVENTS_SHOWN = 30;
type TemplateStatuses = Awaited<ReturnType<typeof getWhatsAppTemplateStatuses>>;

const statusOf = (live: TemplateStatuses, key: string, language: WhatsAppLocale): string =>
  live === null ? 'unknown' : (live.templates[key]?.[language] ?? 'missing');
const bothStatuses = (live: TemplateStatuses, key: string) => ({
  en: statusOf(live, key, 'en'),
  hi: statusOf(live, key, 'hi'),
});
/** On record and approved: "never looked up" is a no here, unlike for order updates. */
const approved = (live: TemplateStatuses, key: string, language: WhatsAppLocale): boolean =>
  live !== null && whatsAppTemplateApproved(live.templates, key, language);

const notApproved = () =>
  new ValidationError('Meta has not approved this message in the language needed', 'CAMPAIGN_NOT_APPROVED');
const over = (templateKey: string, now: Date): boolean =>
  isWhatsAppTemplateKey(templateKey) && whatsAppTemplateOver(templateKey, now);
const isOver = () => new ValidationError('The last day of this message is over', 'CAMPAIGN_OVER');
const iso = (d: Date | null) => d?.toISOString() ?? null;

// ── Making and changing ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

function checkPace(p: { windowFromHour: number; windowToHour: number }): void {
  if (p.windowFromHour >= p.windowToHour)
    throw new ValidationError('The first hour must be before the last one', 'CAMPAIGN_WINDOW');
}

/** The values have to be exactly the ones the message names, short and on one line (Meta refuses others). */
function checkValues(key: WhatsAppTemplateKey, values: Readonly<Record<string, string>>): void {
  const params: readonly string[] = WHATSAPP_TEMPLATES[key].params;
  const given = Object.keys(values);
  if (
    given.length !== params.length ||
    params.some((p) => values[p] === undefined || whatsAppParamProblem(values[p]) !== null)
  )
    throw new ValidationError('Fill in every value of the message', 'CAMPAIGN_VALUES');
}

export async function createCampaign(
  db: Tx,
  { input, staffUserId }: { input: CampaignCreate; staffUserId: string },
): Promise<{ id: string; key: string; version: number }> {
  const mark = campaignTemplate(input.template);
  if (!mark || !isWhatsAppTemplateKey(input.template))
    throw new ValidationError('This message cannot be sent as a campaign', 'CAMPAIGN_TEMPLATE');
  const template = input.template;
  if (!mark.audiences.includes(input.audience))
    throw new ValidationError('This message is not meant for these people', 'CAMPAIGN_AUDIENCE');
  if ((input.audience === 'consenting_customers') !== (input.consentBasis === 'marketing_consent'))
    throw new ValidationError('The reason does not fit these people', 'CAMPAIGN_CONSENT');
  if (!whatsAppTemplateLanguages(template).includes(input.language))
    throw new ValidationError('This message does not exist in this language', 'CAMPAIGN_LANGUAGE');
  checkPace(input);
  checkValues(template, input.templateValues);
  const tags = campaignLinkTags(template);
  const name = WHATSAPP_TEMPLATES[template].name.replaceAll('_', '-').slice(0, 34);
  return db.transaction(async (tx) => {
    // Two owners making one at once: the numbers behind the name must not collide.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`wa-campaign-key:${name}`}, 0))`);
    const [last] = await tx
      .select({ n: sql<unknown>`coalesce(max(substring(${waCampaigns.key} from '[0-9]+$')::int), 0)` })
      .from(waCampaigns)
      .where(like(waCampaigns.key, `${name}-%`));
    const [made] = await tx
      .insert(waCampaigns)
      .values({
        key: `${name}-${String(num(last?.n ?? 0) + 1)}`,
        title: input.title,
        templateKey: template,
        onceGroup: mark.once,
        templateValues: input.templateValues,
        audience: input.audience,
        consentBasis: input.consentBasis,
        consentNote: input.consentNote,
        language: input.language,
        linkSource: tags?.source ?? '',
        linkMedium: tags?.medium ?? '',
        linkCampaign: tags?.campaign ?? '',
        linkContent: tags?.content ?? '',
        batchSize: input.batchSize,
        windowFromHour: input.windowFromHour,
        windowToHour: input.windowToHour,
        skipDates: input.skipDates,
        createdBy: staffUserId,
      })
      .returning({ id: waCampaigns.id, key: waCampaigns.key, version: waCampaigns.version });
    if (!made) throw new Error('campaign insert returned nothing');
    await recordCampaignEvent(tx, made.id, { kind: 'created', to: 'draft', staffUserId });
    const { title, audience, consentBasis, consentNote, language, batchSize } = input;
    await tx.insert(auditLog).values({
      actorUserId: staffUserId,
      actorRole: 'staff',
      action: 'wa_campaign.created',
      entity: 'wa_campaign',
      entityId: made.id,
      after: { key: made.key, title, template, audience, consentBasis, consentNote, language, batchSize },
    });
    await recordServerEvent(tx, 'wa_campaign_created', {
      userId: staffUserId,
      props: { campaignId: made.id, template, audience, consentBasis },
    });
    return made;
  });
}

/** Locks the campaign the person looked at; anything changed since is a conflict. */
async function seenCampaign(tx: Tx, id: string, version: number): Promise<Campaign> {
  const c = await lockCampaign(tx, id);
  if (!c) throw new NotFoundError('Campaign not found');
  if (c.version !== version)
    throw new ConflictError('Someone else changed this campaign; reload and try again', 'STALE_CAMPAIGN');
  return c;
}

/** Size, hours and days without messages, until the campaign has ended; a batch that waits already keeps its times. */
export async function editCampaign(
  db: Tx,
  input: CampaignEdit & { id: string; staffUserId: string },
): Promise<{ version: number }> {
  checkPace(input);
  const { batchSize, windowFromHour, windowToHour, skipDates } = input;
  const pace = { batchSize, windowFromHour, windowToHour, skipDates };
  return db.transaction(async (tx) => {
    const c = await seenCampaign(tx, input.id, input.version);
    if (c.endedAt !== null) throw new ConflictError('This campaign has ended', 'CAMPAIGN_ENDED');
    const [saved] = await tx
      .update(waCampaigns)
      .set(pace)
      .where(and(eq(waCampaigns.id, c.id), eq(waCampaigns.version, c.version)))
      .returning({ version: waCampaigns.version });
    if (!saved) throw new ConflictError('Someone else changed this campaign', 'STALE_CAMPAIGN');
    await recordCampaignEvent(tx, c.id, { kind: 'edited', staffUserId: input.staffUserId });
    await tx.insert(auditLog).values({
      actorUserId: input.staffUserId,
      actorRole: 'staff',
      action: 'wa_campaign.edited',
      entity: 'wa_campaign',
      entityId: c.id,
      before: {
        batchSize: c.batchSize,
        windowFromHour: c.windowFromHour,
        windowToHour: c.windowToHour,
        skipDates: c.skipDates,
      },
      after: pace,
    });
    return saved;
  });
}

// ── The buttons ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const TARGET = {
  start: 'sending',
  resume: 'sending',
  pause: 'paused',
  stop: 'stopped',
} as const satisfies Record<string, CampaignStatus>;

/**
 * Start, pause, resume or end. Starting and resuming ask again whether Meta approved the message for everybody who is still to get it, and
 * need the version the person saw. Pause and End never do (review 2026-12-25): whoever presses them wants it to stop now, whatever the page
 * still showed; pressed twice they change nothing.
 */
export async function moveCampaign(
  db: Tx,
  input: {
    id: string;
    action: keyof typeof TARGET;
    version?: number | undefined;
    staffUserId: string;
    now: Date;
  },
): Promise<{ version: number }> {
  return db.transaction(async (tx) => {
    const to = TARGET[input.action];
    if (to === 'paused' || to === 'stopped') {
      const c = await lockCampaign(tx, input.id);
      if (!c) throw new NotFoundError('Campaign not found');
      const still = c.status === to || c.status === 'done' || c.status === 'stopped';
      if (still) return { version: c.version };
      const { version } = await applyMove(tx, c, {
        to,
        now: input.now,
        staffUserId: input.staffUserId,
        reason: 'staff',
      });
      return { version };
    }
    const c = await seenCampaign(tx, input.id, input.version ?? 0);
    if (c.status === 'ready' || c.status === 'paused') {
      if (over(c.templateKey, input.now)) throw isOver();
      if (await offerIsOff(tx, c.templateKey, input.now))
        throw new ValidationError('The offer of this message is not running', 'CAMPAIGN_OFFER_OFF');
      const live = await getWhatsAppTemplateStatuses(tx);
      const needed = await neededLanguages(tx, c.id, ['pending']);
      if (c.status === 'ready' && needed.length === 0)
        throw new ValidationError('Nobody is left on the list', 'CAMPAIGN_NOBODY');
      if (needed.some((language) => !approved(live, c.templateKey, language))) throw notApproved();
      if (c.status === 'ready' && !(await testArrived(tx, c)))
        throw new ValidationError('Send the message to yourself first', 'CAMPAIGN_NOT_TESTED');
    }
    const { version } = await applyMove(tx, c, {
      to,
      now: input.now,
      staffUserId: input.staffUserId,
    });
    return { version };
  });
}

const testKey = (campaignId: string, n: number): string => `campaign_test:${campaignId}:${String(n)}`;

/** Has WhatsApp taken a test of this message from us? Then the text, the picture and the button are right for everybody. */
async function testArrived(tx: Tx, c: Campaign): Promise<boolean> {
  if (c.tests === 0) return false;
  const last = Array.from({ length: Math.min(c.tests, 20) }, (_, i) => testKey(c.id, c.tests - i));
  const [sent] = await tx
    .select({ id: notificationOutbox.id })
    .from(notificationOutbox)
    .where(and(inArray(notificationOutbox.dedupeKey, last), eq(notificationOutbox.status, 'sent')))
    .limit(1);
  return sent !== undefined;
}

/** The message once to the staff member's own confirmed number, whatever the state of the campaign; it is in none of its counts. */
export async function queueCampaignTest(
  db: Tx,
  input: { id: string; language: WhatsAppLocale; staffUserId: string; now: Date },
): Promise<void> {
  await db.transaction(async (tx) => {
    const c = await lockCampaign(tx, input.id);
    if (!c) throw new NotFoundError('Campaign not found');
    if (over(c.templateKey, input.now)) throw isOver();
    if (!approved(await getWhatsAppTemplateStatuses(tx), c.templateKey, input.language)) throw notApproved();
    const [me] = await tx
      .select({ phone: users.phone, verified: users.phoneVerifiedAt })
      .from(users)
      .where(eq(users.id, input.staffUserId))
      .limit(1);
    const queued =
      me?.phone && me.verified
        ? await queueWhatsApp(tx, {
            event: c.templateKey as WhatsAppTemplateKey,
            dedupeKey: testKey(c.id, c.tests + 1),
            to: { userId: input.staffUserId, phone: me.phone, locale: input.language },
            payload: c.templateValues,
          })
        : false;
    if (!queued)
      throw new ValidationError(
        'Your account has no confirmed number, or WhatsApp is switched off for it',
        'CAMPAIGN_TEST_NO_PHONE',
      );
    await tx
      .update(waCampaigns)
      .set({ tests: c.tests + 1 })
      .where(eq(waCampaigns.id, c.id));
    await recordCampaignEvent(tx, c.id, { kind: 'test_sent', staffUserId: input.staffUserId });
    await tx.insert(auditLog).values({
      actorUserId: input.staffUserId,
      actorRole: 'staff',
      action: 'wa_campaign.test_sent',
      entity: 'wa_campaign',
      entityId: c.id,
      after: { language: input.language },
    });
    await recordServerEvent(tx, 'wa_campaign_test_sent', {
      userId: input.staffUserId,
      props: { campaignId: c.id, language: input.language },
    });
  });
}

// ── Reading ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Once the numbers are deleted the counts come from the campaign itself. */
const countsOf = (c: Campaign, live: Map<string, CampaignCounts>): CampaignCounts =>
  c.listDeletedAt !== null && c.finalCounts !== null
    ? { ...NO_COUNTS, ...c.finalCounts }
    : (live.get(c.id) ?? NO_COUNTS);

const summary = (c: Campaign, counts: CampaignCounts): CampaignSummary => ({
  id: c.id,
  key: c.key,
  title: c.title,
  template: c.templateKey,
  audience: c.audience as CampaignAudience,
  language: c.language as WhatsAppLocale,
  status: c.status as CampaignStatus,
  reason: c.reason as CampaignReason | null,
  counts,
  startedAt: iso(c.startedAt),
  endedAt: iso(c.endedAt),
  createdAt: c.createdAt.toISOString(),
  version: c.version,
});

/** The newest hundred: a campaign is a rare thing. */
export async function listCampaigns(db: Tx): Promise<CampaignList> {
  const rows = await db
    .select()
    .from(waCampaigns)
    .orderBy(desc(waCampaigns.createdAt), desc(waCampaigns.id))
    .limit(100);
  const counts = await campaignCounts(
    db,
    rows.map((c) => c.id),
  );
  const live = await getWhatsAppTemplateStatuses(db);
  return {
    items: rows.map((c) => summary(c, countsOf(c, counts))),
    templates: campaignTemplateKeys().map((key) => ({
      key,
      audiences: [...(campaignTemplate(key)?.audiences ?? [])],
      params: [...WHATSAPP_TEMPLATES[key].params],
      languages: [...whatsAppTemplateLanguages(key)],
      status: bothStatuses(live, key),
    })),
    defaults: {
      batchSize: await globalIntSetting(db, 'notifications.campaign_batch_size'),
      windowFromHour: await globalIntSetting(db, 'notifications.campaign_window_from_hour'),
      windowToHour: await globalIntSetting(db, 'notifications.campaign_window_to_hour'),
    },
  };
}

/** The addresses of the pictures the people still on the list would get. */
export async function campaignPictures(db: Tx, id: string): Promise<string[]> {
  const [c] = await db
    .select({ template: waCampaigns.templateKey })
    .from(waCampaigns)
    .where(eq(waCampaigns.id, id))
    .limit(1);
  const image = c ? campaignTemplate(c.template)?.image : undefined;
  if (!image) return [];
  return (await neededLanguages(db, id, ['pending'])).map((language) => campaignImageUrl(image, language));
}

/** Which campaigns to count link visits for, with their tags and first day. */
export async function startedCampaignLinks(
  db: Tx,
): Promise<
  { id: string; startedAt: Date; source: string; medium: string; campaign: string; content: string }[]
> {
  const rows = await db
    .select({
      id: waCampaigns.id,
      startedAt: waCampaigns.startedAt,
      source: waCampaigns.linkSource,
      medium: waCampaigns.linkMedium,
      campaign: waCampaigns.linkCampaign,
      content: waCampaigns.linkContent,
    })
    .from(waCampaigns)
    .where(isNotNull(waCampaigns.startedAt))
    .orderBy(asc(waCampaigns.startedAt));
  return rows.flatMap(({ startedAt, ...r }) => (startedAt ? [{ ...r, startedAt }] : []));
}

/** Everything one screen shows. `tierLimit` = people a day Meta allows our number right now; null = it did not say. */
export async function campaignDetail(
  db: Tx,
  id: string,
  now: Date,
  tierLimit: number | null = null,
): Promise<CampaignDetail> {
  const [c] = await db.select().from(waCampaigns).where(eq(waCampaigns.id, id)).limit(1);
  if (!c || !isWhatsAppTemplateKey(c.templateKey)) throw new NotFoundError('Campaign not found');
  const template = c.templateKey;
  const counts = countsOf(c, await campaignCounts(db, [id]));
  const live = await getWhatsAppTemplateStatuses(db);
  const price = await globalIntSetting(db, 'notifications.campaign_price_millipaise');
  const why = await db
    .select({
      status: waCampaignRecipients.status,
      reason: waCampaignRecipients.reason,
      count: sql<number>`count(*)`.mapWith(Number),
    })
    .from(waCampaignRecipients)
    .where(
      and(
        eq(waCampaignRecipients.campaignId, id),
        inArray(waCampaignRecipients.status, ['failed', 'skipped']),
      ),
    )
    .groupBy(waCampaignRecipients.status, waCampaignRecipients.reason)
    .orderBy(desc(sql`count(*)`), asc(waCampaignRecipients.reason));
  const reasons = (status: 'failed' | 'skipped') =>
    why.filter((w) => w.status === status).map((w) => ({ reason: w.reason ?? 'other', count: w.count }));
  const events = await db
    .select()
    .from(waCampaignEvents)
    .where(eq(waCampaignEvents.campaignId, id))
    .orderBy(desc(waCampaignEvents.createdAt), desc(waCampaignEvents.id))
    .limit(EVENTS_SHOWN);
  const staffIds = [c.createdBy, c.startedBy, ...events.map((e) => e.actorUserId)].filter(
    (x): x is string => x !== null,
  );
  const names = new Map(
    staffIds.length === 0
      ? []
      : (
          await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, staffIds))
        ).map((u) => [u.id, u.name]),
  );
  const nameOf = (userId: string | null) => (userId ? (names.get(userId) ?? null) : null);
  // The hour between two batches is counted for the number, not for the campaign.
  const [last] = await db
    .select({ at: sql<Date | string | null>`max(${waCampaigns.lastBatchAt})` })
    .from(waCampaigns);
  const window = { fromHour: c.windowFromHour, toHour: c.windowToHour, skipDates: c.skipDates };
  const next =
    c.status === 'sending' && counts.pending > 0
      ? nextBatchAt(now, { lastBatchAt: last?.at ? new Date(last.at) : null, window })
      : null;
  return {
    ...summary(c, counts),
    consentBasis: c.consentBasis as CampaignConsentBasis,
    consentNote: c.consentNote,
    batchSize: c.batchSize,
    windowFromHour: c.windowFromHour,
    windowToHour: c.windowToHour,
    skipDates: c.skipDates,
    templateValues: c.templateValues,
    templateStatus: bothStatuses(live, template),
    message: {
      en: campaignMessage(template, 'en', c.templateValues),
      hi: campaignMessage(template, 'hi', c.templateValues),
    },
    lastDay: whatsAppTemplateLastDay(template),
    startProblems: await startProblems(db, c, counts, live, now),
    lastBatchAt: iso(c.lastBatchAt),
    nextBatchAt: iso(next),
    held: c.held as CampaignHold | null,
    plan: {
      dailyLimit: tierLimit ?? c.tierLimit,
      ...campaignPlan(now, {
        left: counts.pending,
        batches: c.batches,
        batchSize: c.batchSize,
        window,
        tierLimit: tierLimit ?? c.tierLimit,
        percent: await globalIntSetting(db, 'notifications.campaign_limit_percent'),
        ...(await writtenTo24h(db, now)),
        lastDay: whatsAppTemplateLastDay(template),
      }),
    },
    estimatePaise: campaignCostPaise(counts.pending + counts.queued + counts.sent + counts.failed, price),
    priceMillipaise: price,
    failures: reasons('failed').filter((f) => f.reason !== NOT_ON_WHATSAPP),
    skips: reasons('skipped'),
    events: events.map((e) => ({
      id: e.id,
      kind: e.kind as CampaignEventKind,
      to: e.toStatus as CampaignStatus | null,
      reason: e.reason as CampaignReason | null,
      detail: e.code,
      batch: e.batchNo,
      count: e.count,
      at: e.createdAt.toISOString(),
      by: nameOf(e.actorUserId),
      system: e.actorUserId === null,
    })),
    createdBy: nameOf(c.createdBy),
    startedBy: nameOf(c.startedBy),
    keepDays: await globalIntSetting(db, 'notifications.campaign_list_keep_days'),
    listDeletedAt: iso(c.listDeletedAt),
  };
}

/** Whom our number wrote to in the last 24 hours, as Meta counts them: people, not messages. */
async function writtenTo24h(db: Tx, now: Date): Promise<{ others24h: number; campaigns24h: number }> {
  const [row] = rowsOf<{ others: unknown; campaigns: unknown }>(
    await db.execute(sql`
      select count(distinct recipient) filter (where not (payload ? 'campaign')) as others,
        count(distinct recipient) filter (where payload ? 'campaign') as campaigns
      from notification_outbox
      where channel = 'whatsapp' and sent_at >= ${new Date(now.getTime() - 86_400_000).toISOString()}::timestamptz`),
  );
  return { others24h: num(row?.others ?? 0), campaigns24h: num(row?.campaigns ?? 0) };
}

/** Does this message promise a first order offer that is not running? The coupon is what gives it (`onlyBefore`). */
const offerIsOff = async (db: Tx, templateKey: string, now: Date): Promise<boolean> =>
  campaignTemplate(templateKey)?.onlyBefore === 'first_order' && !(await firstOrderOfferRuns(db, now));

async function startProblems(
  db: Tx,
  c: Campaign,
  counts: CampaignCounts,
  live: TemplateStatuses,
  now: Date,
): Promise<CampaignDetail['startProblems']> {
  if (c.status === 'draft') return ['no_list'];
  if (c.status !== 'ready' && c.status !== 'paused') return [];
  if (over(c.templateKey, now)) return ['template_over'];
  const out: CampaignDetail['startProblems'] = [];
  if (counts.pending === 0) out.push('nobody_left');
  if (await offerIsOff(db, c.templateKey, now)) out.push('offer_off');
  if (c.status === 'ready' && !(await testArrived(db, c))) out.push('not_tested');
  const needed = await neededLanguages(db, c.id, ['pending']);
  if (needed.some((language) => !approved(live, c.templateKey, language))) out.push('template_not_approved');
  return out;
}
