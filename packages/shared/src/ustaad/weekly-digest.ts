/**
 * When the weekly summary of the Mechanic Network goes out (spec 23 § 12; setting `ustaad.notify.digest`; founder 2026-12-24).
 * Pure: the worker passes the clock. It covers the last full week, Monday to Sunday in India, and is written on Monday from
 * 09:00; Tuesday is the catch-up day when the worker was down on Monday. Never between 21:00 and 09:00 (the engagement quiet
 * hours). The ISO week is part of the notice's dedupe key, so a member hears it once.
 */
import { inEngagementQuietHours } from '../engagement';
import { istDateString, istStartOfDay } from '../time';

const DAY_MS = 86_400_000;

/**
 * Visits are written down since the release of 25 December 2026; before it most members only had the day they joined. A visit from
 * before this moment is not known, so answers, replies and questions count from here at the earliest: the first summary (Monday
 * 28 December) says less rather than repeat what somebody has already read. Move it to the day after the release if that is later.
 */
export const DIGEST_VISITS_KNOWN_FROM = new Date('2026-12-26T00:00:00+05:30');

export interface DigestWeek {
  /** ISO week of the days covered: `2026-W52`. */
  key: string;
  /** Monday 00:00 IST. */
  from: Date;
  /** The next Monday 00:00 IST (exclusive). */
  to: Date;
}

/** The week to summarise now, or null when it is not the time. */
export function digestWeekDue(now: Date): DigestWeek | null {
  if (inEngagementQuietHours(now)) return null;
  const today = istStartOfDay(istDateString(now));
  // Weekday in India: the IST calendar date read as a UTC date (0 = Sunday).
  const weekday = new Date(`${istDateString(now)}T00:00:00Z`).getUTCDay();
  if (weekday !== 1 && weekday !== 2) return null;
  const to = new Date(today.getTime() - (weekday - 1) * DAY_MS);
  const from = new Date(to.getTime() - 7 * DAY_MS);
  return { key: isoWeekKey(from), from, to };
}

/** ISO 8601: a week belongs to the year of its Thursday, and week 1 holds the year's first Thursday. */
function isoWeekKey(monday: Date): string {
  const thursday = new Date(`${istDateString(new Date(monday.getTime() + 3 * DAY_MS))}T00:00:00Z`);
  const year = thursday.getUTCFullYear();
  const week = 1 + Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / (7 * DAY_MS));
  return `${String(year)}-W${String(week).padStart(2, '0')}`;
}

/** What a member missed, as counts. */
export interface DigestCounts {
  /** New answers to their questions since they were last in the network. */
  answers: number;
  /** New replies on their posts and comments since then. */
  replies: number;
  /** Likes on their posts in the whole week that no other notice told them about. */
  likes: number;
  /** New questions in their trade in their city since then. */
  questions: number;
}

export const DIGEST_PARTS = [
  'answers',
  'replies',
  'likes',
  'questions',
] as const satisfies readonly (keyof DigestCounts)[];
