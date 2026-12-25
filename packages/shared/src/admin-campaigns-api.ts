/**
 * Admin → Notifications → Campaigns (founder 2026-12-25; spec 08, spec 10 "Campaigns"). Owners only. Every answer carries counts and codes:
 * no number of a recipient, not even a masked one, is ever part of it.
 */
import { z } from 'zod';
import { VersionInt } from './version';
import {
  CAMPAIGN_HOLDS,
  CAMPAIGN_AUDIENCES,
  CAMPAIGN_BATCH_MAX,
  CAMPAIGN_BATCH_MIN,
  CAMPAIGN_CONSENT_BASES,
  CAMPAIGN_EVENT_KINDS,
  CAMPAIGN_KEY,
  CAMPAIGN_REASONS,
  CAMPAIGN_STATUSES,
  RECIPIENT_REASON,
} from './whatsapp-campaign';

const Count = z.number().int().min(0);
/** A real day: 2026-02-30 is refused here, not by the database. */
const Day = z.iso.date();
const Locale = z.enum(['en', 'hi']);
const When = z.string().nullable();

/** `sent`, `delivered` and `read` count what happened, so somebody who read it and then wrote STOP is in both `read` and `optedOut`. */
const Counts = z.object({
  total: Count,
  pending: Count,
  queued: Count,
  sent: Count,
  delivered: Count,
  read: Count,
  /** Not on WhatsApp stands apart: the number is old, nobody minded and nothing went wrong. */
  failed: Count,
  notOnWhatsApp: Count,
  optedOut: Count,
  skipped: Count,
});
export type CampaignCounts = z.infer<typeof Counts>;

const Summary = z.object({
  id: z.uuid(),
  key: z.string().regex(CAMPAIGN_KEY),
  title: z.string(),
  template: z.string(),
  audience: z.enum(CAMPAIGN_AUDIENCES),
  language: Locale,
  status: z.enum(CAMPAIGN_STATUSES),
  reason: z.enum(CAMPAIGN_REASONS).nullable(),
  counts: Counts,
  startedAt: When,
  endedAt: When,
  createdAt: z.string(),
  version: VersionInt,
});
export type CampaignSummary = z.infer<typeof Summary>;

const TemplateOption = z.object({
  key: z.string(),
  audiences: z.array(z.enum(CAMPAIGN_AUDIENCES)),
  params: z.array(z.string()),
  /** The languages it exists in: one or both. */
  languages: z.array(Locale).min(1),
  /** Meta's answer per language as last saved: approved, pending, rejected, paused …; `missing` when Meta has none; `unknown` before the first sync. */
  status: z.object({ en: z.string(), hi: z.string() }),
});

const Pace = {
  batchSize: z.number().int().min(CAMPAIGN_BATCH_MIN).max(CAMPAIGN_BATCH_MAX),
  windowFromHour: z.number().int().min(9).max(20),
  windowToHour: z.number().int().min(10).max(21),
  skipDates: z.array(Day).max(31),
};

export const CampaignListDto = z.object({
  items: z.array(Summary),
  templates: z.array(TemplateOption),
  /** What a new campaign starts with (Admin → Settings). */
  defaults: z.object({
    batchSize: Pace.batchSize,
    windowFromHour: Pace.windowFromHour,
    windowToHour: Pace.windowToHour,
  }),
});
export type CampaignList = z.infer<typeof CampaignListDto>;

const Message = z.object({
  image: z.string().nullable(),
  body: z.string(),
  footer: z.string(),
  button: z.object({ label: z.string(), url: z.string() }).nullable(),
});

const HistoryEvent = z.object({
  id: z.uuid(),
  kind: z.enum(CAMPAIGN_EVENT_KINDS),
  to: z.enum(CAMPAIGN_STATUSES).nullable(),
  reason: z.enum(CAMPAIGN_REASONS).nullable(),
  /** Meta's code or our own (`meta_131048`), never a text. */
  detail: z.string().regex(RECIPIENT_REASON).nullable(),
  batch: z.number().int().nullable(),
  count: Count.nullable(),
  at: z.string(),
  /** The staff member who did it, by name when they have one; `system` = nobody pressed. */
  by: z.string().nullable(),
  system: z.boolean(),
});

