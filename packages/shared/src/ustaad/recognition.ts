/**
 * Area leaderboard and Ustaad of the Month (founder 2026-12-08; spec 23 § 9.7, § 9.8). Pure helpers shared by the
 * repository, the API and the web: IST calendar months, the stable ranking, cursor pages over a ranked list, the
 * shortlist exclusion rule and the public initials. Hunar Points are never money and never Coins (§ 9.1 lock); the
 * winner's Coins are a discount-only staff grant (spec 20).
 */
import { istParts } from '../time';

const IST_OFFSET_MS = 330 * 60 * 1000;
const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** `YYYY-MM` of the IST calendar month an instant falls in. */
export function istMonthOf(at: Date): string {
  const p = istParts(at);
  return `${String(p.year)}-${String(p.month).padStart(2, '0')}`;
}

function parseMonth(month: string): { y: number; m: number } {
  const hit = MONTH_RE.exec(month);
  if (!hit?.[1] || !hit[2]) throw new RangeError(`Invalid month: ${month}`);
  return { y: Number(hit[1]), m: Number(hit[2]) };
}

export const isIstMonth = (month: string): boolean => MONTH_RE.test(month);

/** The UTC instant the IST month starts (inclusive). */
export function istMonthStartUtc(month: string): Date {
  const { y, m } = parseMonth(month);
  return new Date(Date.UTC(y, m - 1, 1) - IST_OFFSET_MS);
}

/** The UTC instant the IST month ends (exclusive: the next month's start). */
export function istMonthEndUtc(month: string): Date {
  const { y, m } = parseMonth(month);
  return new Date(Date.UTC(y, m, 1) - IST_OFFSET_MS);
}

export function previousIstMonth(month: string): string {
  const { y, m } = parseMonth(month);
  return m === 1 ? `${String(y - 1)}-12` : `${String(y)}-${String(m - 1).padStart(2, '0')}`;
}

/** Whole months from `from` to `to` (`2026-11` → `2027-01` = 2). */
export function monthsBetween(from: string, to: string): number {
  const a = parseMonth(from);
  const b = parseMonth(to);
  return (b.y - a.y) * 12 + (b.m - a.m);
}

/** True once the IST month is over. */
export function isClosedIstMonth(month: string, now: Date): boolean {
  return now.getTime() >= istMonthEndUtc(month).getTime();
}

/** First day of the month as the `date` column stores it. */
export const monthDate = (month: string): string => `${month}-01`;

// ── Ranking ──────────────────────────────────────────────────────────────────────────────────────────────────

export interface BoardInput {
  memberId: string;
  points: number;
}
export interface RankedRow extends BoardInput {
  rank: number;
}

/**
 * Points high to low; equal points by member id (uuid v7: who joined first), so the order never changes between
 * requests. Ranks are distinct positions (1, 2, 3 …); the screen says how ties are broken.
 */
export function rankBoard(rows: readonly BoardInput[]): RankedRow[] {
  return [...rows]
    .sort((x, y) => y.points - x.points || (x.memberId < y.memberId ? -1 : x.memberId > y.memberId ? 1 : 0))
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

const encodePos = (n: number) => `p${String(n)}`;
function decodePos(cursor: string | undefined): number {
  if (!cursor) return 0;
  const hit = /^p(\d{1,4})$/.exec(cursor);
  return hit?.[1] ? Number(hit[1]) : 0;
}

/** One page of a ranked list; the cursor is a position, a forged one reads as the first page. */
export function sliceBoard<T>(
  ranked: readonly T[],
  cursor: string | undefined,
  limit: number,
): { items: T[]; nextCursor: string | null } {
  const from = Math.min(decodePos(cursor), ranked.length);
  const items = ranked.slice(from, from + limit);
  const next = from + items.length;
  return { items, nextCursor: next < ranked.length ? encodePos(next) : null };
}

// ── Shortlist ────────────────────────────────────────────────────────────────────────────────────────────────

export const SHORTLIST_EXCLUSIONS = ['strike', 'sanction', 'recent_winner', 'few_active_days'] as const;
export type ShortlistExclusion = (typeof SHORTLIST_EXCLUSIONS)[number];

/** Why a board member cannot be picked this month, or null (research: docs/research/ustaad-recognition.md). */
export function shortlistExclusion(c: {
  activeStrikes: number;
  sanctionedThisMonth: boolean;
  /** Months since the member last won anywhere, null when never. */
  monthsSinceLastWin: number | null;
  activeDays: number;
  noRepeatMonths: number;
  minActiveDays: number;
}): ShortlistExclusion | null {
  if (c.activeStrikes > 0) return 'strike';
  if (c.sanctionedThisMonth) return 'sanction';
  // Already won this month (in another city): never twice (security review 2026-12-08; unique index too).
  if (c.monthsSinceLastWin === 0) return 'recent_winner';
  // "Within N months" includes the Nth.
  if (c.noRepeatMonths > 0 && c.monthsSinceLastWin !== null && c.monthsSinceLastWin <= c.noRepeatMonths)
    return 'recent_winner';
  if (c.minActiveDays > 0 && c.activeDays < c.minActiveDays) return 'few_active_days';
  return null;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const firstGrapheme = (w: string): string =>
  graphemes.segment(w)[Symbol.iterator]().next().value?.segment ?? '';

/** "Ramesh Kumar Sahu" → "R. K. S.": what the public sees until the winner agrees to show their name. */
export function recognitionInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/u)
    .filter(Boolean)
    .map((w) => `${firstGrapheme(w)}.`)
    .join(' ');
}

/** Why the viewer has no rank on a board (the screen says what to do). */
export const BOARD_UNLISTED_REASONS = [
  'not_verified',
  'no_directory_consent',
  'restricted',
  'below_min',
  'official',
  'other_city',
] as const;
export type BoardUnlistedReason = (typeof BOARD_UNLISTED_REASONS)[number];

export const BOARD_PERIODS = ['month', 'all'] as const;
export type BoardPeriod = (typeof BOARD_PERIODS)[number];

/** Whether the public may see the winner's name and photo. */
export const MONTH_PUBLIC_CONSENT = ['asked', 'granted', 'declined'] as const;
export type MonthPublicConsent = (typeof MONTH_PUBLIC_CONSENT)[number];
