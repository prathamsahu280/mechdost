/**
 * WhatsApp campaigns sent in batches (founder 2026-12-25: "We can make it in batches every hour so we send like 100-200 every hour";
 * spec 10 "Campaigns", runbook whatsapp-campaigns.md). Pure rules: no clock, no database. The sending is
 * `packages/db/src/repo/wa-campaign-batches.ts`, the states are `state/wa-campaign.ts`.
 *
 * One number carries everything MechDost sends on WhatsApp, order updates too. So a campaign goes out in small batches, starts with a
 * pilot, stays in daytime, leaves room under Meta's daily limit, and stops itself at the first sign that people or Meta mind.
 */
import { CG_STD_CODES } from './cg-std-codes';
import { inEngagementQuietHours } from './engagement';
import { istDateString, istParts, istStartOfDay } from './time';
import { WHATSAPP_TEMPLATES, isWhatsAppTemplateKey, type WhatsAppTemplateKey } from './whatsapp';

export { CAMPAIGN_STATUSES, type CampaignStatus } from './state/wa-campaign';

/** Who a campaign writes to: accounts that agreed to offers, or a list of numbers people gave us. */
export const CAMPAIGN_AUDIENCES = ['consenting_customers', 'imported_list'] as const;
export type CampaignAudience = (typeof CAMPAIGN_AUDIENCES)[number];

/** Why we may write to them, as a code; the words how the numbers were collected are a note beside it. */
export const CAMPAIGN_CONSENT_BASES = ['marketing_consent', 'number_given_to_us', 'written_opt_in'] as const;
export type CampaignConsentBasis = (typeof CAMPAIGN_CONSENT_BASES)[number];
/** The bases of an imported list. `marketing_consent` is our own consent record and only fits accounts. */
export const IMPORT_CONSENT_BASES = ['number_given_to_us', 'written_opt_in'] as const;

export const RECIPIENT_STATUSES = [
  'pending',
  'queued',
  'sent',
  'delivered',
  'read',
  'failed',
  'opted_out',
  'skipped',
] as const;
export type RecipientStatus = (typeof RECIPIENT_STATUSES)[number];

/** Why a campaign paused or ended. `staff` = a person pressed the button. */
export const CAMPAIGN_REASONS = [
  'staff',
  'failed_share',
  'meta_rate_limit',
  'meta_policy',
  'meta_account',
  'template_error',
  'template_paused',
  'template_disabled',
  'template_not_approved',
  'template_over',
  'quality_drop',
  'account_restricted',
  'idle',
] as const;
export type CampaignReason = (typeof CAMPAIGN_REASONS)[number];

/** What the history of a campaign records (`wa_campaign_events.kind`). */
export const CAMPAIGN_EVENT_KINDS = [
  'created',
  'edited',
  'list_built',
  'moved',
  'batch_queued',
  'held_daily_limit',
  'test_sent',
  'list_deleted',
] as const;
export type CampaignEventKind = (typeof CAMPAIGN_EVENT_KINDS)[number];

/** A name for the command line and the records: short, lower case, no spaces. */
export const CAMPAIGN_KEY = /^[a-z0-9][a-z0-9-]{2,39}$/u;
export const CAMPAIGN_BATCH_MIN = 10;
export const CAMPAIGN_BATCH_MAX = 250;
/** The first batch, whatever the size of the others: it has to go through before a larger one starts. */
export const CAMPAIGN_PILOT_MAX = 50;
/** From one batch to the next. */
export const CAMPAIGN_BATCH_GAP_MS = 3_600_000;
/** An open campaign with a list that nobody touched for this long ends by itself, so that its numbers can be deleted. */
export const CAMPAIGN_IDLE_DAYS = 30;
/** How long a deleted list is remembered, without its numbers, so that nobody gets the same message from a later one. */
export const CAMPAIGN_MEMORY_DAYS = 365;
/** Receipts (delivered, read, failed) are still written down this long after the end. */
export const CAMPAIGN_RECEIPT_DAYS = 7;