export const CAMPAIGN_START_PROBLEMS = [
  'no_list',
  'nobody_left',
  'not_tested',
  'offer_off',
  'template_not_approved',
  'template_over',
] as const;

export const CampaignDetailDto = Summary.extend({
  consentBasis: z.enum(CAMPAIGN_CONSENT_BASES),
  consentNote: z.string(),
  ...Pace,
  templateValues: z.record(z.string(), z.string()),
  templateStatus: z.object({ en: z.string(), hi: z.string() }),
  /** null = the message does not exist in this language. */
  message: z.object({ en: Message.nullable(), hi: Message.nullable() }),
  /** The last day its words are true; nothing goes out after it. */
  lastDay: Day.nullable(),
  /** What still stands in the way of Start; empty = it can start. */
  startProblems: z.array(z.enum(CAMPAIGN_START_PROBLEMS)),
  lastBatchAt: When,
  nextBatchAt: When,
  /** Why no batch goes out although it is time: no room under Meta's daily limit, or Meta did not answer. */
  held: z.enum(CAMPAIGN_HOLDS).nullable(),
  /** What Meta's limit makes of the list: people a day (`NO_DAILY_LIMIT` = no limit), what campaigns may use of it, days, the last of them. */
  plan: z.object({
    dailyLimit: Count.nullable(),
    perDay: Count.nullable(),
    days: Count.nullable(),
    until: Day.nullable(),
    /** Who will not be reached before `lastDay` is over, at this pace. */
    unreached: Count.nullable(),
  }),
  /** For everybody on the list who can still get it or got it, before GST. */
  estimatePaise: Count,
  priceMillipaise: Count,
  failures: z.array(z.object({ reason: z.string().regex(RECIPIENT_REASON), count: Count })),
  skips: z.array(z.object({ reason: z.string().regex(RECIPIENT_REASON), count: Count })),
  events: z.array(HistoryEvent),
  createdBy: z.string().nullable(),
  startedBy: z.string().nullable(),
  /** The numbers of an imported list are deleted this many days after the end. */
  keepDays: z.number().int().min(1),
  listDeletedAt: When,
});
export type CampaignDetail = z.infer<typeof CampaignDetailDto>;

/** What the button of the message brought (the Links report's reading of its tags): people who allowed analytics. */
export const CampaignResultsDto = z.object({
  from: Day.nullable(),
  items: z.array(
    z.object({
      id: z.uuid(),
      visits: Count,
      visitors: Count,
      signUps: Count,
      mechanicApplications: Count,
      orders: Count,
    }),
  ),
});
export type CampaignResults = z.infer<typeof CampaignResultsDto>;

export const CampaignCreateDto = z
  .object({
    title: z.string().trim().min(3).max(80),
    template: z.string().max(64),
    templateValues: z.record(z.string().max(40), z.string().max(60)),
    audience: z.enum(CAMPAIGN_AUDIENCES),
    consentBasis: z.enum(CAMPAIGN_CONSENT_BASES),
    consentNote: z.string().trim().min(5).max(300),
    language: Locale,
    ...Pace,
  })
  .strict();
export type CampaignCreate = z.infer<typeof CampaignCreateDto>;

export const CampaignEditDto = z.object({ version: VersionInt, ...Pace }).strict();
export type CampaignEdit = z.infer<typeof CampaignEditDto>;

/** What staff press. `build` makes the list of customers who agreed to offers; an imported list comes from the command line. */
export const CAMPAIGN_ACTIONS = ['build', 'start', 'pause', 'resume', 'stop'] as const;
export type CampaignAction = (typeof CAMPAIGN_ACTIONS)[number];
/** The version the person saw; Pause and End work without it, because nothing may stand in their way. */
export const CampaignActionDto = z.object({ version: VersionInt.optional() }).strict();
export const CampaignTestDto = z.object({ language: Locale }).strict();
