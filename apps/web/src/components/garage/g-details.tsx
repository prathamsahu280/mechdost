'use client';

import { useLocale, useTranslations } from 'next-intl';
import { lazy, Suspense, useState, type KeyboardEvent } from 'react';
import { GarageAiSlot } from '@/components/garage-ai/slot';
import { track } from '@/lib/analytics';
import { detailTabs, setupItems, type DetailTab } from '@/lib/garage/page-model';
import type { GarageVehicleDto } from '@/lib/garage/types';
import type { GarageActions } from '@/lib/garage/use-garage';
import { useLoose } from './garage-ui';

// The heavier panels load when their tab opens (JS budget).
const GarageParts = lazy(() => import('./garage-parts').then((m) => ({ default: m.GarageParts })));
const GaragePapers = lazy(() => import('./garage-papers').then((m) => ({ default: m.GaragePapers })));
const GarageReminders = lazy(() =>
  import('./garage-reminders').then((m) => ({ default: m.GarageReminders })),
);

export type { DetailTab } from '@/lib/garage/page-model';

/** The separate "use AI on my vehicle records" consent (DPDP purpose `garage_ai`): off until switched on, withdrawable. */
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
    if (ok)
      track('click', {
        id: next ? 'garage_ai_consent_on' : 'garage_ai_consent_off',
        path: window.location.pathname,
      });
    else setError(true);
  }

  return (
    <div className="mt-4 border-t border-(--g-edge) pt-4">
      <p id="garage-ai-consent-body" className="text-sm text-(--g-soft)">
        {ai('consentBody')}
      </p>
      <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-sm font-bold">
        <input
          type="checkbox"
          role="switch"
          checked={granted}
          disabled={busy}
          aria-describedby="garage-ai-consent-body"
          onChange={(e) => void change(e.currentTarget.checked)}
          className="size-5 accent-[#d2461a]"
        />
        {granted ? ai('consentWithdraw') : ai('consentCheckbox')}
      </label>
      <p role="status" className="mt-1 text-sm text-(--g-soft)">
        {error ? '' : granted ? t('aiConsentOn') : t('aiConsentOff')}
      </p>
      {error ? (
        <p role="alert" className="text-sm font-bold text-(--g-bad)">
          {t('aiConsentError')}
        </p>
      ) : null}
    </div>
  );
}

function AskPanel({
  vehicleId,
  aiConsent,
  actions,
}: {
  vehicleId: string;
  aiConsent: boolean;
  actions: GarageActions;
}) {
  const t = useTranslations('garage');
  const locale = useLocale();
  return (
    <section aria-labelledby="garage-ask-title" className="rounded-2xl">
      <h3 id="garage-ask-title" className="font-heading text-lg font-extrabold">
        {t('askTitle')}
      </h3>
      <GarageAiSlot vehicleId={vehicleId} locale={locale} />
      <AiConsent granted={aiConsent} actions={actions} />
    </section>
  );
}

/**
 * Below the demo's pieces: the v3 sections as pill tabs (parts health, papers, reminders, ask). Same tab semantics
 * as before (roving focus, arrows, Home and End); the panel bodies are the existing My Garage panels, which read the
 * page's night colours through the scoped tokens.
 */
export function GDetails({
  vehicle,
  actions,
  aiConsent,
  aiEnabled,
  tab,
  onTab,
}: {
  vehicle: GarageVehicleDto;
  actions: GarageActions;
  aiConsent: boolean;
  aiEnabled: boolean;
  tab: DetailTab;
  onTab: (t: DetailTab) => void;
}) {
  const t = useTranslations('garage');
  const tabs = detailTabs(aiEnabled);
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const i = tabs.indexOf(tab);
    const next =
      e.key === 'ArrowRight'
        ? i + 1
        : e.key === 'ArrowLeft'
          ? i - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? tabs.length - 1
              : null;
    if (next === null) return;
    e.preventDefault();
    const target = tabs[(next + tabs.length) % tabs.length];
    if (!target) return;
    onTab(target);
    document.getElementById(`garage-tab-${target}`)?.focus();
  }
  return (
    <section className="g-card" aria-labelledby="g-details-h" id="garage-details">
      <div className="g-head">
        <h2 id="g-details-h">{t('g_detailsTitle')}</h2>
      </div>
      <div role="tablist" aria-label={t('tabsLabel')} onKeyDown={onKey} className="g-tabs">
        {tabs.map((id) => (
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
              track('click', { id: `garage_tab_${id}`, path: window.location.pathname });
            }}
          >
            {t(`tab_${id}`)}
          </button>
        ))}
      </div>
      {/* No fixed minimum height: a short panel (the one-line parts summary) left ~90 px of blank card under it (R2-6). */}
      <div id="garage-panel" role="tabpanel" aria-labelledby={`garage-tab-${tab}`} className="mt-4">
        <Suspense fallback={<div className="skeleton h-40 rounded-card" aria-hidden="true" />}>
          {tab === 'parts' ? <GarageParts vehicle={vehicle} actions={actions} /> : null}
          {tab === 'papers' ? <GaragePapers vehicle={vehicle} actions={actions} /> : null}
          {tab === 'reminders' ? <GarageReminders vehicle={vehicle} actions={actions} /> : null}
          {tab === 'ask' && aiEnabled ? (
            <AskPanel vehicleId={vehicle.id} aiConsent={aiConsent} actions={actions} />
          ) : null}
        </Suspense>
      </div>
    </section>
  );
}

/** The set-up ring card: how much of this garage is filled in (details, km, insurance, PUC, RC, reminders). */
export function GSetup({ vehicle, now }: { vehicle: GarageVehicleDto; now: Date }) {
  const t = useTranslations('garage');
  const loose = useLoose();
  const items = setupItems(vehicle, now);
  const done = items.filter((i) => i.done).length;
  const C = 2 * Math.PI * 26;
  return (
    <section className="g-card g-setup" aria-labelledby="g-setup-h">
      <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
        <circle cx="32" cy="32" r="26" fill="none" stroke="var(--g-edge2)" strokeWidth="7" />
        <circle
          cx="32"
          cy="32"
          r="26"
          fill="none"
          stroke="var(--g-lamp)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={`${String((C * done) / items.length)} ${String(C)}`}
          transform="rotate(-90 32 32)"
        />
        <text
          x="32"
          y="37"
          textAnchor="middle"
          fontWeight="800"
          fontSize="16"
          fill="var(--g-text)"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          {done}/{items.length}
        </text>
      </svg>
      <div className="min-w-0">
        <h2 id="g-setup-h" className="font-heading text-lg font-extrabold">
          {t('g_setup')}
        </h2>
        <ul>
          {items.map((i) => (
            <li key={i.key} data-done={i.done ? 'true' : 'false'}>
              {i.done ? <span className="sr-only">{t('g_setupDone')}</span> : null}
              {loose(`g_s_${i.key}`)}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