const SPREAD_MS = 50 * 60_000;
const END_MARGIN_MS = 2 * 60_000;
const MIN_SPREAD_MS = 5 * 60_000;
const DAY_MS = 86_400_000;

export interface CampaignWindow {
  /** Indian hours: open from `fromHour`:00 up to `toHour`:00. */
  fromHour: number;
  toHour: number;
  /** Indian days (YYYY-MM-DD) without a message. */
  skipDates: readonly string[];
}

export function campaignWindowOpen(now: Date, w: CampaignWindow): boolean {
  const { hour } = istParts(now);
  return (
    hour >= w.fromHour &&
    hour < w.toHour &&
    !inEngagementQuietHours(now) &&
    !w.skipDates.includes(istDateString(now))
  );
}

/**
 * Over how long a batch that starts now is spread: most of the hour, so that an order update never waits behind a hundred invites and a
 * pause still catches most of the batch, and never past the end of the window. 0 = too little of the window is left: do not start one.
 */
export function spreadMs(now: Date, w: CampaignWindow): number {
  const end = istStartOfDay(istDateString(now)).getTime() + Math.min(w.toHour, 21) * 3_600_000;
  const left = Math.min(SPREAD_MS, end - now.getTime() - END_MARGIN_MS);
  return left < MIN_SPREAD_MS ? 0 : left;
}

/** The earliest moment from `now` on at which the next batch may start; null when the days left out cover the next two months. */
export function nextBatchAt(now: Date, c: { lastBatchAt: Date | null; window: CampaignWindow }): Date | null {
  let at = Math.max(now.getTime(), c.lastBatchAt ? c.lastBatchAt.getTime() + CAMPAIGN_BATCH_GAP_MS : 0);
  for (let day = 0; day < 62; day += 1) {
    const moment = new Date(at);
    if (campaignWindowOpen(moment, c.window) && spreadMs(moment, c.window) > 0) return moment;
    const midnight = istStartOfDay(istDateString(moment)).getTime();
    const opens = midnight + Math.max(c.window.fromHour, 9) * 3_600_000;
    at = at < opens ? opens : midnight + DAY_MS;
  }
  return null;
}

/**
 * People we may still write to today: Meta counts everybody a business writes to in 24 hours, order updates included, and refuses all of
 * them at the limit. A campaign uses only `percent` of it. null = Meta did not say, or there is no limit.
 */
export function roomUnderLimit(i: {
  tierLimit: number | null;
  percent: number;
  recipients24h: number;
}): number | null {
  if (i.tierLimit === null) return null;
  return Math.max(0, Math.floor((i.tierLimit * i.percent) / 100) - i.recipients24h);
}

export function batchSizeFor(c: { batches: number; batchSize: number; room: number | null }): number {
  const size = c.batches === 0 ? Math.min(c.batchSize, CAMPAIGN_PILOT_MAX) : c.batchSize;
  return c.room === null ? size : Math.min(size, c.room);
}

/** More than `percent` of the batch failed. Counted on the whole batch, so it is certain as soon as it is true. */
export const tooManyFailed = (i: { batch: number; failed: number; percent: number }): boolean =>
  i.batch > 0 && i.failed * 100 > i.batch * i.percent;

/** `millipaise` = thousandths of a paisa for one message, before GST (Meta's price has four decimals). */
export const campaignCostPaise = (messages: number, millipaise: number): number =>
  Math.round((messages * millipaise) / 1000);

// ── What Meta answers ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

export type MetaAction =
  | { kind: 'pause'; reason: 'meta_rate_limit' | 'meta_policy' | 'meta_account' | 'template_error' }
  | { kind: 'stop'; reason: 'template_paused' | 'template_disabled' | 'template_over' }
  | { kind: 'opted_out' };

/**
 * Codes that say something about us and not about one number, from Meta's own list (developers.facebook.com, WhatsApp Cloud API, "Error
 * codes", read 2026-12-25; the runbook quotes each). Everything else, for example 131026 "not on WhatsApp" or 131049 "this person has
 * had enough marketing messages", is one failed message and counts in the failed share.
 */
