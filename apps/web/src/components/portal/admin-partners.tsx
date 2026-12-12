'use client';

import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { Part, useSectionParts } from './admin-ia/sub-sections';
import { useState, type SyntheticEvent } from 'react';
import {
  partnerStatus,
  setPartnerStatus,
  usePartnerHistory,
  type PartnerKind,
  type PartnerStatus,
} from '@/demo/partner-status';
import { localizeShop, localizeWorkshop } from '@/demo/i18n/localize';
import { allShops } from '@/demo/shops';
import { APPLICATION_STAGES } from '@/demo/store';
import { useApplications } from '@/demo/partner-store';
import { DEMO_WORKSHOPS } from '@/demo/workshops';
import { track } from '@/lib/analytics';
import { useAdminPanels } from '@/lib/use-admin-permissions';
import { AUTH_MODE } from '@/lib/auth/mode';
import { formatDate } from '@/lib/format';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';
import { AdminInvites } from './admin-invites';
import { AdminAgreement } from './agreement-cards';
import { AdminPriceRequests } from './admin-price-requests';
import { StatusBadge, adminCard } from './admin-ui';

/** Real sign-in: workshops are added, edited and paused on the API (Stream E, 2026-11-14). */
const AdminWorkshopsApi = dynamic(() => import('./admin-workshops-api').then((m) => m.AdminWorkshopsApi), {
  ssr: false,
  loading: () => <div className="skeleton h-64 rounded-card" aria-hidden="true" />,
});
/** Real sign-in: shops are listed, edited, paused and given products on the API (shop management, 2026-11-14). */
const AdminShopsApi = dynamic(() => import('./admin-shops-api').then((m) => m.AdminShopsApi), {
  ssr: false,
  loading: () => <div className="skeleton h-64 rounded-card" aria-hidden="true" />,
});
const panelLoading = () => <div className="skeleton h-40 rounded-card" aria-hidden="true" />;
/** Real sign-in (audit batch B 2026-12-02): mechanics' standing, workshop change requests, what MechDost owes shops. */
const AdminMechanicsApi = dynamic(() => import('./admin-partners-api').then((m) => m.AdminMechanicsApi), {
  ssr: false,
  loading: panelLoading,
});
const AdminWorkshopChangesApi = dynamic(
  () => import('./admin-partners-api').then((m) => m.AdminWorkshopChangesApi),
  { ssr: false, loading: panelLoading },
);
const AdminPayoutEntriesApi = dynamic(
  () => import('./admin-partners-api').then((m) => m.AdminPayoutEntriesApi),
  { ssr: false, loading: panelLoading },
);
/** The demo partner tabs (browser store); real sign-in uses the API panels instead. */
const PARTNER_TABS: readonly PartnerKind[] = ['shop', 'workshop', 'mechanic'];

type Action = 'pause' | 'suspend' | 'resume' | 'reactivate';
const TARGET: Record<Action, PartnerStatus> = {
  pause: 'paused',
  suspend: 'suspended',
  resume: 'active',
  reactivate: 'active',
};
const ACTIONS: Record<PartnerStatus, Action[]> = {
  active: ['pause', 'suspend'],
  paused: ['resume', 'suspend'],
  suspended: ['reactivate'],
};

interface Partner {
  slug: string;
  name: string;
  area: string;
}

/**
 * Admin control over partners (decision 2026-11-01, permission `partners:approve`): pause or suspend any shop,
 * workshop or mechanic with a reason the partner sees, and reactivate. Every change is kept in the history.
 */
