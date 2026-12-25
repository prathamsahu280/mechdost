'use client';

import { useLocale, useTranslations } from 'next-intl';
import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CampaignDetail, CampaignResults } from '@mechdost/shared/admin-campaigns-api';
import { NO_DAILY_LIMIT } from '@mechdost/shared/whatsapp-campaign';
import { formatCount } from '@/lib/admin-analytics-view';
import { fetchCampaign } from '@/lib/admin-campaigns-api';
import {
  CAMPAIGN_TONE,
  importCommand,
  messageLanguages,
  messagePrice,
  metaStatusKey,
  whyOf,
} from '@/lib/admin-campaigns-view';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import { formatDate, formatDateTimeIst, formatPrice } from '@/lib/format';
import { adminCard, AdminSkeleton, StatusBadge } from '../admin-ui';
import { portalQuiet } from '../portal-styles';
import { CampaignActions } from './campaign-actions';
import { Figures } from './panel';
import { PaceCard } from './pace-card';

/** How often the page looks again by itself. */
const REFRESH_MS = 30_000;
const heading = 'font-heading text-base font-extrabold text-ink';

/** One campaign: what to do next, the people, the message as they see it, the cost, the pace and what happened. */
export function CampaignView({
  id,
  made,
  brought,
  onBack,
}: {
  id: string;
  /** It was made a moment ago: say so. */
  made: boolean;
  brought: CampaignResults['items'][number] | null;
  onBack: () => void;
}) {
  const t = useTranslations('adminCampaigns');
  const p = useTranslations('portal');
  const locale = useLocale();
  const [c, setC] = useState<CampaignDetail | null>(null);
  const [error, setError] = useState<CommonErrorKey | null>(null);
  const title = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    const res = await fetchCampaign(locale, id);
    if (!res.ok) {
      setError(commonErrorKey(res.code));
      return;
    }
    setError(null);
    setC(res.data);
  }, [locale, id]);
  useEffect(() => {
    void load();
    // Opened from far down the list: the campaign begins at its top, not under the bar that stays.
    window.scrollTo({ top: 0, behavior: 'instant' });
    title.current?.focus({ preventScroll: true });
  }, [load]);
  // While it sends the figures follow; after a test the page learns by itself that WhatsApp took it.
  const watching = c?.status === 'sending' || c?.startProblems.includes('not_tested') === true;
  useEffect(() => {
    if (!watching) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, REFRESH_MS);
    return () => {
      clearInterval(timer);
    };
  }, [watching, load]);

  return (
    <section aria-labelledby="campaign-title" data-list-whole className="min-w-0 space-y-4">
      <button type="button" data-track="admin_campaign_back" className={portalQuiet} onClick={onBack}>
        {t('back')}
      </button>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2
          ref={title}
          id="campaign-title"
          tabIndex={-1}
          data-user-content
          className="font-heading text-lg font-extrabold [overflow-wrap:anywhere] text-ink"
        >
          {c?.title ?? t('loading')}
        </h2>
        {c ? <StatusBadge tone={CAMPAIGN_TONE[c.status]}>{t(`status_${c.status}`)}</StatusBadge> : null}
      </div>
      {error ? (
        <div role="alert" className={`${adminCard} space-y-3`}>
          <p className="text-sm font-bold text-error">{p(error)}</p>
          <button type="button" className={portalQuiet} onClick={() => void load()}>
            {t('retry')}
          </button>
        </div>
      ) : null}
      {c === null ? (
        error ? null : (
          <AdminSkeleton rows={4} label={t('loading')} />
        )
      ) : (
        <>
          {c.reason ? (
            <div className="text-sm font-bold text-ink">
              {t(`reason_${c.reason}`)}
              {c.events[0]?.detail && c.reason !== 'staff' ? (
                <span className="font-normal text-muted"> {why(c.events[0].detail)}</span>
              ) : null}
            </div>
          ) : null}
          <CampaignActions c={c} made={made} onChanged={load} />
          {c.status === 'draft' && c.audience === 'imported_list' ? <ImportHelp c={c} /> : null}
          <div className="grid gap-4 desk:grid-cols-2">
            <div className="min-w-0 space-y-4">
              <People c={c} brought={brought} />
              <div className={adminCard}>
                <h3 className={heading}>{t('cost_title')}</h3>
                <div className="mt-1 text-sm text-ink">
                  <strong>
                    {t('cost_line', {
                      cost: formatPrice(c.estimatePaise),
                      count: formatCount(reachable(c), locale),
                    })}
                  </strong>
                </div>
                <div className="mt-0.5 text-sm text-muted">
                  {t('cost_note', { price: messagePrice(c.priceMillipaise) })}
                </div>
              </div>
              {ended(c) ? null : <PlanCard c={c} />}
              <PaceCard c={c} onSaved={load} />
              <About c={c} />
            </div>
            <div className="min-w-0 space-y-4">
              <Message c={c} />
              <History c={c} />
            </div>
          </div>
        </>
      )}
    </section>
  );

  function why(reason: string): string {
    const w = whyOf(reason);
    return 'code' in w ? t(w.key, { code: w.code }) : t(w.key);
  }
}

