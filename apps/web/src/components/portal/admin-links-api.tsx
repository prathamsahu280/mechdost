'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LINKS_MAX_UNKNOWN,
  LINKS_MIN_VISITORS,
  type LinkCounts,
  type LinksReport,
} from '@mechdost/shared/admin-links-api';
import { LINK_GOALS, LINK_GROUPS, LINKS_COUNTED_FROM } from '@mechdost/shared/tracked-links';
import { formatCount, rangeLabel } from '@/lib/admin-analytics-view';
import { askedKey, useAnswerFor } from '@/lib/answer-for';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import { formatPrice } from '@/lib/format';
import { DataTable, type Column } from './admin-ia/data-table';
import { adminCard, AdminSkeleton, EmptyState } from './admin-ui';
import { portalPrimary, portalQuiet } from './portal-styles';

/** The preset the empty state offers. */
const WIDE_DAYS = 90;

/**
 * Admin → Analytics → Links (founder 2026-12-24: "a section for tracking the utm links too"): what each tagged link brought in
 * the days chosen on the page's one range control. `GET /v1/admin/analytics/links` (two-minute cache); shown only to staff whose
 * `analytics:growth` covers every city. Lazy chunk.
 */
export function AdminLinksApi({ from, to, onWiden }: { from: string; to: string; onWiden: () => void }) {
  const t = useTranslations('portal');
  const l = useTranslations('adminLinks');
  const locale = useLocale();
  const { data, error, answered } = useAnswerFor<LinksReport, CommonErrorKey | 'analytics_api_err_timeout'>(
    askedKey({ from, to }),
  );
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback(
    async (q: { from: string; to: string }) => {
      const mine = ++seq.current;
      setLoading(true);
      const { fetchLinksReport } = await import('@/lib/admin-links-api');
      const res = await fetchLinksReport(locale, q);
      if (mine !== seq.current) return;
      setLoading(false);
      if (res.ok) answered(askedKey(q), res.data);
      else
        answered(
          askedKey(q),
          null,
          res.code === 'QUERY_TIMEOUT' ? 'analytics_api_err_timeout' : commonErrorKey(res.code),
        );
    },
    [locale, answered],
  );

  useEffect(() => {
    void load({ from, to });
  }, [load, from, to]);

  return (
    <section aria-labelledby="admin-links-title" className="min-w-0 space-y-5">
      <div>
        {/* The open tab says it to the eye. */}
        <h2 id="admin-links-title" className="sr-only">
          {l('title')}
        </h2>
        <p className="max-w-prose text-sm text-muted">{l('intro')}</p>
      </div>
      {error ? (
        <div role="alert" className={`${adminCard} space-y-3`}>
          <p className="text-sm font-bold text-error">{t(error)}</p>
          <button
            type="button"
            data-track="admin_links_retry"
            className={portalPrimary}
            onClick={() => {
              void load({ from, to });
            }}
          >
            {t('api_common_retry')}
          </button>
        </div>
      ) : data === null ? (
        <AdminSkeleton rows={4} label={t('api_common_loading')} />
      ) : (
        <div aria-busy={loading} className={loading ? 'opacity-70' : undefined}>
          <LinksView data={data} onWiden={onWiden} />
        </div>
      )}
    </section>
  );
}

type LinkRow = LinksReport['links'][number];
interface Row {
  key: string;
  link: LinkRow | null;
  counts: LinkCounts;
}

/** A link's tags as they stand in its address; a dash where one is missing. */
const tagLine = (r: LinkRow) =>
  [r.source, r.medium || '–', r.campaign || '–', ...(r.content ? [r.content] : [])].join(' / ');

/**
 * The name of a link with its tags under it, the tags alone when we have no name for it, or the row of the rare tags. No `<p>`: the
 * console folds long paragraphs away (`admin-ia/calm.ts`), and four long tags are one.
 */
function LinkName({ link, tags }: { link: LinkRow | null; tags: number }) {
  const l = useTranslations('adminLinks');
  const locale = useLocale();
  if (!link)
    return (
      <div className="tab:min-w-48">
        <div className="font-bold">{l('other', { n: formatCount(tags, locale) })}</div>
        <div className="text-xs font-normal text-muted">
          {l('other_hint', {
            min: formatCount(LINKS_MIN_VISITORS, locale),
            max: formatCount(LINKS_MAX_UNKNOWN, locale),
          })}
        </div>
      </div>
    );
  return (
    <div className="tab:min-w-48">
      {link.name ? <div className="font-bold">{locale === 'hi' ? link.name.hi : link.name.en}</div> : null}
      <div
        lang="en"
        translate="no"
        dir="ltr"
        className={`[overflow-wrap:anywhere] ${link.name ? 'text-xs font-normal text-muted' : 'font-bold'}`}
      >
        {tagLine(link)}
      </div>
    </div>
  );
}

