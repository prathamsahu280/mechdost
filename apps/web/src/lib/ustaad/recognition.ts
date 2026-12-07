/**
 * Area leaderboard and Ustaad of the Month on the web (founder 2026-12-08; spec 23 § 9.7, § 9.8). Pure helpers
 * (addresses, the "why am I not listed" action, the medal of a rank) plus the calls: real sign-in builds call the
 * API (answers checked with the shared schemas); the browser demo answers with labelled sample data.
 */
import {
  BoardCitiesDto,
  BoardDto,
  MemberMonthBadgesDto,
  MonthHistoryDto,
  MyMonthAwardDto,
  type Board,
  type MonthWinner,
  type MyMonthAward,
} from '@mechdost/shared/ustaad/dto/recognition';
import type { BoardPeriod, BoardUnlistedReason } from '@mechdost/shared/ustaad/recognition';
import { AUTH_MODE } from '../auth/mode';
import { localePath } from '../locale-path';
import type { ApiResult } from '../orders-api';
import { authed } from './staff-reader';

export type BoardScope = 'city' | 'area';
export interface BoardFilters {
  period: BoardPeriod;
  scope: BoardScope;
  city: string | null;
}

/** The board's filters from the address (anything unknown reads as the default). */
export function parseBoardFilters(q: { period?: string; scope?: string; city?: string }): BoardFilters {
  return {
    period: q.period === 'all' ? 'all' : 'month',
    scope: q.scope === 'area' ? 'area' : 'city',
    city: q.city && /^[A-Z]{3}$/.test(q.city) ? q.city : null,
  };
}

/** The page address for a set of filters (defaults left out, so links stay short). */
export function boardHref(f: BoardFilters, locale: string): string {
  const p = new URLSearchParams();
  if (f.period !== 'month') p.set('period', f.period);
  if (f.scope !== 'city') p.set('scope', f.scope);
  if (f.city) p.set('city', f.city);
  const qs = p.toString();
  return localePath(`/ustaad/leaderboard${qs ? `?${qs}` : ''}`, locale);
}

/** The API query of a board page. */
export function boardQuery(f: BoardFilters, cursor?: string | null): string {
  const p = new URLSearchParams({ period: f.period });
  if (f.city) p.set('city', f.city);
  if (f.scope === 'area') p.set('pin', 'mine');
  if (cursor) p.set('cursor', cursor);
  return `/ustaad/leaderboard?${p.toString()}`;
}

/** The one next action for a viewer who is not on the board (empty states have one action, hard rule 2). */
export type UnlistedActionKey = 'action_verify' | 'action_choices' | 'action_answer' | 'action_standing';

export function unlistedAction(reason: BoardUnlistedReason): { key: UnlistedActionKey; href: string } | null {
  switch (reason) {
    case 'not_verified':
      return { key: 'action_verify', href: '/ustaad/me/verify' };
    case 'no_directory_consent':
      return { key: 'action_choices', href: '/ustaad/me' };
    case 'below_min':
      return { key: 'action_answer', href: '/ustaad/ask' };
    case 'restricted':
      return { key: 'action_standing', href: '/ustaad/me/standing' };
    case 'official':
    case 'other_city':
      return null;
  }
}

/** The medal metal of the top three (the approved medal colours, decision 2026-11-30), none below. */
export function rankMetal(rank: number): 'gold' | 'silver' | 'bronze' | null {
  return rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : null;
}

/** "11/2026"-free month words: the locale's month and year ("November 2026" / "नवंबर 2026"). */
export function monthWords(month: string, locale: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, 1)));
}

// ── Calls ────────────────────────────────────────────────────────────────────────────────────────────────────

const real = AUTH_MODE === 'firebase';
const ok = <T>(data: T): ApiResult<T> => ({ ok: true, data });

export function fetchBoard(
  locale: string,
  f: BoardFilters,
  cursor?: string | null,
): Promise<ApiResult<Board>> {
  if (!real) return Promise.resolve(ok(demoBoard(f)));
  return authed(locale, boardQuery(f, cursor), BoardDto);
}

export function fetchBoardCities(locale: string) {
  if (!real)
    return Promise.resolve(ok({ items: [{ code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' }], mine: 'RPR' }));
  return authed(locale, '/ustaad/leaderboard/cities', BoardCitiesDto);
}

export function fetchWinners(locale: string, cursor?: string | null) {
  if (!real) return Promise.resolve(ok({ items: [] as MonthWinner[], nextCursor: null as string | null }));
  return authed(
    locale,
    `/ustaad/month/winners${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
    MonthHistoryDto,
  );
}

export function fetchMemberMonths(locale: string, memberId: string) {
  if (!real)
    return Promise.resolve(
      ok({ items: [] as { month: string; city: { code: string; name: string; nameHi: string | null } }[] }),
    );
  return authed(locale, `/ustaad/members/${encodeURIComponent(memberId)}/month-awards`, MemberMonthBadgesDto);
}

export function fetchMyAward(locale: string): Promise<ApiResult<MyMonthAward>> {
  if (!real) return Promise.resolve(ok({ award: null }));
  return authed(locale, '/ustaad/me/month-award', MyMonthAwardDto);
}

export function answerMyAward(locale: string, awardId: string, granted: boolean, expectedVersion: number) {
  return authed(locale, `/ustaad/me/month-award/${encodeURIComponent(awardId)}/consent`, MyMonthAwardDto, {
    method: 'PUT',
    body: { granted, expectedVersion },
  });
}

/** Labelled sample data for the browser demo (staff preview without an API). */
function demoBoard(f: BoardFilters): Board {
  const people = [
    ['Ramesh Sahu', 'रमेश साहू', 'Pandri', 'पंडरी', 84],
    ['Suresh Verma', 'सुरेश वर्मा', 'Telibandha', 'तेलीबांधा', 61],
    ['Anil Yadav', 'अनिल यादव', 'Shankar Nagar', 'शंकर नगर', 40],
  ] as const;
  return {
    period: f.period,
    month: f.period === 'month' ? '2026-12' : null,
    city: { code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' },
    area: null,
    items: people.map(([n, nh, a, ah, h], i) => ({
      rank: i + 1,
      hunar: f.period === 'all' ? h * 4 : h,
      member: {
        id: `0190a000-0000-7000-8000-00000000000${String(i + 1)}`,
        handle: n.toLowerCase().replace(' ', '_'),
        displayName: n,
        displayNameHi: nh,
        track: 'ustaad',
        level: 'pakka',
        verified: true,
        official: false,
        areaLabel: a,
        areaLabelHi: ah,
        photoMediaId: null,
      },
    })),
    nextCursor: null,
    me: { rank: null, hunar: 0, reason: 'below_min' },
    minHunar: 1,
    areaMissing: false,
  };
}

export const isDemoRecognition = !real;