const RATE_LIMIT = new Set([4, 80007, 130429, 131048, 131064]);
const POLICY = new Set([368, 130497, 131031, 132007]);
const ACCOUNT = new Set([3, 10, 33, 190, 131005, 131042, 131045, 131057, 131063, 133010]);
const TEMPLATE = new Set([100, 131008, 131009, 132000, 132001, 132005, 132012, 132018]);
/** 131050: stopped marketing messages from us. 130403: blocked us. */
const OPTED_OUT = new Set([131050, 130403]);
/** Refused by our own sender before Meta: wrong for everybody in the same way. */
const OWN_TEMPLATE_ERROR = /^(?:bad_image|unknown_template|bad_url_param|bad_param_[A-Za-z]{1,40})$/u;

const metaCode = (error: string): number | null => {
  const found = /^(?:meta|provider)_(\d{1,7})$/u.exec(error);
  return found ? Number(found[1]) : null;
};

/** What an outbox error (`meta_131048` at the send, `provider_131048` in a receipt) means for the campaign; null = one failed message. */
export function metaActionFor(error: string | null): MetaAction | null {
  if (error === null) return null;
  if (OWN_TEMPLATE_ERROR.test(error)) return { kind: 'pause', reason: 'template_error' };
  // Our own sender: the last day of its words is over (`whatsAppTemplateOver`).
  if (error === 'template_over') return { kind: 'stop', reason: 'template_over' };
  const code = metaCode(error);
  if (code === null) return null;
  if (code === 132015) return { kind: 'stop', reason: 'template_paused' };
  if (code === 132016) return { kind: 'stop', reason: 'template_disabled' };
  if (OPTED_OUT.has(code)) return { kind: 'opted_out' };
  if (RATE_LIMIT.has(code)) return { kind: 'pause', reason: 'meta_rate_limit' };
  if (POLICY.has(code)) return { kind: 'pause', reason: 'meta_policy' };
  if (ACCOUNT.has(code) || (code >= 200 && code <= 299)) return { kind: 'pause', reason: 'meta_account' };
  if (TEMPLATE.has(code)) return { kind: 'pause', reason: 'template_error' };
  return null;
}

/** What an account webhook of Meta carries, as far as a campaign cares. */
export interface MetaAccountNews {
  event: string;
  /** `DISABLED_UPDATE`: DISABLE, SCHEDULE_FOR_DISABLE or REINSTATE. */
  banState?: string | undefined;
  oldLimit?: string | undefined;
  currentLimit?: string | undefined;
}
const RESTRICTED = new Set([
  'ACCOUNT_RESTRICTION',
  'ACCOUNT_VIOLATION',
  'ACCOUNT_DELETED',
  'DISABLED_UPDATE',
]);
const TIERS = ['TIER_50', 'TIER_250', 'TIER_1K', 'TIER_2K', 'TIER_10K', 'TIER_100K', 'TIER_UNLIMITED'];

/**
 * Does Meta's news about our account or number stop every campaign? `account_update`: restricted, violated a policy, disabled. In
 * `phone_number_quality_update` Meta documents only good news today (read 2026-12-25); FLAGGED and DOWNGRADE are what it sent for a falling
 * quality before, and a lower limit is one too. The rating itself is asked for before every batch (`whatsAppHealth`), so a missing webhook
 * costs an hour at most.
 */
export function campaignAlarm(
  field: string,
  news: MetaAccountNews,
): { reason: CampaignReason; code: string } | null {
  if (field === 'account_update') {
    if (!RESTRICTED.has(news.event) || news.banState === 'REINSTATE') return null;
    return { reason: 'account_restricted', code: news.event.toLowerCase() };
  }
  if (field !== 'phone_number_quality_update') return null;
  if (news.event === 'FLAGGED' || news.event === 'DOWNGRADE')
    return { reason: 'quality_drop', code: news.event.toLowerCase() };
  const [before, after] = [news.oldLimit, news.currentLimit].map((tier) => TIERS.indexOf(tier ?? ''));
  return before !== undefined && after !== undefined && after >= 0 && after < before
    ? { reason: 'quality_drop', code: 'limit_lowered' }
    : null;
}

