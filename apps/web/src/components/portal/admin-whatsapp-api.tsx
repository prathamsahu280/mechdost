'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { WhatsappReport } from '@mechdost/shared/admin-whatsapp-api';
import { formatCount, rangeLabel, sharePercent } from '@/lib/admin-analytics-view';
import { askedKey, useAnswerFor } from '@/lib/answer-for';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import { DataTable, type Column } from './admin-ia/data-table';
import { adminCard, AdminSkeleton, EmptyState } from './admin-ui';
import { AdminWhatsappPeople } from './admin-whatsapp-people';
import { DailyBars } from './analytics-charts';
import { portalPrimary, portalQuiet } from './portal-styles';
import { useMessageType } from './use-message-type';

/** The preset the empty state offers. */
const WIDE_DAYS = 90;
/** Message types in a table before "Show all": the ones that matter are the ones we send most. */
const TYPES_FIRST = 6;

/**
 * Admin → Analytics → WhatsApp (founder 2026-12-25: "which all users the whatsapp sent a message to, and how many users communicated
 * or texted it"), for the days chosen on the page's one range control. Two answers of the API: counts
 * (`GET /v1/admin/analytics/whatsapp`, two-minute cache) and, below, the people. Shown to staff who read analytics for every city.
 * Lazy chunk.
 */
