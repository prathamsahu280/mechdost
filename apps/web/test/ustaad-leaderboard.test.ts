/**
 * Area leaderboard and Ustaad of the Month on the web (founder 2026-12-08; spec 23 § 9.7, § 9.8): addresses,
 * the one next action of an unlisted viewer, medals for the top three, the admin month list, and every string the
 * screens build from codes in both languages (hard rule 10).
 */
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import {
  BOARD_UNLISTED_REASONS,
  MONTH_PUBLIC_CONSENT,
  SHORTLIST_EXCLUSIONS,
} from '@mechdost/shared/ustaad/recognition';
import {
  boardHref,
  boardQuery,
  parseBoardFilters,
  rankMetal,
  unlistedAction,
} from '../src/lib/ustaad/recognition';
import { isMonthImageFormat, monthOptions } from '../src/lib/admin-ustaad-month';
import { consoleSectionsFor } from '../src/lib/admin-ustaad-console';

describe('board addresses', () => {
  it('reads unknown filters as the defaults', () => {
    expect(parseBoardFilters({ period: 'x', scope: 'y', city: 'raipur' })).toEqual({
      period: 'month',
      scope: 'city',
      city: null,
    });
    expect(parseBoardFilters({ period: 'all', scope: 'area', city: 'BHI' })).toEqual({
      period: 'all',
      scope: 'area',
      city: 'BHI',
    });
  });
  it('keeps links short and the API query complete', () => {
    expect(boardHref({ period: 'month', scope: 'city', city: null }, 'en')).toBe('/ustaad/leaderboard');
    expect(boardHref({ period: 'all', scope: 'area', city: 'RPR' }, 'hi')).toBe(
      '/hi/ustaad/leaderboard?period=all&scope=area&city=RPR',
    );
    expect(boardQuery({ period: 'month', scope: 'area', city: null }, 'p20')).toBe(
      '/ustaad/leaderboard?period=month&pin=mine&cursor=p20',
    );
  });
});

describe('board view rules', () => {
  it('gives an unlisted viewer at most one action, and its words exist in both languages', () => {
    for (const reason of BOARD_UNLISTED_REASONS) {
      expect(en.ustaad.board).toHaveProperty(`unlisted_${reason}`);
      expect(hi.ustaad.board).toHaveProperty(`unlisted_${reason}`);
      const a = unlistedAction(reason);
      if (a) {
        expect(en.ustaad.board).toHaveProperty(a.key);
        expect(hi.ustaad.board).toHaveProperty(a.key);
      }
    }
    expect(unlistedAction('official')).toBeNull();
    expect(unlistedAction('not_verified')?.href).toBe('/ustaad/me/verify');
  });
  it('rings only the top three in medal metal', () => {
    expect([1, 2, 3, 4].map(rankMetal)).toEqual(['gold', 'silver', 'bronze', null]);
  });
});

describe('admin Ustaad of the Month', () => {
  it('lists the current IST month and the eleven before it, newest first', () => {
    const list = monthOptions(new Date('2026-12-08T06:00:00Z'), 12);
    expect(list[0]).toBe('2026-12');
    expect(list[1]).toBe('2026-11');
    expect(list.at(-1)).toBe('2026-01');
  });
  it('accepts only the two image formats', () => {
    expect(isMonthImageFormat('portrait')).toBe(true);
    expect(isMonthImageFormat('square')).toBe(true);
    expect(isMonthImageFormat('story')).toBe(false);
  });
  it('shows the section to readers and to the picker only', () => {
    const base = {
      read: false,
      moderate: false,
      verify: false,
      takedown: false,
      settings: false,
      analytics: true,
      cities: null,
    };
    expect(consoleSectionsFor(base)).not.toContain('month');
    expect(consoleSectionsFor({ ...base, recognition: true })).toContain('month');
    expect(consoleSectionsFor({ ...base, read: true })).toContain('month');
  });
  it('has every exclusion and consent word in both languages', () => {
    for (const code of SHORTLIST_EXCLUSIONS) {
      expect(en.ustaad.month).toHaveProperty(`excl_${code}`);
      expect(hi.ustaad.month).toHaveProperty(`excl_${code}`);
    }
    for (const c of MONTH_PUBLIC_CONSENT) {
      expect(en.ustaad.month).toHaveProperty(`consent_${c}`);
      expect(hi.ustaad.month).toHaveProperty(`consent_${c}`);
    }
    expect(Object.keys(hi.ustaad.month).sort()).toEqual(Object.keys(en.ustaad.month).sort());
    expect(Object.keys(hi.ustaad.board).sort()).toEqual(Object.keys(en.ustaad.board).sort());
  });
});