/** Nobody knows whether the message arrived. */
export const SEND_UNKNOWN = 'send_unknown';
/** The errors that mean it: a campaign never sends such a message again. */
const UNKNOWN: ReadonlySet<string> = new Set([
  'network',
  'send_timeout',
  'unexpected',
  'meta_no_id',
  'lease_expired',
  SEND_UNKNOWN,
]);
export const isUnknownOutcome = (error: string): boolean => UNKNOWN.has(error);

/** The reason kept on a recipient: a code from a closed set, one per cause. */
export function recipientReason(error: string | null): string {
  if (error === null) return 'other';
  if (isUnknownOutcome(error)) return SEND_UNKNOWN;
  const code = metaCode(error);
  if (code !== null) return `meta_${String(code)}`;
  return OWN_TEMPLATE_ERROR.test(error) || error === 'bad_recipient' || error === 'template_over'
    ? error
    : 'other';
}
export const RECIPIENT_REASON = /^[a-z][A-Za-z0-9_]{1,47}$/u;

/** Why somebody on the list got nothing (`skipped`). */
export type SkipReason =
  'has_account' | 'has_application' | 'consent_gone' | 'campaign_stopped' | 'not_queued';

// ── Numbers in a spreadsheet ────────────────────────────────────────────────────────────────────────────────────────────────────────

type Reading = { phone: string } | 'invalid' | 'landline_like';

/** Zero-width and direction marks that come along when a number is copied from a phone's contacts. */
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/gu;
const NUMBER_CHARS = /^[\d\s()+.\p{Pd}]+$/u;

/** The digit groups without their first `count` digits: `['0771', '2234567']` without one is `['771', '2234567']`. */
function withoutFirst(groups: readonly string[], count: number): string[] {
  let left = count;
  return groups
    .map((g) => {
      const cut = Math.min(left, g.length);
      left -= cut;
      return g.slice(cut);
    })
    .filter((g) => g !== '');
}

/**
 * One written number. The checks run on ONE form, whatever separators were typed: only the digit groups are left, then the country code and
 * the 0 in front go. In that form a landline shows itself: its first group is the area code (2 to 4 digits), or it begins with a code of
 * this state. What could be either is `landline_like`, never a mobile: a wrong guess is a message to a stranger.
 */
