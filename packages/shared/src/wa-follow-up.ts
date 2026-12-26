/**
 * Follow-ups inside WhatsApp's free 24 hour window (founder 2026-12-27; spec 18 "Follow-ups"). Pure rules: no clock, no
 * database. A "cycle" begins at a person's last message; at most two follow-ups belong to it.
 */
import { istDateString, istParts, istStartOfDay } from './time';

const HOUR = 3_600_000;
/** India time, both ends: nothing before 09:00 or from 21:00 on. */
const FROM_HOUR = 9;
const TO_HOUR = 21;
/** The second is aimed at two hours before the window closes, and nothing is sent in its last 30 minutes. */
const SECOND_AT_MS = 22 * HOUR;
export const WA_FOLLOW_UP_LAST_MS = 23.5 * HOUR;
/** A first one that waited for the morning is not followed at once by the second. */
export const WA_FOLLOW_UP_GAP_MS = 4 * HOUR;
export const WA_FOLLOW_UPS_PER_DAY = 2;
export const WA_FOLLOW_UPS_PER_WEEK = 4;

export type FollowUpNumber = 1 | 2;
export const WA_FOLLOW_UP_TOPICS = ['join_link', 'join_account', 'join_form', 'part'] as const;
export type FollowUpTopic = (typeof WA_FOLLOW_UP_TOPICS)[number];

/** Why one was not sent. Codes only (hard rule 16). */
export const WA_FOLLOW_UP_REASONS = [
  'applied',
  'reached_goal',
  'opted_out',
  'said_no',
  'human',
  'staff_replied',
  'replied',
  'staff_or_partner',
  'form_reminder',
  'ceiling',
  'limit_day',
  'limit_week',
  'auto_greeting',
  'no_topic',
  'quiet_hours',
  'bad_text',
  'model_down',
  'capped',
  'switched_off',
  'send_failed',
] as const;
export type FollowUpReason = (typeof WA_FOLLOW_UP_REASONS)[number];

export function withinSendingHours(now: Date): boolean {
  const { hour } = istParts(now);
  return hour >= FROM_HOUR && hour < TO_HOUR;
}

/** `from` itself when allowed, else the next 09:00 in India. */
function nextAllowed(from: Date): Date {
  if (withinSendingHours(from)) return from;
  const day = istStartOfDay(istDateString(from)).getTime();
  return new Date(day + (istParts(from).hour < FROM_HOUR ? 0 : 24 * HOUR) + FROM_HOUR * HOUR);
}

/** The slot of one follow-up; null when the night covers what is left of the window. */
export function followUpSlot(
  cycleAt: Date,
  number: FollowUpNumber,
  delayMin: number,
): { from: Date; until: Date } | null {
  const from = nextAllowed(new Date(cycleAt.getTime() + (number === 1 ? delayMin * 60_000 : SECOND_AT_MS)));
  const until = new Date(cycleAt.getTime() + WA_FOLLOW_UP_LAST_MS);
  return from <= until ? { from, until } : null;
}

/** From the second one's time on, only the second is left: the two are never sent back to back. */
export const followUpNumber = (cycleAt: Date, now: Date): FollowUpNumber =>
  now.getTime() - cycleAt.getTime() >= SECOND_AT_MS ? 2 : 1;

/** Which follow-up may go out at `now`, or null. */
export function followUpDue(input: {
  cycleAt: Date;
  now: Date;
  delayMin: number;
  firstSentAt: Date | null;
}): FollowUpNumber | null {
  const { cycleAt, now, firstSentAt } = input;
  if (!withinSendingHours(now)) return null;
  const number = followUpNumber(cycleAt, now);
  const slot = followUpSlot(cycleAt, number, input.delayMin);
  if (!slot || now < slot.from || now > slot.until) return null;
  if (number === 2 && firstSentAt && now.getTime() - firstSentAt.getTime() < WA_FOLLOW_UP_GAP_MS) return null;
  return number;
}

/** Meta counts the free replies by calendar month; ours is counted in India time. */
export const freeFormMonthStart = (now: Date): Date => istStartOfDay(`${istDateString(now).slice(0, 7)}-01`);

/** The pictures of a first follow-up, under `apps/web/public/wa/`. The joining pictures exist in Hindi only. */
export const WA_FOLLOW_UP_BANNERS = {
  join_link: { en: 'outreach/mechanic-inside-hi.png', hi: 'outreach/mechanic-inside-hi.png' },
  join_account: { en: 'outreach/mechanic-form-hi.png', hi: 'outreach/mechanic-form-hi.png' },
  join_form: { en: 'outreach/mechanic-form-hi.png', hi: 'outreach/mechanic-form-hi.png' },
  offer: { en: 'offers/launch-en.png', hi: 'offers/launch-hi.png' },
} as const;

/** The code in our own link that says which message was opened: random, never made from anything about the person. */
export const WA_LINK_CODE = /^[A-Za-z0-9_-]{22}$/u;
export const WA_LINK_CODE_PARAM = 'w';
export const WA_LINK_CODE_DAYS = 7;
export const WA_LINK_OPEN_PATH = '/v1/wa-links/open';
