'use client';

import { useLocale, useTranslations } from 'next-intl';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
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
/** Not `disabled` while a step runs: the focus would fall off the button, and a failed step could not be tried again. */
const primary = `${portalPrimary} aria-disabled:cursor-wait aria-disabled:opacity-60`;

/**
 * Why customers do not see this workshop, and whose turn it is (founder 2026-12-25: staff were left wondering). In plain
 * words on its row in Partners. Looking at the place the owner sent, saying that it is right and showing the workshop to
 * customers are three presses, each with a line on what it means; none does the work of another.
 */
export function WorkshopListingNote({
  workshop: w,
  onChanged,
  onStep,
}: {
  workshop: AdminWorkshop;
  onChanged: () => Promise<void>;
  /** What a step did, for the card around this box: the box itself may be gone by then. */
  onStep: (message: string) => void;
}) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const may = useAdminCan('workshop_change_decide');
  const [change, setChange] = useState<AdminWorkshopChangeDto | null>(null);
  const [looking, setLooking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const changeId = change?.id ?? null;
  // "Look at the location" became the location: read on from the box's title.
  useEffect(() => {
    if (changeId !== null) title.current?.focus();
  }, [changeId]);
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
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await adminApi(locale, '/admin/workshop-changes', AdminWorkshopChangeList);
    setBusy(false);
    if (!res.ok) {
      setError(res.code);
      return;
    }
    const mine = res.data.changes.find((c) => c.workshopId === w.id && c.kind === 'location') ?? null;
    setChange(mine);
    if (mine) return;
    await onChanged(); // decided meanwhile by a colleague
    onStep(t('wchanges_errDecided'));
  }

  async function set(patch: { locationVerified: true } | { published: true }) {
    if (busy) return;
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
    onStep(t('published' in patch ? 'wsl_doneShown' : 'wsl_doneChecked'));
  }

  return (
    <section
      aria-labelledby={`wsl-${w.id}`}
      data-listing-stage={stage}
      className="mt-4 space-y-3 rounded-tile border border-line-card bg-surface-alt p-4"
    >
      <div>
        <h3
          id={`wsl-${w.id}`}
          ref={title}
          tabIndex={-1}
          data-dialog-title
          className="font-heading text-base font-extrabold text-ink"
        >
          {t('wsl_title')}
        </h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink">
          {missing.map((k) => (
            <li key={k}>{t(k)}</li>
          ))}
        </ul>
      </div>
      <p className="text-sm font-bold text-ink">{t(`wsl_turn_${stage}`)}</p>
      <p className="text-sm text-muted">{t(`wsl_help_${stage}`)}</p>
      {/* What the pin is compared with. */}
      {(stage === 'decide' || stage === 'check') && !w.listing.addressMissing ? (
        <p className="text-sm text-ink">
          <span className="font-bold">{t('appAddress')}:</span>{' '}
          <span data-user-content>
            {(locale === 'hi' ? w.addressLineHi : null) ?? w.addressLine}, {w.pincode}
          </span>
        </p>
      ) : null}

      {may && stage === 'decide' ? (
        change ? (
          <ul>
            <WorkshopChangeRow
              change={change}
              mapOpen
              onDecided={async () => {
                setChange(null);
                await onChanged();
              }}
              onDone={(message) => {
                onStep(message); // the workshop itself is on the screen
              }}
            />
          </ul>
        ) : (
          <button type="button" aria-disabled={busy} className={primary} onClick={() => void look()}>
            {t('wsl_look')}
          </button>
        )
      ) : null}

      {may && stage === 'check' ? (
        <>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-disabled={busy}
              className={primary}
              onClick={() => void set({ locationVerified: true })}
            >
              {t('wsl_markChecked')}
            </button>
            <button
              type="button"
              className={portalQuiet}
              onClick={() => {
                setLooking((v) => !v);
              }}
            >
              {t(looking ? 'wsl_hideMap' : 'wsl_showMap')}
            </button>
          </div>
          {looking ? (
            <Suspense fallback={<div className="skeleton h-64 rounded-card tab:h-80" aria-hidden="true" />}>
              <AdminPlaceMap place={{ lat: w.lat, lng: w.lng }} before={null} />
            </Suspense>
          ) : null}
        </>
      ) : null}

      {may && stage === 'publish' ? (
        <button
          type="button"
          aria-disabled={busy}
          className={primary}
          onClick={() => void set({ published: true })}
        >
          {t('wsl_show')}
        </button>
      ) : null}
      {error ? <ServiceApiError code={error} /> : null}
    </section>
  );
}
