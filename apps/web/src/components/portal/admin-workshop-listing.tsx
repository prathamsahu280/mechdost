'use client';

import { useLocale, useTranslations } from 'next-intl';
import { lazy, Suspense, useState } from 'react';
import { AdminWorkshopChangeList, type AdminWorkshopChangeDto } from '@mechdost/shared/admin-partners-api';
import { WorkshopSavedDto, type AdminWorkshop } from '@mechdost/shared/service-api';
import { listingStage } from '@mechdost/shared/workshop-listing';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';
import { useAdminCan } from '@/lib/use-admin-permissions';
import { WorkshopChangeRow } from './admin-partners-api';
import { portalPrimary, portalQuiet } from './portal-styles';
import { ServiceApiError } from './service-api-error';

const AdminPlaceMap = lazy(() => import('./admin-place-map'));

/**
 * Why customers do not see this workshop, and whose turn it is (founder 2026-12-25: staff were left wondering). In plain
 * words on its row in Partners. Looking at the place the owner sent, saying that it is right and showing the workshop to
 * customers are three presses, each with a line on what it means; none does the work of another.
 */
export function WorkshopListingNote({
  workshop: w,
  onChanged,
}: {
  workshop: AdminWorkshop;
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const may = useAdminCan('workshop_change_decide');
  const [change, setChange] = useState<AdminWorkshopChangeDto | null>(null);
  const [looking, setLooking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!w.listing) return null;
  const stage = listingStage({ ...w, ...w.listing });
  if (stage === 'live' || stage === 'stopped') return null;
  const missing = [
    ...(w.listing.addressMissing ? (['wsl_noAddress'] as const) : []),
    ...(w.listing.pinAtPinCentre && !w.locationVerified ? (['wsl_pinCentre'] as const) : []),
    ...(w.locationVerified ? [] : (['wsl_notChecked'] as const)),
    ...(w.published ? [] : (['wsl_notListed'] as const)),
  ];

  async function look() {
    setBusy(true);
    setError(null);
    const res = await adminApi(locale, '/admin/workshop-changes', AdminWorkshopChangeList);
    setBusy(false);
    if (!res.ok) {
      setError(res.code);
      return;
    }
    const mine = res.data.changes.find((c) => c.workshopId === w.id && c.kind === 'location') ?? null;
    if (!mine) await onChanged(); // decided meanwhile by a colleague
    setChange(mine);
  }

  async function set(patch: { locationVerified: true } | { published: true }) {
    setBusy(true);
    setError(null);
    const res = await adminApi(locale, `/admin/workshops/${w.id}`, WorkshopSavedDto, {
      method: 'PATCH',
      body: { version: w.version, ...patch },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.code);
      return;
    }
    track('click', {
      id: 'published' in patch ? 'admin_workshop_show' : 'admin_workshop_location_checked',
      path: window.location.pathname,
    });
    setLooking(false);
    await onChanged();
  }

  return (
    <section
      aria-labelledby={`wsl-${w.id}`}
      data-listing-stage={stage}
      className="mt-4 space-y-3 rounded-tile border border-line-card bg-surface-alt p-4"
    >
      <div>
        <h4 id={`wsl-${w.id}`} className="font-heading text-base font-extrabold text-ink">
          {t('wsl_title')}
        </h4>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink">
          {missing.map((k) => (
            <li key={k}>{t(k)}</li>
          ))}
        </ul>
      </div>
      <p className="text-sm font-bold text-ink">{t(`wsl_turn_${stage}`)}</p>
      <p className="text-sm text-muted">{t(`wsl_help_${stage}`)}</p>

      {may && stage === 'decide' ? (
        change ? (
          <ul>
            <WorkshopChangeRow
              change={change}
              onDecided={async () => {
                setChange(null);
                await onChanged();
              }}
              onDone={() => undefined}
            />
          </ul>
        ) : (
          <button type="button" disabled={busy} className={portalPrimary} onClick={() => void look()}>
            {t('wsl_look')}
          </button>
        )
      ) : null}

      {may && stage === 'check' ? (
        <>
          {looking ? (
            <Suspense fallback={<div className="skeleton h-64 rounded-card" aria-hidden="true" />}>
              <AdminPlaceMap place={{ lat: w.lat, lng: w.lng }} before={null} />
            </Suspense>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              className={portalPrimary}
              onClick={() => void set({ locationVerified: true })}
            >
              {t('wsl_markChecked')}
            </button>
            <button
              type="button"
              className={portalQuiet}
              aria-expanded={looking}
              onClick={() => {
                setLooking((v) => !v);
              }}
            >
              {t(looking ? 'wsl_hideMap' : 'wsl_showMap')}
            </button>
          </div>
        </>
      ) : null}

      {may && stage === 'publish' ? (
        <button
          type="button"
          disabled={busy}
          className={portalPrimary}
          onClick={() => void set({ published: true })}
        >
          {t('wsl_show')}
        </button>
      ) : null}
      {error ? <ServiceApiError code={error} /> : null}
    </section>
  );
}
