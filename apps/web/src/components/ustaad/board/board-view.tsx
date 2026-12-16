'use client';

import { Trophy } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { BOARD_PERIODS } from '@mechdost/shared/ustaad/recognition';
import type { Board, BoardRow } from '@mechdost/shared/ustaad/dto/recognition';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { parseBoardFilters } from '@/lib/ustaad/board-filters';
import { FEED_LIST_ATTR } from '@/lib/ustaad/home-tab';
import {
  boardHref,
  fetchBoard,
  fetchBoardCities,
  isDemoRecognition,
  rankMetal,
  unlistedAction,
  type BoardFilters,
  type BoardScope,
} from '@/lib/ustaad/recognition';
import { LoadFailed, LoadingBlock, SampleNote, btnPrimary, btnQuiet, card } from '../common';
import { Avatar, MemberLine, MoreButton, TabLinks, useMemberName } from '../messages/shared';

type CityRef = Board['city'];
const SCOPES: readonly BoardScope[] = ['city', 'area'];

/**
 * Area leaderboard (founder 2026-12-08; spec 23 § 9.7): "Raipur ke top Ustaad", this month or all time, whole city or
 * my area, city tabs from data. Ranked list (ordered list: the position is the content), the top three ringed in the
 * medal metals with the number always in text, the viewer's own place with one next action, Show more by 20.
 * Filters live in the address (Back works, links share).
 */
