'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CampaignList, CampaignResults, CampaignSummary } from '@mechdost/shared/admin-campaigns-api';
import { formatCount } from '@/lib/admin-analytics-view';
import { fetchCampaignResults, fetchCampaigns } from '@/lib/admin-campaigns-api';
import { CAMPAIGN_TONE } from '@/lib/admin-campaigns-view';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import { adminCard, AdminSkeleton, EmptyState, StatusBadge } from '../admin-ui';
import { portalPrimary, portalQuiet } from '../portal-styles';
import { CampaignView } from './campaign-view';
import { CreateForm } from './create-form';

const nextFrame = (run: () => void) => void window.requestAnimationFrame(run);
/** What the address may name: a campaign, or the form of a new one. */
const VIEW = /^(?:new|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u;

/**
 * Admin → Notifications → Campaigns (founder 2026-12-25; spec 08, spec 10 "Campaigns"). Three views in one place, no dialog: the list, a new
 * campaign, one campaign. The address names the view, so Back leads from a campaign to the list. Owners only; the API refuses everybody
 * else. Counts everywhere, a number nowhere. Lazy chunk.
 */
export function CampaignsPanel() {
  const t = useTranslations('adminCampaigns');
  const p = useTranslations('portal');
  const locale = useLocale();
  const [data, setData] = useState<CampaignList | null>(null);
  const [results, setResults] = useState<CampaignResults['items']>([]);
  const [error, setError] = useState<CommonErrorKey | null>(null);
  const wanted = useSearchParams().get('campaign') ?? '';
  const view = VIEW.test(wanted) ? wanted : null;
  const [made, setMade] = useState<string | null>(null);
  const before = useRef(view);

  const load = useCallback(async () => {
    const list = await fetchCampaigns(locale);
    if (!list.ok) {
      setError(commonErrorKey(list.code));
      return;
    }
    setError(null);
    setData(list.data);
    // The visits come from a report of their own: the list does not wait for it, and stands without it.
    if (list.data.items.some((c) => c.startedAt !== null)) {
      const brought = await fetchCampaignResults(locale);
      if (brought.ok) setResults(brought.data.items);
    }
  }, [locale]);
  useEffect(() => {
    void load();
  }, [load]);

  function go(to: string | null, how: 'pushState' | 'replaceState' = 'pushState') {
    const at = to === null ? '' : `&campaign=${to}`;
    window.history[how](null, '', `${window.location.pathname}?tab=campaigns${at}`);
  }
  // Back on the list, by our button or the browser's: look again, and go on where the reader was.
  useEffect(() => {
    const left = before.current;
    before.current = view;
    if (view !== null || left === null) return;
    void load();
    nextFrame(() => {
      const there = document.getElementById(`campaign-${left}`) ?? document.getElementById('campaigns-title');
      there?.focus();
    });
  }, [view, load]);

  if (view !== null && view !== 'new')
    return (
      <CampaignView
        key={view}
        id={view}
        made={view === made}
        brought={results.find((r) => r.id === view) ?? null}
        onBack={() => {
          go(null);
        }}
      />
    );

  return (
    <section aria-labelledby="campaigns-title" className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="campaigns-title" tabIndex={-1} className="font-heading text-lg font-extrabold text-ink">
            {t('tab')}
          </h2>
          <p className="mt-0.5 text-sm text-muted">{t('intro')}</p>
        </div>
        {view === null && data && data.items.length > 0 ? (
          <button
            type="button"
            id="campaign-new"
            data-track="admin_campaign_new"
            className={portalPrimary}
            onClick={() => {
              go('new');
            }}
          >
            {t('new')}
          </button>
        ) : null}
      </div>
      {error ? (
        <div role="alert" className={`${adminCard} space-y-3`}>
          <p className="text-sm font-bold text-error">{p(error)}</p>
          <button
            type="button"
            data-track="admin_campaigns_retry"
            className={portalQuiet}
            onClick={() => void load()}
          >
            {t('retry')}
          </button>
        </div>
      ) : data === null ? (
        <AdminSkeleton rows={3} label={t('loading')} />
      ) : view === 'new' ? (
        <CreateForm
          data={data}
          onCancel={() => {
            go(null);
          }}
          onMade={(id) => {
            setMade(id);
            // Back then leads to the list, not to a form that would make a second one.
            go(id, 'replaceState');
          }}
        />
      ) : data.items.length === 0 ? (
        <EmptyState
          title={t('empty_title')}
          hint={t('empty_hint')}
          action={
            <button
              type="button"
              data-track="admin_campaign_new"
              className={portalPrimary}
              onClick={() => {
                go('new');
              }}
            >
              {t('new')}
            </button>
          }
        />
      ) : (
        <ul className="grid gap-3">
          {data.items.map((c) => (
            <li key={c.id} className={adminCard}>
              <CampaignRow
                c={c}
                brought={results.find((r) => r.id === c.id) ?? null}
                onOpen={() => {
                  setMade(null);
                  go(c.id);
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const SHOWN = ['total', 'sent', 'delivered', 'read', 'failed', 'optedOut'] as const;

function CampaignRow({
  c,
  brought,
  onOpen,
}: {
  c: CampaignSummary;
  brought: CampaignResults['items'][number] | null;
  onOpen: () => void;
}) {
  const t = useTranslations('adminCampaigns');
  const locale = useLocale();
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <h3
            id={`campaign-${c.id}-title`}
            data-user-content
            className="font-heading text-base font-extrabold [overflow-wrap:anywhere] text-ink"
          >
            {c.title}
          </h3>
          <div className="mt-0.5 text-sm text-muted">{t(`audience_${c.audience}`)}</div>
          {c.reason && c.reason !== 'staff' ? (
            <div className="mt-1 text-sm font-bold text-ink">{t(`reason_${c.reason}`)}</div>
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge tone={CAMPAIGN_TONE[c.status]}>{t(`status_${c.status}`)}</StatusBadge>
          <button
            type="button"
            // The 24 px status pill and this 44 px button are centred on each other: the size difference is the design.
            data-align-exempt
            id={`campaign-${c.id}`}
            aria-describedby={`campaign-${c.id}-title`}
            data-track="admin_campaign_open"
            // Gets the focus on the way back: clear of the bars that stay at the top and, on a phone, at the bottom.
            className={`${portalQuiet} scroll-mt-52 scroll-mb-28`}
            onClick={onOpen}
          >
            {t('open')}
          </button>
        </div>
      </div>
      <Figures
        items={[
          ...SHOWN.map((k) => ({ label: t(`count_${k}`), value: formatCount(c.counts[k], locale) })),
          ...(brought
            ? (['visits', 'signUps'] as const).map((k) => ({
                label: t(k),
                value: formatCount(brought[k], locale),
              }))
            : []),
        ]}
      />
    </>
  );
}

/** A few counts side by side: the words small, the figures lined up. */
export function Figures({ items }: { items: readonly { label: string; value: string }[] }) {
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 tab:grid-cols-4">
      {items.map((i) => (
        <div key={i.label} className="flex flex-col-reverse justify-end">
          <dt className="text-xs text-muted">{i.label}</dt>
          <dd className="font-heading text-lg leading-6 font-extrabold text-ink tabular-nums">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}
