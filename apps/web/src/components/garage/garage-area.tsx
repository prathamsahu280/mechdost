'use client';

import { Printer } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { lazy, Suspense, useState, type KeyboardEvent, type ReactNode } from 'react';
import { track } from '@/lib/analytics';
import { useGarage } from '@/lib/garage/use-garage';
import type { GarageVehicleDto } from '@/lib/garage/types';
import type { GarageActions } from '@/lib/garage/use-garage';
import { GarageHeader } from './garage-header';
import { GarageOverview } from './garage-overview';
import { card, focusOpener, primary, quiet } from './garage-ui';

// Heavier tabs load when opened (JS budget; the Overview is what first paint needs).
const GarageParts = lazy(() => import('./garage-parts').then((m) => ({ default: m.GarageParts })));
const GaragePapers = lazy(() => import('./garage-papers').then((m) => ({ default: m.GaragePapers })));
const GarageHistory = lazy(() => import('./garage-history').then((m) => ({ default: m.GarageHistory })));
const GarageReminders = lazy(() =>
  import('./garage-reminders').then((m) => ({ default: m.GarageReminders })),
);
const GaragePrint = lazy(() => import('./garage-print').then((m) => ({ default: m.GaragePrint })));

export const GARAGE_TABS = ['overview', 'parts', 'papers', 'history', 'reminders', 'ask'] as const;
type GarageTab = (typeof GARAGE_TABS)[number];

const path = () => window.location.pathname;

/** Reserved height while the garage loads, so nothing jumps when it arrives (no layout shift). */
const Loading = () => <div className="skeleton h-[28rem] rounded-card" aria-hidden="true" />;

/**
 * The separate "use AI on my vehicle records" consent (DPDP purpose `garage_ai`): off until the owner switches it
 * on, withdrawable at once. A native checkbox with the switch role, its notice text linked as the description, and a
 * polite status line that says what the choice is now.
 */
function AiConsent({ granted, actions }: { granted: boolean; actions: GarageActions }) {
  const t = useTranslations('garage');
  const ai = useTranslations('garageAi');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function change(next: boolean) {
    setBusy(true);
    setError(false);
    const ok = await actions.aiConsent(next);
    setBusy(false);
    if (ok) track('click', { id: next ? 'garage_ai_consent_on' : 'garage_ai_consent_off', path: path() });
    else setError(true);
  }

  return (
    <div className="mt-4 border-t border-line pt-4">
      <p id="garage-ai-consent-body" className="text-sm text-muted">
        {ai('consentBody')}
      </p>
      <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-sm font-bold text-ink">
        <input
          type="checkbox"
          role="switch"
          checked={granted}
          disabled={busy}
          aria-describedby="garage-ai-consent-body"
          onChange={(e) => void change(e.currentTarget.checked)}
          className="size-5 accent-accent-button"
        />
        {granted ? ai('consentWithdraw') : ai('consentCheckbox')}
      </label>
      <p role="status" className="mt-1 text-sm text-muted">
        {error ? '' : granted ? t('aiConsentOn') : t('aiConsentOff')}
      </p>
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {t('aiConsentError')}
        </p>
      ) : null}
    </div>
  );
}

function AskPanel({
  aiEnabled,
  aiConsent,
  actions,
}: {
  aiEnabled: boolean;
  aiConsent: boolean;
  actions: GarageActions;
}) {
  const t = useTranslations('garage');
  return (
    <section aria-labelledby="garage-ask-title" className={card}>
      <h3 id="garage-ask-title" className="font-heading text-lg font-extrabold text-ink">
        {t('askTitle')}
      </h3>
      <p className="mt-2 inline-flex min-h-7 items-center rounded-full bg-pill px-3 text-xs font-bold text-ink">
        {t('comingSoon')}
      </p>
      <p className="mt-3 text-sm text-muted">{aiEnabled ? t('askReady') : t('askBody')}</p>
      <AiConsent granted={aiConsent} actions={actions} />
    </section>
  );
}