export function AdminPartners({ actor }: { actor: string }) {
  // Each card only for the roles whose API calls allow it (shared access table, audit batch B).
  const panels = useAdminPanels('partners');
  const shell = useTranslations('adminShell');
  const real = AUTH_MODE === 'firebase';
  const hasList =
    !real || panels.includes('shops') || panels.includes('workshops') || panels.includes('mechanics');
  // The parts of the page, declared here (spec 08 "Admin shell"): the list first (the daily work), then the rest.
  useSectionParts(
    [
      ...(hasList ? [{ id: 'list', label: shell('part_list') }] : []),
      ...(panels.includes('price_requests') ? [{ id: 'prices', label: shell('part_prices') }] : []),
      ...(panels.includes('invites') ? [{ id: 'invites', label: shell('part_invites') }] : []),
      ...(panels.includes('agreement') ? [{ id: 'agreement', label: shell('part_agreement') }] : []),
      ...(real && panels.includes('workshop_changes')
        ? [{ id: 'changes', label: shell('part_changes') }]
        : []),
      ...(real && panels.includes('payouts') ? [{ id: 'payouts', label: shell('part_payouts') }] : []),
      ...(real ? [] : [{ id: 'history', label: shell('part_history') }]),
    ],
    hasList ? 'list' : null,
  );

  return (
    <section aria-labelledby="admin-page-title" className="space-y-4">
      {panels.includes('invites') ? (
        <Part id="invites">
          <AdminInvites />
        </Part>
      ) : null}

      {panels.includes('price_requests') ? (
        <Part id="prices">
          <AdminPriceRequests />
        </Part>
      ) : null}

      {panels.includes('agreement') ? (
        <Part id="agreement">
          <AdminAgreement />
        </Part>
      ) : null}

      <Part id="list">
        {real && panels.includes('shops') ? <AdminShopsApi /> : null}

        {real && panels.includes('workshops') ? <AdminWorkshopsApi /> : null}

        {real && panels.includes('mechanics') ? <AdminMechanicsApi /> : null}
      </Part>

      <Part id="changes">
        {real && panels.includes('workshop_changes') ? <AdminWorkshopChangesApi /> : null}
      </Part>

      <Part id="payouts">{real && panels.includes('payouts') ? <AdminPayoutEntriesApi /> : null}</Part>

      {real ? null : <DemoPartnerTabs actor={actor} />}
    </section>
  );
}