function readNumber(typed: string, plainOk: boolean): Reading {
  const text = typed
    .replace(INVISIBLE, '')
    .trim()
    // Excel's number cells: "9876543210.0".
    .replace(/^(\d{10,12})\.0+$/u, '$1');
  if (!NUMBER_CHARS.test(text) || text.replace(/^[\s(]+/u, '').lastIndexOf('+') > 0) return 'invalid';
  const typedGroups = text.match(/\d+/gu) ?? [];
  const digits = typedGroups.join('');
  let country = 0;
  if (text.includes('+')) {
    if (!digits.startsWith('91')) return 'invalid';
    country = 2;
  } else if (digits.startsWith('0091')) country = 4;
  else if (/^91(?:\d{10}|0\d{10})$/u.test(digits)) country = 2;
  let groups = withoutFirst(typedGroups, country);
  const trunk = groups[0]?.startsWith('0') === true;
  if (trunk) groups = withoutFirst(groups, 1);
  const national = groups.join('');
  if (!/^[6-9]\d{9}$/u.test(national)) return 'invalid';
  const [first = ''] = groups;
  if (groups.length > 1 && first.length <= 4) return 'landline_like';
  // Landlines are dialled with a 0 in front; no area code begins with 9, so only 09… is a mobile for certain.
  if (trunk && !national.startsWith('9')) return 'landline_like';
  if (CG_STD_CODES.some((code) => national.startsWith(code)) && (trunk || !plainOk)) return 'landline_like';
  return { phone: `+91${national}` };
}

/** A cell may hold two numbers ("98765 43210 / 0771-2234567"): the first one that is a mobile for certain. */
function readCell(raw: string, plainOk: boolean): Reading {
  const readings = raw
    .normalize('NFKC')
    .split(/[/,;|&\n]|\bor\b/iu)
    .map((part) => readNumber(part, plainOk));
  const mobile = readings.find((r) => typeof r === 'object');
  return mobile ?? (readings.includes('landline_like') ? 'landline_like' : 'invalid');
}

/** An Indian mobile number in the ways people write it, as `+91…`; null when the cell holds none for certain. */
export function readMobile(raw: string, opts: { plainOk?: boolean } = {}): string | null {
  const reading = readCell(raw, opts.plainOk === true);
  return typeof reading === 'object' ? reading.phone : null;
}

export type PhoneColumn =
  | { ok: false }
  | {
      ok: true;
      phones: string[];
      rows: number;
      blank: number;
      /** No mobile number for certain; nobody is written to. `landlineLike` of them read like a landline of this state. */
      invalid: number;
      landlineLike: number;
      duplicate: number;
    };

const HEADER_ROWS = 20;
const headerKey = (cell: string) =>
  cell
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/**
 * The numbers of the column with this name; nothing else of the sheet is kept. The header may stand under a title. `plainOk` also takes
 * numbers that begin like an area code of this state when they have neither a 0 in front nor a gap after the code: many real mobile
 * numbers of Chhattisgarh do (77…, 78…), and only a person who knows the list can say so.
 */
export function readPhoneColumn(
  records: readonly (readonly string[])[],
  column: string,
  opts: { plainOk?: boolean } = {},
): PhoneColumn {
  const wanted = headerKey(column);
  const at = records.slice(0, HEADER_ROWS).findIndex((r) => r.some((cell) => headerKey(cell) === wanted));
  if (at < 0 || wanted === '') return { ok: false };
  const index = (records[at] ?? []).findIndex((cell) => headerKey(cell) === wanted);
  const phones = new Set<string>();
  const out = { rows: 0, blank: 0, invalid: 0, landlineLike: 0, duplicate: 0 };
  for (const record of records.slice(at + 1)) {
    if (record.every((cell) => cell.trim() === '')) continue;
    out.rows += 1;
    const cell = (record[index] ?? '').trim();
    if (cell === '') {
      out.blank += 1;
      continue;
    }
    const reading = readCell(cell, opts.plainOk === true);
    if (typeof reading !== 'object') {
      out.invalid += 1;
      if (reading === 'landline_like') out.landlineLike += 1;
    } else if (phones.has(reading.phone)) out.duplicate += 1;
    else phones.add(reading.phone);
  }
  return { ok: true, phones: [...phones], ...out };
}

// ── Templates ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The mark a catalogue entry carries when campaigns may send it. */
export interface CampaignTemplate {
  audiences: readonly CampaignAudience[];
  /** Its picture, one per language: `apps/web/public/wa/<image>-<en|hi>.png`. Goes with `header: 'image'`. */
  image?: string;
}

/** The campaign mark of a template key; null for every template that belongs to an event. */
export function campaignTemplate(key: string): CampaignTemplate | null {
  if (!isWhatsAppTemplateKey(key)) return null;
  const def = WHATSAPP_TEMPLATES[key];
  return 'campaign' in def ? def.campaign : null;
}

export const campaignTemplateKeys = (): WhatsAppTemplateKey[] =>
  (Object.keys(WHATSAPP_TEMPLATES) as WhatsAppTemplateKey[]).filter((key) => campaignTemplate(key) !== null);

/** The picture of a campaign message, from the website's own address (Meta fetches it at the send). */
export const campaignImageUrl = (image: string, locale: 'en' | 'hi'): string =>
  `https://mechdost.com/wa/${image}-${locale}.png`;