function Bays({
  vehicles,
  selected,
  onSelect,
}: {
  vehicles: GarageVehicleDto[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations('garage');
  return (
    <div role="group" aria-label={t('baysLabel')} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {vehicles.map((v, i) => (
        <button
          key={v.id}
          type="button"
          aria-pressed={v.id === selected}
          onClick={() => {
            onSelect(v.id);
            track('click', { id: 'garage_bay_switch', path: path() });
          }}
          className="press flex min-h-14 shrink-0 flex-col items-start justify-center rounded-tile border border-line-card bg-surface px-4 py-2 text-left hover:bg-pill aria-pressed:border-accent-button aria-pressed:bg-accent-soft"
        >
          <span className="text-[11px] font-bold uppercase tracking-wide text-muted">
            {t('bay', { n: i + 1 })}
          </span>
          <span className="max-w-44 truncate text-sm font-bold text-ink">
            {v.make} {v.model}
          </span>
        </button>
      ))}
    </div>
  );
}

function Tabs({ tab, onTab }: { tab: GarageTab; onTab: (t: GarageTab) => void }) {
  const t = useTranslations('garage');
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const i = GARAGE_TABS.indexOf(tab);
    const next =
      e.key === 'ArrowRight'
        ? i + 1
        : e.key === 'ArrowLeft'
          ? i - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? GARAGE_TABS.length - 1
              : null;
    if (next === null) return;
    e.preventDefault();
    const target = GARAGE_TABS[(next + GARAGE_TABS.length) % GARAGE_TABS.length];
    if (!target) return;
    onTab(target);
    document.getElementById(`garage-tab-${target}`)?.focus();
  }
  return (
    <div
      role="tablist"
      aria-label={t('tabsLabel')}
      onKeyDown={onKey}
      className="-mx-1 flex gap-1 overflow-x-auto border-b border-line px-1"
    >
      {GARAGE_TABS.map((id) => (
        <button
          key={id}
          id={`garage-tab-${id}`}
          role="tab"
          type="button"
          aria-selected={tab === id}
          aria-controls="garage-panel"
          tabIndex={tab === id ? 0 : -1}
          onClick={() => {
            onTab(id);
            // The tab strip scrolls sideways on a phone: keep the chosen tab fully in view.
            document
              .getElementById(`garage-tab-${id}`)
              ?.scrollIntoView({ inline: 'center', block: 'nearest' });
            track('click', { id: `garage_tab_${id}`, path: path() });
          }}
          className="press min-h-11 shrink-0 border-b-2 border-transparent px-4 text-sm font-bold text-muted hover:text-ink aria-selected:border-accent-button aria-selected:text-ink"
        >
          {t(`tab_${id}`)}
        </button>
      ))}
    </div>
  );
}

function Empty({ onAdd }: { onAdd: () => void }) {
  const t = useTranslations('garage');
  return (
    <div className={`${card} text-center`}>
      <p className="font-heading text-lg font-extrabold text-ink">{t('emptyTitle')}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted">{t('emptyBody')}</p>
      <button
        type="button"
        data-disclosure-trigger="garage-manage"
        onClick={onAdd}
        className={`${primary} mt-4`}
      >
        {t('emptyCta')}
      </button>
    </div>
  );
}

/**
 * My Garage (design 2026-11-29): the account's vehicle page. Bays to switch vehicle, the header band with the
 * health score, and six tabs. `manage` is the existing add / edit vehicles form (demo or API), shown in a panel.
 */
export function GarageArea({ manage, askEnabled }: { manage: ReactNode; askEnabled?: boolean }) {
  const t = useTranslations('garage');
  const { load, actions, reload } = useGarage();
  // A reminder notice opens /account/garage?vehicle=<id>: that vehicle is the one shown first.
  const [selectedId, setSelectedId] = useState<string | null>(useSearchParams().get('vehicle'));
  const [tab, setTab] = useState<GarageTab>('overview');
  const [manageOpen, setManageOpen] = useState(false);

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="garage-title" className="font-heading text-xl font-extrabold text-ink">
        {t('title')}
      </h2>
      <div className="flex flex-wrap gap-2 print:hidden">
        {load.state === 'ready' && load.garage.vehicles.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              track('click', { id: 'garage_print', path: path() });
              window.print();
            }}
            className={quiet}
          >
            <Printer aria-hidden="true" className="mr-2 size-4" />
            {t('printBtn')}
          </button>
        ) : null}
        {!manageOpen && load.state === 'ready' && load.garage.vehicles.length > 0 ? (
          <button
            type="button"
            data-disclosure-trigger="garage-manage"
            onClick={() => {
              setManageOpen(true);
            }}
            className={quiet}
          >
            {t('manage')}
          </button>
        ) : null}
      </div>
    </div>
  );

  let body: ReactNode;
  if (load.state === 'loading') body = <Loading />;
  else if (load.state === 'error') {
    body = (
      <div role="alert" className={card}>
        <p className="text-sm font-bold text-ink">{t('loadError')}</p>
        <button type="button" onClick={reload} className={`${quiet} mt-3`}>
          {t('retry')}
        </button>
      </div>
    );
  } else if (load.garage.vehicles.length === 0 && !manageOpen) {
    body = (
      <Empty
        onAdd={() => {
          setManageOpen(true);
        }}
      />
    );
  } else if (load.garage.vehicles.length > 0) {
    const vehicles = load.garage.vehicles;
    const vehicle = vehicles.find((v) => v.id === selectedId) ?? vehicles[0];
    if (vehicle)
      body = (
        <Garage
          vehicles={vehicles}
          vehicle={vehicle}
          tab={tab}
          onTab={setTab}
          onSelect={setSelectedId}
          actions={actions}
          askEnabled={askEnabled ?? load.garage.aiEnabled}
          aiConsent={load.garage.aiConsent}
        />
      );
  }

  return (
    <section aria-labelledby="garage-title" className="space-y-4">
      {header}
      {manageOpen ? (
        <div className="space-y-3">
          {manage}
          <button
            type="button"
            data-panel-cancel="garage-manage"
            onClick={() => {
              setManageOpen(false);
              focusOpener('garage-manage');
            }}
            className={quiet}
          >
            {t('manageClose')}
          </button>
        </div>
      ) : null}
      {body}
    </section>
  );
}