/** One answer as a page (pure; rendered in apps/web/test/admin-links.test.ts). */
export function LinksView({ data, onWiden }: { data: LinksReport; onWiden?: () => void }) {
  const l = useTranslations('adminLinks');
  const locale = useLocale();
  const n = (v: number) => formatCount(v, locale);
  const { links, other, totals } = data;
  const counted: readonly LinkCounts[] = other ? [...links, other] : links;
  const linked = (key: 'signUps' | 'orders' | 'orderPaise') => counted.reduce((sum, c) => sum + c[key], 0);
  /** The browser's sign-ups can outnumber the accounts that are left (one deleted since): never less than none. */
  const split = (key: 'signUps' | 'orders' | 'orderPaise', format: (v: number) => string) =>
    l('split', { linked: format(linked(key)), rest: format(Math.max(0, totals[key] - linked(key))) });
  const goals = LINK_GOALS.filter((g) => counted.some((c) => c.goals[g] > 0));

  /** A count column; a zero steps back, so the numbers that say something stand out. */
  const count = (id: string, header: string, of: (c: LinkCounts) => number, format = n): Column<Row> => ({
    id,
    header,
    numeric: true,
    render: ({ counts }) => (
      <span className={of(counts) === 0 ? 'text-muted' : undefined}>{format(of(counts))}</span>
    ),
  });
  const columns: Column<Row>[] = [
    {
      id: 'link',
      header: l('col_link'),
      render: ({ link }) => <LinkName link={link} tags={other?.tags ?? 0} />,
    },
    count('visits', l('col_visits'), (c) => c.visits),
    count('visitors', l('col_visitors'), (c) => c.visitors),
    count('signUps', l('col_signUps'), (c) => c.signUps),
    count('orders', l('col_orders'), (c) => c.orders),
    count('value', l('col_value'), (c) => c.orderPaise, formatPrice),
    ...goals.map((g) => count(g, l(`goal_${g}`), (c) => c.goals[g])),
  ];

  const rowsOf = (group: LinkRow['group']): Row[] => [
    ...links.filter((x) => x.group === group).map((x) => ({ key: tagLine(x), link: x, counts: x })),
    // Tags we do not know are links somebody gave out: the last row of that group.
    ...(other && group === 'given' ? [{ key: 'other', link: null, counts: other }] : []),
  ];

  return (
    <div data-list-whole className="min-w-0 space-y-6">
      <dl className="grid grid-cols-1 gap-3 tab:grid-cols-3">
        {(
          [
            ['total_signUps', n(totals.signUps), split('signUps', n)],
            ['total_orders', n(totals.orders), split('orders', n)],
            ['total_value', formatPrice(totals.orderPaise), split('orderPaise', formatPrice)],
          ] as const
        ).map(([key, value, sub]) => (
          <div key={key} className={`${adminCard} min-w-0`}>
            <dt className="text-sm break-words text-muted">{l(key)}</dt>
            <dd className="mt-1 font-heading text-xl font-extrabold break-words text-ink tabular-nums min-[400px]:text-2xl">
              {value}
            </dd>
            <dd className="mt-1 text-xs text-muted">{sub}</dd>
          </div>
        ))}
      </dl>
      <ul role="list" className="max-w-prose space-y-1 text-sm text-muted">
        <li>{l('note_consent')}</li>
        <li>{l('note_from', { date: rangeLabel(LINKS_COUNTED_FROM, LINKS_COUNTED_FROM, locale) })}</li>
        <li>{l('note_first')}</li>
      </ul>
      {counted.length === 0 ? (
        <EmptyState
          title={l('empty_title')}
          hint={l('empty_hint')}
          action={
            onWiden && data.range.days < WIDE_DAYS ? (
              <button type="button" data-track="admin_links_widen" className={portalQuiet} onClick={onWiden}>
                {l('empty_action')}
              </button>
            ) : null
          }
        />
      ) : (
        LINK_GROUPS.map((group) => {
          const rows = rowsOf(group);
          return rows.length === 0 ? null : (
            <div key={group} className="min-w-0 space-y-3">
              <div>
                <h3 className="font-heading text-base font-extrabold text-ink">{l(`group_${group}`)}</h3>
                <p className="mt-1 max-w-prose text-sm text-muted">{l(`group_${group}_hint`)}</p>
              </div>
              <DataTable
                caption={l(`group_${group}`)}
                rows={rows}
                getKey={(r) => r.key}
                columns={columns}
                identity="link"
              />
            </div>
          );
        })
      )}
    </div>
  );
}
