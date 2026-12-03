'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { useSocial } from '../feed/social-common';

/**
 * Trending tags on Home (spec 23 § 21z, 2026-11-30): `GET /ustaad/discover/trending-tags` (decayed uses in my city,
 * at least two members, held and removed content left out, cached per city). `rail` is the desktop right-rail card
 * (from 1024 px); `row` is the phone strip above the feed. Tags look like the approved post hashtags (plain accent
 * text, 36 px tap area). The row keeps its height while loading and when empty (one honest line), so the feed never
 * jumps.
 */
export function TrendingTags({ variant }: { variant: 'rail' | 'row' }) {
  const t = useTranslations('ustaad.home');
  const locale = useLocale();
  const { loaded } = useSocial((c) => c.trendingTags(), 'trending-tags', { keep: true });
  const items = loaded.state === 'ok' ? loaded.data.slice(0, variant === 'rail' ? 8 : 6) : null;
  const headingId = `ustaad-trending-${variant}`;
  const list =
    items === null ? (
      loaded.state === 'error' ? null : (
        <div aria-hidden="true" className="skeleton h-9 rounded-xl" />
      )
    ) : items.length === 0 ? (
      <p className="flex min-h-9 items-center text-sm text-muted">{t('trendingEmpty')}</p>
    ) : (
      <ul
        className={
          variant === 'rail'
            ? 'flex flex-wrap gap-x-4'
            : 'no-scrollbar flex gap-x-4 overflow-x-auto whitespace-nowrap px-1 py-1'
        }
      >
        {items.map((tg) => (
          // The rail wraps a long tag inside its 280 px card (state audit 2026-12-03: a long tag stuck out by 523 px);
          // the phone row scrolls sideways instead.
          <li key={tg.slug} className={variant === 'rail' ? 'min-w-0 max-w-full' : 'shrink-0'}>
            <Link
              href={localePath(`/ustaad/tags/${encodeURIComponent(tg.slug)}`, locale)}
              data-track={`ustaad_home_trending_${variant}`}
              onClick={() => {
                track('ustaad_tag_opened', {});
              }}
              className={`${variant === 'rail' ? 'max-w-full [overflow-wrap:anywhere]' : ''} inline-flex min-h-9 items-center rounded-lg text-[15px] font-bold text-accent-soft-text underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus`}
            >
              #{locale === 'hi' ? tg.nameHi : tg.nameEn}
            </Link>
          </li>
        ))}
      </ul>
    );
  if (variant === 'rail')
    return (
      <section
        aria-labelledby={headingId}
        className="min-w-0 rounded-2xl border border-line-card bg-surface p-4 shadow-card"
      >
        <h2 id={headingId} className="font-heading text-[16px] font-extrabold text-ink">
          {t('trendingTitle')}
        </h2>
        <div className="mt-2">{list}</div>
      </section>
    );
  return (
    <section aria-labelledby={headingId} className="min-w-0 nav:hidden">
      <h2 id={headingId} className="text-sm font-extrabold text-muted">
        {t('trendingTitle')}
      </h2>
      <div className="min-h-9">{list}</div>
    </section>
  );
}