function Garage({
  vehicles,
  vehicle,
  tab,
  onTab,
  onSelect,
  actions,
  askEnabled,
  aiConsent,
}: {
  vehicles: GarageVehicleDto[];
  vehicle: GarageVehicleDto;
  tab: GarageTab;
  onTab: (t: GarageTab) => void;
  onSelect: (id: string) => void;
  actions: GarageActions;
  askEnabled: boolean;
  aiConsent: boolean;
}) {
  const t = useTranslations('garage');
  return (
    <>
      <div className="space-y-4 print:hidden">
        {vehicles.length > 1 ? <Bays vehicles={vehicles} selected={vehicle.id} onSelect={onSelect} /> : null}
        <GarageHeader
          vehicle={vehicle}
          actions={actions}
          onShowPapers={() => {
            onTab('papers');
          }}
        />
        <Tabs tab={tab} onTab={onTab} />
        <div id="garage-panel" role="tabpanel" aria-labelledby={`garage-tab-${tab}`} className="min-h-72">
          <Suspense fallback={<div className="skeleton h-72 rounded-card" aria-hidden="true" />}>
            {tab === 'overview' ? <GarageOverview vehicle={vehicle} /> : null}
            {tab === 'parts' ? <GarageParts vehicle={vehicle} actions={actions} /> : null}
            {tab === 'papers' ? <GaragePapers vehicle={vehicle} actions={actions} /> : null}
            {tab === 'history' ? <GarageHistory vehicle={vehicle} actions={actions} /> : null}
            {tab === 'reminders' ? <GarageReminders vehicle={vehicle} actions={actions} /> : null}
            {tab === 'ask' ? (
              <AskPanel aiEnabled={askEnabled} aiConsent={aiConsent} actions={actions} />
            ) : null}
          </Suspense>
        </div>
        <p className="text-xs text-muted">{t('footerNote')}</p>
      </div>
      <Suspense fallback={null}>
        <GaragePrint vehicle={vehicle} />
      </Suspense>
    </>
  );
}