export function AdminWhatsappApi({ from, to, onWiden }: { from: string; to: string; onWiden: () => void }) {
  const t = useTranslations('portal');
  const w = useTranslations('adminWhatsapp');
  const locale = useLocale();
  const { data, error, answered } = useAnswerFor<
    WhatsappReport,
    CommonErrorKey | 'analytics_api_err_timeout'
  >(askedKey({ from, to }));
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback(
    async (q: { from: string; to: string }) => {
      const mine = ++seq.current;
      setLoading(true);
      const { fetchWhatsappReport } = await import('@/lib/admin-whatsapp-api');
      const res = await fetchWhatsappReport(locale, q);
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
    <section aria-labelledby="admin-whatsapp-title" className="min-w-0 space-y-6">
      <div>
        {/* The open tab says it to the eye. */}
        <h2 id="admin-whatsapp-title" className="sr-only">
          {w('title')}
        </h2>
        <p className="max-w-prose text-sm text-muted">{w('intro')}</p>
      </div>
      {error ? (
        <div role="alert" className={`${adminCard} space-y-3`}>
          <p className="text-sm font-bold text-error">{t(error)}</p>
          <button
            type="button"
            data-track="admin_whatsapp_retry"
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
        <>
          <div aria-busy={loading} className={loading ? 'opacity-70' : undefined}>
            <WhatsappView data={data} onWiden={onWiden} />
          </div>
          {isQuiet(data) ? null : <AdminWhatsappPeople from={from} to={to} />}
        </>
      )}
    </section>
  );
}

/** Not one message in either direction, not even with our own team. */
const isQuiet = (d: WhatsappReport) =>
  d.sent.messages + d.received.messages + d.staff.messages + d.staff.received === 0;

function Figure({
  label,
  value,
  sub,
  className = '',
}: {
  label: string;
  value: string;
  sub?: string | null;
  className?: string;
}) {
  return (
    <div className={`${adminCard} min-w-0 ${className}`}>
      <dt className="text-sm break-words text-muted">{label}</dt>
      <dd className="mt-1 font-heading text-2xl font-extrabold break-words text-ink tabular-nums">{value}</dd>
      {sub ? <dd className="mt-1 text-xs text-muted">{sub}</dd> : null}
    </div>
  );
}

const heading = 'font-heading text-base font-extrabold text-ink';
type TypeRow = WhatsappReport['types'][number];

/** One answer as a page (pure; rendered in apps/web/test/admin-whatsapp.test.ts). */
export function WhatsappView({ data, onWiden }: { data: WhatsappReport; onWiden?: () => void }) {
  const w = useTranslations('adminWhatsapp');
  const locale = useLocale();
  const n = (v: number) => formatCount(v, locale);
  const { sent, received, staff, days, types, results } = data;

  if (isQuiet(data))
    return (
      <EmptyState
        title={w('empty_title')}
        hint={w('empty_hint')}
        action={
          onWiden && data.range.days < WIDE_DAYS ? (
            <button type="button" data-track="admin_whatsapp_widen" className={portalQuiet} onClick={onWiden}>
              {w('empty_action')}
            </button>
          ) : null
        }
      />
    );

  const share = (key: 'share_sent' | 'share_delivered', part: number, whole: number) => {
    const percent = sharePercent(part, whole);
    return percent === null ? null : w(key, { n: percent });
  };
  const top = Math.max(1, ...results.map((r) => r.messages));

  return (
    // A report, not a list to fold after eight rows (`admin-ia/list-filter.ts`).
    <div data-list-whole className="min-w-0 space-y-8">
      <div className="space-y-3">
        <div>
          <h3 className={heading}>{w('sent_title')}</h3>
          <div className="mt-1 max-w-prose text-sm text-muted">{w('sent_hint')}</div>
        </div>
        <dl className="grid grid-cols-2 gap-3 tab:grid-cols-5">
          <Figure label={w('sent_messages')} value={n(sent.messages)} className="col-span-2 tab:col-span-1" />
          <Figure label={w('sent_people')} value={n(sent.people)} />
          <Figure
            label={w('sent_delivered')}
            value={n(sent.delivered)}
            sub={share('share_sent', sent.delivered, sent.messages)}
          />
          <Figure
            label={w('sent_read')}
            value={n(sent.read)}
            sub={share('share_delivered', sent.read, sent.delivered)}
          />
          <Figure
            label={w('sent_failed')}
            value={n(sent.failed)}
            sub={sent.failed > 0 ? share('share_sent', sent.failed, sent.messages) : null}
          />
        </dl>
      </div>

      <div className="space-y-3">
        <h3 className={heading}>{w('received_title')}</h3>
        <dl className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2">
          <Figure
            label={w('received_messages')}
            value={n(received.messages)}
            sub={w('received_answered', { n: n(received.answered) })}
          />
          <Figure
            label={w('received_people')}
            value={n(received.people)}
            sub={w('received_split', { known: n(received.withAccount), unknown: n(received.withoutAccount) })}
          />
        </dl>
        {data.receivedSince ? (
          <div className="max-w-prose text-sm text-muted">
            {w('note_since', { date: rangeLabel(data.receivedSince, data.receivedSince, locale) })}
          </div>
        ) : null}
      </div>

      {staff.messages + staff.received > 0 ? (
        <div className={adminCard}>
          <h3 className="text-sm font-bold text-ink">{w('staff_title')}</h3>
          <dl className="mt-2 flex flex-wrap gap-x-8 gap-y-2 text-sm">
            {(
              [
                ['staff_messages', staff.messages],
                ['staff_people', staff.people],
                ['staff_received', staff.received],
              ] as const
            ).map(([key, value]) => (
              <div key={key} className="flex items-baseline gap-2">
                <dt className="text-muted">{w(key)}</dt>
                <dd className="font-bold text-ink tabular-nums">{n(value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <DailyBars
          title={w('days_sent')}
          days={days.map((d) => ({ date: d.day, value: d.sent }))}
          format={n}
          locale={locale}
        />
        <DailyBars
          title={w('days_received')}
          days={days.map((d) => ({ date: d.day, value: d.received }))}
          format={n}
          locale={locale}
        />
      </div>

      <Types title={w('types_title')} rows={types.filter((x) => !x.staff)} />

      {results.length > 0 ? (
        <div className="space-y-3">
          <div>
            <h3 className={heading}>{w('results_title')}</h3>
            <div className="mt-1 max-w-prose text-sm text-muted">{w('results_hint')}</div>
          </div>
          <ol className={`${adminCard} space-y-3`}>
            {results.map(({ result, messages }) => (
              <li key={result}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="font-bold text-ink">{w(`result_${result}`)}</span>
                  <span className="text-ink tabular-nums">
                    {n(messages)}
                    <span className="ml-2 text-muted">
                      {String(sharePercent(messages, received.messages) ?? 0)}%
                    </span>
                  </span>
                </div>
                <div aria-hidden="true" className="mt-1 h-2 rounded-pill bg-pill">
                  <div
                    className="h-2 rounded-pill bg-info"
                    style={{ width: `${String(Math.round((messages * 100) / top))}%` }}
                  />
                </div>
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      <Types title={w('types_staff')} rows={types.filter((x) => x.staff)} />

      <ul role="list" className="max-w-prose space-y-1 text-sm text-muted">
        <li>{w('note_text')}</li>
        <li>{w('note_read')}</li>
        <li>{w('note_left_out')}</li>
      </ul>
    </div>
  );
}

/** Meta's own codes, as far as we have words for them. */
const CATEGORY = {
  utility: 'category_utility',
  marketing: 'category_marketing',
  marketing_lite: 'category_marketing',
  authentication: 'category_authentication',
  authentication_international: 'category_authentication',
  service: 'category_service',
  referral_conversion: 'category_referral_conversion',
} as const;
const isCategory = (code: string): code is keyof typeof CATEGORY => Object.hasOwn(CATEGORY, code);

function Types({ title, rows }: { title: string; rows: readonly TypeRow[] }) {
  const w = useTranslations('adminWhatsapp');
  const locale = useLocale();
  const typeOf = useMessageType();
  const [all, setAll] = useState(false);
  if (rows.length === 0) return null;

  /** A count column; a zero steps back, so the numbers that say something stand out. */
  const count = (id: string, header: string, of: (r: TypeRow) => number): Column<TypeRow> => ({
    id,
    header,
    numeric: true,
    render: (r) => (
      <span className={of(r) === 0 ? 'text-muted' : undefined}>{formatCount(of(r), locale)}</span>
    ),
  });
  const columns: Column<TypeRow>[] = [
    {
      id: 'type',
      header: w('col_type'),
      render: ({ template }) => {
        const { name, note, code } = typeOf(template);
        return (
          <div className="tab:min-w-48">
            <div className="font-bold">{name}</div>
            {note ? <div className="text-xs font-normal text-muted">{note}</div> : null}
            {code ? (
              <div
                lang="en"
                translate="no"
                className="text-xs font-normal [overflow-wrap:anywhere] text-muted"
              >
                {code}
              </div>
            ) : null}
          </div>
        );
      },
    },
    count('sent', w('col_sent'), (r) => r.messages),
    count('people', w('col_people'), (r) => r.people),
    count('delivered', w('col_delivered'), (r) => r.delivered),
    count('read', w('col_read'), (r) => r.read),
    count('failed', w('col_failed'), (r) => r.failed),
    count('billable', w('col_billable'), (r) => r.billable),
    {
      id: 'category',
      header: w('col_category'),
      render: ({ categories }) => {
        const names = new Set(categories.filter(isCategory).map((c) => w(CATEGORY[c])));
        return names.size > 0 ? (
          [...names].join(', ')
        ) : (
          <span className="text-muted">{w('category_none')}</span>
        );
      },
    },
  ];
  return (
    <div className="min-w-0 space-y-3">
      <h3 className={heading}>{title}</h3>
      <DataTable
        caption={title}
        rows={all ? rows : rows.slice(0, TYPES_FIRST)}
        getKey={(r) => r.template}
        columns={columns}
        identity="type"
      />
      {rows.length > TYPES_FIRST ? (
        <button
          type="button"
          aria-expanded={all}
          data-track="admin_whatsapp_types_all"
          className={portalQuiet}
          onClick={() => {
            setAll(!all);
          }}
        >
          {all ? w('types_fewer') : w('types_all', { n: formatCount(rows.length, locale) })}
        </button>
      ) : null}
    </div>
  );
}
