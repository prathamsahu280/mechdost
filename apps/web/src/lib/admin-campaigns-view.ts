import type { CampaignAction, CampaignDetail, CampaignSummary } from '@mechdost/shared/admin-campaigns-api';
import { CAMPAIGN_KEY } from '@mechdost/shared/whatsapp-campaign';
import type { BadgeTone } from './admin-status-tone';

/** What the Campaigns screens show, worked out without React (tests: apps/web/test/admin-campaigns.test.ts). */
export const CAMPAIGN_TONE: Record<CampaignSummary['status'], BadgeTone> = {
  draft: 'neutral',
  ready: 'info',
  sending: 'success',
  paused: 'warning',
  done: 'muted',
  stopped: 'muted',
};

/** The languages the message exists in, the one that is sent first. */
export const messageLanguages = (
  c: Pick<CampaignDetail, 'audience' | 'language' | 'message'>,
): ('en' | 'hi')[] =>
  (c.audience === 'imported_list' && c.language === 'hi'
    ? (['hi', 'en'] as const)
    : (['en', 'hi'] as const)
  ).filter((language) => c.message[language] !== null);

export type CampaignButton = CampaignAction | 'test';

/** The buttons of a campaign, the one main step first; the rest are quiet. No Start while something is in the way. */
export function campaignButtons(c: Pick<CampaignDetail, 'status' | 'audience' | 'startProblems'>): {
  main: CampaignButton | null;
  others: CampaignButton[];
} {
  switch (c.status) {
    case 'draft':
      return { main: c.audience === 'consenting_customers' ? 'build' : null, others: ['test', 'stop'] };
    case 'ready':
      // The one thing left to do is the test: then it is the main step.
      if (c.startProblems.length === 1 && c.startProblems[0] === 'not_tested')
        return { main: 'test', others: ['stop'] };
      return { main: c.startProblems.length === 0 ? 'start' : null, others: ['test', 'stop'] };
    case 'sending':
      return { main: 'pause', others: ['test', 'stop'] };
    case 'paused':
      return { main: c.startProblems.length === 0 ? 'resume' : null, others: ['test', 'stop'] };
    case 'done':
    case 'stopped':
      return { main: null, others: [] };
  }
}

const KNOWN_WHY = [
  'meta_131026',
  'meta_131049',
  'meta_131050',
  'meta_130403',
  'meta_130472',
  'send_unknown',
  'has_account',
  'has_application',
  'ordered_before',
  'reached_before',
  'consent_gone',
  'campaign_stopped',
  'not_queued',
] as const;
type KnownWhy = (typeof KNOWN_WHY)[number];

/** Our words for a reason code; Meta's other codes keep their number, so that they can be looked up. */
export function whyOf(
  reason: string,
): { key: `why_${KnownWhy}` } | { key: 'why_code' | 'why_other'; code: string } {
  const known = KNOWN_WHY.find((k) => k === reason);
  if (known) return { key: `why_${known}` };
  return reason.startsWith('meta_')
    ? { key: 'why_code', code: reason.slice('meta_'.length) }
    : { key: 'why_other', code: reason };
}

const META_STATUS = ['approved', 'pending', 'rejected', 'paused', 'disabled', 'missing', 'unknown'] as const;
/** Meta's word for the state of a template; one we have no words for is not approved, so it reads as "waiting". */
export const metaStatusKey = (status: string): `meta_${(typeof META_STATUS)[number]}` =>
  `meta_${META_STATUS.find((s) => s === status) ?? 'pending'}`;

/** `86310` thousandths of a paisa as rupees with Meta's four decimals. */
export const messagePrice = (millipaise: number): string =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(millipaise / 100_000);

export const hourLabel = (hour: number): string => `${String(hour).padStart(2, '0')}:00`;

/** "2027-01-26, 2027-02-01" as days; null when one of them is not a real day or there are too many. */
export function readDays(text: string): string[] | null {
  const days = [
    ...new Set(
      text
        .split(/[\s,]+/u)
        .map((d) => d.trim())
        .filter((d) => d !== ''),
    ),
  ].sort();
  const real = (d: string) =>
    /^\d{4}-\d{2}-\d{2}$/u.test(d) &&
    !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) &&
    new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
  return days.length <= 31 && days.every(real) ? days : null;
}

export interface Pace {
  batchSize: number;
  windowFromHour: number;
  windowToHour: number;
  skipDates: string[];
}
export type PaceProblem = 'err_batch' | 'err_hours' | 'err_skip';

/** The fields of size, hours and days as numbers, or the first thing that is wrong with them. */
export function readPace(
  f: { batch: string; from: string; to: string; skip: string },
  limits: { min: number; max: number },
): { ok: true; pace: Pace } | { ok: false; problem: PaceProblem } {
  const batchSize = /^\d{1,4}$/u.test(f.batch.trim()) ? Number(f.batch) : NaN;
  if (!(batchSize >= limits.min && batchSize <= limits.max)) return { ok: false, problem: 'err_batch' };
  const [windowFromHour, windowToHour] = [Number(f.from), Number(f.to)];
  if (windowFromHour >= windowToHour) return { ok: false, problem: 'err_hours' };
  const skipDates = readDays(f.skip);
  if (skipDates === null) return { ok: false, problem: 'err_skip' };
  return { ok: true, pace: { batchSize, windowFromHour, windowToHour, skipDates } };
}

/**
 * The command that imports the list, ready to copy; null for a name the API would never give. The name is all it takes from the campaign:
 * a person pastes this into a shell, so nothing anybody typed may stand in it (security review 2026-12-25).
 */
export const importCommand = (key: string): string | null =>
  CAMPAIGN_KEY.test(key)
    ? `pnpm db:outreach:import --campaign ${key} --file "C:/mechdost-lists/list.csv" --phone-column "Mobile Number" --staff-phone +91XXXXXXXXXX`
    : null;