export function BoardView() {
  const t = useTranslations('ustaad.board');
  const locale = useLocale();
  // The filters come from the address; the filter tabs push it themselves (`TabLinks soft`), so only the list changes.
  const sp = useSearchParams();
  const period = sp.get('period') ?? undefined;
  const scope = sp.get('scope') ?? undefined;
  const cityParam = sp.get('city') ?? undefined;
  const filters = useMemo(
    () => parseBoardFilters({ period, scope, city: cityParam }),
    [period, scope, cityParam],
  );
  const filterKey = `${filters.period}|${filters.scope}|${filters.city ?? ''}`;
  // Which filters the board on screen was loaded for: while it differs the old board stays, dimmed and not clickable.
  const [boardKey, setBoardKey] = useState<string | null>(null);
  const pending = boardKey !== null && boardKey !== filterKey;
  const headId = useId();
  const listHead = useRef<HTMLHeadingElement>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [cities, setCities] = useState<CityRef[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const cityName = (c: CityRef) => (locale === 'hi' && c.nameHi ? c.nameHi : c.name);

  const load = useCallback(async () => {
    setError(null);
    const [b, c] = await Promise.all([fetchBoard(locale, filters), fetchBoardCities(locale)]);
    if (!b.ok) {
      setError(b.code);
      return;
    }
    setBoard(b.data);
    setBoardKey(`${filters.period}|${filters.scope}|${filters.city ?? ''}`);
    if (c.ok) setCities(c.data.items);
    track('ustaad_leaderboard_viewed', {
      period: filters.period,
      scope: filters.scope,
      own_city: c.ok ? c.data.mine === b.data.city.code : true,
      listed: typeof b.data.me?.rank === 'number',
    });
  }, [locale, filters]);

  useEffect(() => {
    void load();
  }, [load]);

  async function loadMore() {
    if (!board?.nextCursor) return null;
    setBusy(true);
    setMoreError(null);
    const r = await fetchBoard(locale, filters, board.nextCursor);
    setBusy(false);
    if (!r.ok) {
      setMoreError(r.code);
      return null;
    }
    setBoard({ ...board, items: [...board.items, ...r.data.items], nextCursor: r.data.nextCursor });
    track('ustaad_leaderboard_more', { page: Math.ceil((board.items.length + r.data.items.length) / 20) });
    return { added: r.data.items.length, ended: r.data.nextCursor === null };
  }

  if (error === 'USTAAD_BOARD_OFF') return <p className={`${card} text-[15px] text-ink`}>{t('off')}</p>;
  if (error) return <LoadFailed message={t('error')} onRetry={() => void load()} />;
  if (!board) return <LoadingBlock />;

  const areaName =
    board.area && (locale === 'hi' && board.area.labelHi ? board.area.labelHi : board.area.label);
  const heading =
    filters.scope === 'area' && areaName
      ? t('heading_area', { area: areaName })
      : t('heading_city', { city: cityName(board.city) });
  const withCity = (city: string | null): BoardFilters => ({ ...filters, city });

  return (
    <div className="mx-auto grid max-w-2xl grid-cols-1 gap-5">
      <header className="grid gap-1">
        <h1
          id={headId}
          tabIndex={-1}
          className="font-heading text-[clamp(24px,5vw,32px)] font-extrabold tracking-[-0.02em] text-ink focus-visible:outline-3 focus-visible:outline-focus"
        >
          <span data-user-content={filters.scope === 'area' ? true : undefined}>{heading}</span>
        </h1>
        <p className="text-[15px] leading-relaxed text-muted">{t('intro')}</p>
      </header>
      <SampleNote show={isDemoRecognition} />
      <div className="grid gap-3">
        <TabLinks
          soft
          label={t('period_label')}
          tabs={BOARD_PERIODS}
          current={filters.period}
          hrefFor={(p) => boardHref({ ...filters, period: p }, locale)}
          textFor={(p) => t(`period_${p}`)}
          track="ustaad_board_period"
        />
        <TabLinks
          soft
          label={t('scope_label')}
          tabs={SCOPES}
          current={filters.scope}
          hrefFor={(s) => boardHref({ ...filters, scope: s }, locale)}
          textFor={(s) => t(`scope_${s}`)}
          track="ustaad_board_scope"
        />
        {cities.length > 1 && filters.scope === 'city' ? (
          <TabLinks
            soft
            label={t('city_label')}
            tabs={cities.map((c) => c.code)}
            current={board.city.code}
            hrefFor={(code) => boardHref(withCity(code), locale)}
            textFor={(code) => {
              const c = cities.find((x) => x.code === code);
              return c ? cityName(c) : code;
            }}
            track="ustaad_board_city"
          />
        ) : null}
      </div>
      {/* A filter change replaces the list without a page load: say what came (a11y review 2026-12-08). */}
      <p role="status" className="sr-only">
        {t('loaded', { n: board.items.length })}
      </p>
      <div
        {...{ [FEED_LIST_ATTR]: '' }}
        aria-busy={pending ? 'true' : undefined}
        inert={pending}
        className={`grid gap-5 ${pending ? 'opacity-60 transition-opacity duration-150 motion-reduce:transition-none' : ''}`}
      >
        <MyPlace board={board} />
        {board.areaMissing ? (
          <p className={`${card} text-[15px] text-ink`}>
            {t('area_missing')}{' '}
            <Link
              href={localePath('/ustaad/me', locale)}
              className="font-bold text-accent-soft-text underline underline-offset-4"
            >
              {t('action_choices')}
            </Link>
          </p>
        ) : board.items.length === 0 ? (
          <div className={`${card} grid gap-3`}>
            <p className="text-[15px] text-ink">
              {t(filters.period === 'month' ? 'empty_month' : 'empty_all')}
            </p>
            <Link href={localePath('/ustaad/ask', locale)} className={`${btnPrimary} justify-self-start`}>
              {t('action_answer')}
            </Link>
          </div>
        ) : (
          <section aria-labelledby={`${headId}-list`} className="grid gap-3">
            <h2
              id={`${headId}-list`}
              ref={listHead}
              tabIndex={-1}
              className="sr-only focus-visible:not-sr-only"
            >
              {t('list_title')}
            </h2>
            {/* role=list: Safari drops list semantics when the bullets are removed (a11y review 2026-12-08). */}
            <ol role="list" className="grid gap-2">
              {board.items.map((row) => (
                <Row key={row.member.id} row={row} />
              ))}
            </ol>
            <p className="text-sm text-muted">{t('ties')}</p>
            <MoreButton
              next={board.nextCursor}
              busy={busy}
              moreError={moreError}
              loadMore={loadMore}
              endFocus={listHead}
              label={t('more')}
              track="ustaad_board_more"
            />
          </section>
        )}
      </div>
      <Link
        href={localePath('/ustaad/month', locale)}
        className={`${btnQuiet} justify-self-start`}
        data-track="ustaad_board_month_link"
      >
        <Trophy aria-hidden="true" className="size-5 text-accent-soft-text" />
        {t('month_link')}
      </Link>
    </div>
  );
}

/** One ranked member: position (ringed in metal for the top three), photo or initials, name card, Hunar. */
function Row({ row }: { row: BoardRow }) {
  const t = useTranslations('ustaad.board');
  const name = useMemberName()(row.member);
  const metal = rankMetal(row.rank);
  return (
    <li className={`${card} flex items-center gap-3`}>
      <span
        className={`flex size-11 shrink-0 items-center justify-center rounded-full p-[3px] ${
          metal ? `u-metal-${metal}` : 'bg-pill'
        }`}
      >
        <span className="flex size-full items-center justify-center rounded-full bg-surface font-heading text-[15px] font-extrabold text-ink">
          <span className="sr-only">{t('rank', { rank: row.rank })}</span>
          <span aria-hidden="true">{row.rank}</span>
        </span>
      </span>
      <Avatar name={name} photoMediaId={row.member.photoMediaId} />
      <div className="min-w-0 flex-1">
        <MemberLine m={row.member} />
      </div>
      <p className="shrink-0 text-right font-heading text-[15px] font-extrabold text-ink">
        {t('hunar', { n: row.hunar })}
      </p>
    </li>
  );
}

/** The viewer's own place: the rank, or why they are not listed with the one action that fixes it. */
function MyPlace({ board }: { board: Board }) {
  const t = useTranslations('ustaad.board');
  const locale = useLocale();
  const me = board.me;
  if (!me) return null;
  const action = me.reason ? unlistedAction(me.reason) : null;
  return (
    <section aria-label={t('your_rank_title')} className={`${card} grid gap-2 border-accent`}>
      {me.rank !== null ? (
        <p className="font-heading text-[17px] font-extrabold text-ink">
          {t('your_rank', { rank: me.rank, n: me.hunar })}
        </p>
      ) : (
        <>
          <p className="text-[15px] text-ink">
            {me.reason === 'below_min'
              ? t('unlisted_below_min', { n: Math.max(board.minHunar, 1) })
              : t(`unlisted_${me.reason ?? 'other_city'}`)}
          </p>
          {action ? (
            <Link href={localePath(action.href, locale)} className={`${btnQuiet} justify-self-start`}>
              {t(action.key)}
            </Link>
          ) : null}
        </>
      )}
    </section>
  );
}