/** The browser demo: pause, suspend and resume on the demo store, with its history. */
function DemoPartnerTabs({ actor }: { actor: string }) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const [tab, setTab] = useState<PartnerKind>(PARTNER_TABS[0] ?? 'mechanic');
  const history = usePartnerHistory();
  const applications = useApplications();

  const mechanics: Partner[] = applications
    .filter((a) => a.kind === 'mechanic' && !a.rejected && a.stage === APPLICATION_STAGES.length - 1)
    .map((a) => ({ slug: a.code, name: a.name, area: a.pincode }));
  const lists: Record<PartnerKind, Partner[]> = {
    shop: allShops()
      .map((s) => localizeShop(s, locale))
      .map((s) => ({
        slug: s.slug,
        name: s.name,
        area: s.area,
      })),
    workshop: DEMO_WORKSHOPS.map((w) => localizeWorkshop(w, locale)).map((w) => ({
      slug: w.slug,
      name: w.name,
      area: w.area,
    })),
    mechanic: mechanics,
  };
  const nameOf = (kind: PartnerKind, slug: string) => lists[kind].find((p) => p.slug === slug)?.name ?? slug;

  return (
    <>
      <Part id="list">
        <div role="tablist" aria-label={t('nav_partners')} className="flex flex-wrap gap-2">
          {PARTNER_TABS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              id={`partners-tab-${k}`}
              aria-selected={tab === k}
              aria-controls="partners-panel"
              onClick={() => {
                setTab(k);
              }}
              className={`press inline-flex min-h-11 items-center rounded-button px-5 text-sm font-bold ${
                tab === k
                  ? 'bg-accent-soft text-accent-soft-text'
                  : 'border border-line-card text-ink hover:bg-pill'
              }`}
            >
              {t(`partnersTab_${k}`)} ({lists[k].length})
            </button>
          ))}
        </div>

        <div id="partners-panel" role="tabpanel" aria-labelledby={`partners-tab-${tab}`}>
          {lists[tab].length === 0 ? (
            <p className={`${adminCard} text-sm text-muted`}>{t('mechanicsEmpty')}</p>
          ) : (
            <ul className="space-y-3">
              {lists[tab].map((p) => (
                <PartnerRow key={p.slug} kind={tab} partner={p} actor={actor} />
              ))}
            </ul>
          )}
        </div>
      </Part>

      <Part id="history">
        <section aria-labelledby="partner-history" className={adminCard}>
          <h3 id="partner-history" className="font-heading text-lg font-extrabold text-ink">
            {t('partnerHistory')}
          </h3>
          {history.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{t('partnerHistoryEmpty')}</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {history
                .slice(-10)
                .reverse()
                .map((c) => (
                  <li key={`${c.kind}-${c.slug}-${c.at}`} className="py-2 text-sm text-ink">
                    <span className="font-bold">{nameOf(c.kind, c.slug)}</span> ·{' '}
                    {/* Staff name and reason are typed by staff (user content). */}
                    <span data-user-content>
                      {t('partnerLastChange', {
                        status: t(`partnerStatus_${c.status}`),
                        by: c.by,
                        date: formatDate(c.at, locale),
                        reason: c.reason,
                      })}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </section>
      </Part>
    </>
  );
}

function PartnerRow({ kind, partner, actor }: { kind: PartnerKind; partner: Partner; actor: string }) {
  const t = useTranslations('portal');
  const locale = useLocale();
  usePartnerHistory(); // re-render when any status changes
  const { status, change } = partnerStatus(kind, partner.slug);
  const [action, setAction] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fieldId = `partner-reason-${kind}-${partner.slug}`;

  function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!action) return;
    const reason = new FormData(e.currentTarget).get('reason');
    const result = setPartnerStatus(
      kind,
      partner.slug,
      TARGET[action],
      typeof reason === 'string' ? reason : '',
      actor,
    );
    if (!result.ok) {
      setError(t('partnerErr_reason'));
      document.getElementById(fieldId)?.focus();
      return;
    }
    track('click', { id: `admin_partner_${action}`, path: window.location.pathname });
    setAction(null);
    setError(null);
  }

  return (
    <li className={adminCard}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            data-user-content={kind === 'mechanic' ? true : undefined}
            className="font-heading text-lg font-extrabold text-ink"
          >
            {partner.name}
          </p>
          <p className="text-xs text-muted">{partner.area}</p>
        </div>
        <StatusBadge code={status}>{t(`partnerStatus_${status}`)}</StatusBadge>
      </div>
      {status !== 'active' ? <p className="mt-2 text-sm text-muted">{t(`partnerEffect_${status}`)}</p> : null}
      {change ? (
        <p data-user-content className="mt-1 text-xs text-muted">
          {t('partnerLastChange', {
            status: t(`partnerStatus_${change.status}`),
            by: change.by,
            date: formatDate(change.at, locale),
            reason: change.reason,
          })}
        </p>
      ) : null}

      {action ? (
        <form noValidate onSubmit={onSubmit} className="mt-3">
          <label htmlFor={fieldId} className="text-sm font-bold text-ink">
            {t('partnerReason')}
          </label>
          <input
            id={fieldId}
            name="reason"
            maxLength={300}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${fieldId}-error` : undefined}
            className={portalField}
          />
          {error ? (
            <p id={`${fieldId}-error`} role="alert" className="mt-1 text-sm font-bold text-error">
              {error}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="submit" className={portalPrimary}>
              {t(`partnerConfirm_${action}`, { name: partner.name })}
            </button>
            <button
              type="button"
              onClick={() => {
                setAction(null);
                setError(null);
              }}
              className={portalQuiet}
            >
              {t('partnerCancel')}
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {ACTIONS[status].map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => {
                setAction(a);
              }}
              className={portalQuiet}
            >
              {t(`partnerAction_${a}`)}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}
