/**
 * Support first-reply SLA (design 2026-11-15 "Support next tier", item 4; spec 09). The target is a number of
 * working minutes inside the support hours (admin settings, IST wall clock, every day of the week): a request that
 * arrives outside the hours starts counting at the next opening. IST has no DST, so the arithmetic is exact.
 */
import { istDateString, istStartOfDay } from './time';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

export interface SupportHours {
  /** Opening, minutes after IST midnight (9:00 = 540). */
  startMinute: number;
  /** Closing, minutes after IST midnight (21:00 = 1260); after the opening. */
  endMinute: number;
}

export const DEFAULT_SUPPORT_HOURS: SupportHours = { startMinute: 540, endMinute: 1260 };
export const DEFAULT_FIRST_REPLY_MINUTES = 120;

/** The two admin settings behind the public "Support: 9 am – 9 pm, every day" line (founder 2026-12-20). */
export const SUPPORT_HOURS_KEYS = ['support.hours_start_minute', 'support.hours_end_minute'] as const;

export function isSupportHoursKey(key: string): boolean {
  return (SUPPORT_HOURS_KEYS as readonly string[]).includes(key);
}

/** The hours the public `GET /v1/site/support-hours` answered; a missing, malformed or impossible answer is the default. */
export function readSupportHours(body: unknown): SupportHours {
  if (typeof body !== 'object' || body === null) return DEFAULT_SUPPORT_HOURS;
  const b = body as Record<string, unknown>;
  return typeof b.startMinute === 'number' && typeof b.endMinute === 'number'
    ? sanitiseHours({ startMinute: b.startMinute, endMinute: b.endMinute })
    : DEFAULT_SUPPORT_HOURS;
}

/**
 * A minute after IST midnight as a short clock in words: English "9 am", "9:30 pm"; Hindi "सुबह 9 बजे", "रात 9:30 बजे".
 * 1440 (closing at midnight) reads as 12 at night. Pure, so the footer and the pages say it the same way.
 */
export function clockWords(minute: number, locale: 'en' | 'hi'): string {
  const hour24 = Math.floor(minute / 60) % 24;
  const min = minute % 60;
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const clock = min === 0 ? String(hour12) : `${String(hour12)}:${String(min).padStart(2, '0')}`;
  if (locale === 'en') return `${clock} ${hour24 < 12 ? 'am' : 'pm'}`;
  const part = hour24 < 4 ? 'रात' : hour24 < 12 ? 'सुबह' : hour24 < 16 ? 'दोपहर' : hour24 < 19 ? 'शाम' : 'रात';
  return `${part} ${clock} बजे`;
}

/** Hours that cannot work (empty or inverted window) fall back to the defaults instead of looping or never ending. */
export function sanitiseHours(hours: SupportHours): SupportHours {
  const ok =
    Number.isInteger(hours.startMinute) &&
    Number.isInteger(hours.endMinute) &&
    hours.startMinute >= 0 &&
    hours.endMinute <= 1440 &&
    hours.startMinute < hours.endMinute;
  return ok ? hours : DEFAULT_SUPPORT_HOURS;
}

/** The instant `minutes` working minutes after `from`, counting only inside the support hours (IST). */
export function addWorkingMinutes(from: Date, minutes: number, hoursIn: SupportHours): Date {
  const hours = sanitiseHours(hoursIn);
  let remaining = Math.max(0, minutes) * MINUTE_MS;
  let cursor = from.getTime();
  // At most one pass per day; the setting caps the target at 1,440 minutes, so a few passes suffice.
  for (let guard = 0; guard < 400; guard++) {
    const dayStart = istStartOfDay(istDateString(new Date(cursor))).getTime();
    const open = dayStart + hours.startMinute * MINUTE_MS;
    const close = dayStart + hours.endMinute * MINUTE_MS;
    if (cursor < open) cursor = open;
    if (cursor >= close) {
      cursor = dayStart + DAY_MS + hours.startMinute * MINUTE_MS;
      continue;
    }
    const available = close - cursor;
    if (remaining <= available) return new Date(cursor + remaining);
    remaining -= available;
    cursor = dayStart + DAY_MS + hours.startMinute * MINUTE_MS;
  }
  return new Date(cursor + remaining);
}

export const SLA_STATES = ['met', 'on_track', 'overdue'] as const;
export type SlaState = (typeof SLA_STATES)[number];

/** `met` once staff have replied to the customer, else `overdue` after the deadline, else `on_track`. */
export function firstReplySla(now: Date, due: Date, firstRepliedAt: Date | null): SlaState {
  if (firstRepliedAt) return 'met';
  return now.getTime() > due.getTime() ? 'overdue' : 'on_track';
}