/** Who can still get it or got it: what the estimate counts. */
const reachable = ({ counts }: CampaignDetail) =>
  counts.pending + counts.queued + counts.sent + counts.failed;

const ended = (c: CampaignDetail) => c.status === 'done' || c.status === 'stopped';

/**
 * How long the list takes at the limit Meta sets our number today (review 2026-12-25): at the lowest one 1,700 people need ten days, and a
 * message that names an offer has a last day. Said before Start, and again whenever the limit changes.
 */
function PlanCard({ c }: { c: CampaignDetail }) {
  const t = useTranslations('adminCampaigns');
  const locale = useLocale();
  const day = (d: string) => formatDate(`${d}T06:00:00Z`, locale);
  const { dailyLimit, perDay, days, until, unreached } = c.plan;
  return (
    <div className={adminCard}>
      <h3 className={heading}>{t('plan_title')}</h3>
      <div className="mt-1 space-y-1 text-sm text-ink">
        {dailyLimit === null || perDay === null ? (
          <div>{t('plan_unknown')}</div>
        ) : dailyLimit >= NO_DAILY_LIMIT ? (
          <div>{t('plan_free', { perDay: formatCount(perDay, locale) })}</div>
        ) : (
          <div>
            {t('plan_limit', { limit: formatCount(dailyLimit, locale), perDay: formatCount(perDay, locale) })}
          </div>
        )}
        {perDay === null ? null : <div>{t('plan_shared')}</div>}
        {days !== null && days > 0 && until !== null ? (
          <div className="font-bold">
            {t('plan_days', { count: formatCount(c.counts.pending, locale), days, until: day(until) })}
          </div>
        ) : null}
        {c.lastDay ? <div>{t('plan_last_day', { day: day(c.lastDay) })}</div> : null}
        {c.lastDay && unreached ? (
          <div className="font-bold text-error">
            {t('plan_late', { count: unreached, day: day(c.lastDay) })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** The list comes from a file on our computer: the command, ready to copy. */
function ImportHelp({ c }: { c: CampaignDetail }) {
  const t = useTranslations('adminCampaigns');
  return (
    <div className={adminCard}>
      <h3 className={heading}>{t('list_title')}</h3>
      <div className="mt-1 text-sm text-muted">{t('list_import')}</div>
      <code
        lang="en"
        translate="no"
        dir="ltr"
        className="mt-2 block rounded-lg bg-surface-alt p-3 text-[13px] leading-5 [overflow-wrap:anywhere] text-ink"
      >
        {importCommand(c.key)}
      </code>
      <div className="mt-2 text-sm text-muted">
        {t('list_import_apply')}{' '}
        <code lang="en" translate="no" className="text-ink">
          --apply --yes
        </code>
      </div>
    </div>
  );
}

const PEOPLE = [
  'total',
  'pending',
  'queued',
  'sent',
  'delivered',
  'read',
  'failed',
  'notOnWhatsApp',
  'optedOut',
  'skipped',
] as const;
const BROUGHT = ['visits', 'signUps', 'mechanicApplications', 'orders'] as const;

function People({ c, brought }: { c: CampaignDetail; brought: CampaignResults['items'][number] | null }) {
  const t = useTranslations('adminCampaigns');
  const locale = useLocale();
  const n = (v: number) => formatCount(v, locale);
  return (
    <div className={adminCard}>
      <h3 className={heading}>{t('numbers_title')}</h3>
      <Figures items={PEOPLE.map((k) => ({ label: t(`count_${k}`), value: n(c.counts[k]) }))} />
      <Reasons title={t('failures_title')} rows={c.failures} />
      <Reasons title={t('skips_title')} rows={c.skips} />
      <p className="mt-3 text-sm text-muted">{t('numbers_note')}</p>
      <h3 className={`mt-5 ${heading}`}>{t('results_title')}</h3>
      {c.startedAt === null || brought === null ? (
        <div className="mt-1 text-sm text-muted">{t('results_none')}</div>
      ) : (
        <>
          <Figures items={BROUGHT.map((k) => ({ label: t(k), value: n(brought[k]) }))} />
          <p className="mt-3 text-sm text-muted">{t('results_note')}</p>
        </>
      )}
    </div>
  );
}

function Reasons({ title, rows }: { title: string; rows: CampaignDetail['failures'] }) {
  const t = useTranslations('adminCampaigns');
  const locale = useLocale();
  if (rows.length === 0) return null;
  return (
    <div className="mt-4">
      <h4 className="text-sm font-bold text-ink">{title}</h4>
      <ul className="mt-1 space-y-1 text-sm text-ink">
        {rows.map((r) => {
          const w = whyOf(r.reason);
          return (
            <li key={r.reason} className="flex justify-between gap-4">
              <span>{'code' in w ? t(w.key, { code: w.code }) : t(w.key)}</span>
              <span className="font-bold tabular-nums">{formatCount(r.count, locale)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The message in every language it has, the one that goes out first; exactly the texts Meta has. */
function Message({ c }: { c: CampaignDetail }) {
  const t = useTranslations('adminCampaigns');
  const locale = useLocale();
  return (
    <div className={adminCard}>
      <h3 className={heading}>{t('message_title')}</h3>
      {c.lastDay ? (
        <div className="mt-1 text-sm text-ink">
          {t('message_last_day', { day: formatDate(`${c.lastDay}T06:00:00Z`, locale) })}
        </div>
      ) : null}
      <div className="mt-3 space-y-4">
        {messageLanguages(c).map((lang) => {
          const m = c.message[lang];
          if (!m) return null;
          return (
            <div key={lang}>
              <h4 className="text-sm font-bold text-ink">{t(`message_${lang}`)}</h4>
              <div className="text-sm text-muted">
                {t('meta_status', { status: t(metaStatusKey(c.templateStatus[lang])) })}
              </div>
              <div
                lang={lang}
                data-campaign-message={lang}
                className="mt-2 max-w-sm rounded-card border border-line-card bg-surface-alt p-3 text-sm text-ink"
              >
                {m.image ? (
                  // The very file WhatsApp fetches, as it is.
                  <Image
                    unoptimized
                    src={new URL(m.image).pathname}
                    alt={t('message_image_alt')}
                    width={1200}
                    height={628}
                    className="mb-2 h-auto w-full rounded-lg"
                  />
                ) : null}
                <WhatsAppText text={m.body} />
                <div className="mt-2 text-xs text-muted">{m.footer}</div>
                {m.button ? (
                  <div className="mt-2 border-t border-line pt-2 text-center font-bold">
                    <span className="sr-only">{t('message_button')}: </span>
                    {m.button.label}
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** WhatsApp shows *stars* as bold and keeps the line breaks. */
function WhatsAppText({ text }: { text: string }) {
  return (
    <div className="[overflow-wrap:anywhere] whitespace-pre-line">
      {text
        .split(/(\*[^*\n]+\*)/u)
        .map((part, i) =>
          /^\*[^*\n]+\*$/u.test(part) ? <strong key={i}>{part.slice(1, -1)}</strong> : part,
        )}
    </div>
  );
}

function About({ c }: { c: CampaignDetail }) {
  const t = useTranslations('adminCampaigns');
  const locale = useLocale();
  const when = (iso: string) => formatDateTimeIst(iso, locale);
  const rows: [string, string, boolean?][] = [
    [t('about_audience'), t(`audience_${c.audience}`)],
    [
      t('about_language'),
      c.audience === 'imported_list' ? t(`language_${c.language}`) : t('about_language_own'),
    ],
    [t('about_basis'), t(`basis_${c.consentBasis}`)],
    [t('about_note'), c.consentNote, true],
  ];
  return (
    <div className={adminCard}>
      <h3 className={heading}>{t('about_title')}</h3>
      <dl className="mt-2 space-y-2 text-sm">
        {rows.map(([label, value, typed]) => (
          <div key={label}>
            <dt className="text-muted">{label}</dt>
            <dd
              className="font-bold [overflow-wrap:anywhere] text-ink"
              {...(typed ? { 'data-user-content': true } : {})}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 space-y-1 text-sm text-muted">
        <div>
          {t('about_created')}: <Colleague name={c.createdBy} />, {when(c.createdAt)}
        </div>
        {c.startedAt ? (
          <div>
            {t('about_started')}: <Colleague name={c.startedBy} />, {when(c.startedAt)}
          </div>
        ) : null}
        {c.audience === 'imported_list' ? (
          <div>
            {c.listDeletedAt
              ? t('keep_done', { when: when(c.listDeletedAt) })
              : t('keep_note', { days: c.keepDays })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** A staff member by the name they typed; without one, our word for them. */
function Colleague({ name }: { name: string | null }) {
  const t = useTranslations('adminCampaigns');
  return name === null ? t('somebody') : <span data-user-content>{name}</span>;
}

function History({ c }: { c: CampaignDetail }) {
  const t = useTranslations('adminCampaigns');
  const locale = useLocale();
  const words = (e: CampaignDetail['events'][number]) => {
    switch (e.kind) {
      case 'moved':
        return e.to && e.to !== 'draft' ? t(`ev_moved_${e.to}`) : t('ev_edited');
      case 'batch_queued':
        return t('ev_batch_queued', { batch: e.batch ?? 0, count: e.count ?? 0 });
      case 'list_built':
        return t('ev_list_built', { count: e.count ?? 0 });
      case 'list_deleted':
        return t('ev_list_deleted', { count: e.count ?? 0 });
      case 'limit_changed':
        return e.count !== null && e.count < NO_DAILY_LIMIT
          ? t('ev_limit_changed', { limit: formatCount(e.count, locale) })
          : t('ev_limit_none');
      case 'created':
      case 'edited':
      case 'held_no_answer':
      case 'held_daily_limit':
      case 'test_sent':
        return t(`ev_${e.kind}`);
    }
  };
  return (
    <div className={adminCard}>
      <h3 className={heading}>{t('history_title')}</h3>
      <ol className="mt-2 space-y-2 text-sm">
        {c.events.map((e) => (
          <li key={e.id}>
            <div className="font-bold text-ink">{words(e)}</div>
            {e.kind === 'moved' && e.reason ? (
              <div className="text-ink">{t(`reason_${e.reason}`)}</div>
            ) : null}
            <div className="text-muted">
              {formatDateTimeIst(e.at, locale)}, {e.system ? t('by_system') : <Colleague name={e.by} />}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
