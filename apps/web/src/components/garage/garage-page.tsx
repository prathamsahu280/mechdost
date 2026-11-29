'use client';

import { Printer } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSession, useSessionBlocked } from '@/demo/session';
import { useHydrated } from '@/demo/store';
import { track } from '@/lib/analytics';
import { DATA_MODE } from '@/lib/data-mode';
import { confetti } from '@/lib/garage/confetti';
import { MAX_BAYS, paperOfKind, type RoadGroup } from '@/lib/garage/page-model';
import type { GarageVehicleDto, PaperDto } from '@/lib/garage/types';
import { useGarage } from '@/lib/garage/use-garage';
import { loginHref } from '@/lib/record-links';
import { GBay } from './g-bay';
import { GDetails, GSetup, type DetailTab } from './g-details';
import { GHealth } from './g-health';
import { GLog, GSpends } from './g-ledger';
import { GGate } from './g-gate';
import { GNext, GRoad, GShelf } from './g-road';
import { GSheet } from './g-sheet';
import { GTop } from './g-top';
import { GVitals } from './g-vitals';
import type { Notice } from './g-sheets';
import { usePrefix } from './garage-ui';

// Sheets and the print view load when first opened (JS budget).
const OdometerSheet = lazy(() => import('./g-sheets').then((m) => ({ default: m.OdometerSheet })));
const JobSheet = lazy(() => import('./g-sheets').then((m) => ({ default: m.JobSheet })));
const PaperSheet = lazy(() => import('./g-sheets').then((m) => ({ default: m.PaperSheet })));
const AddSheet = lazy(() => import('./g-add').then((m) => ({ default: m.AddSheet })));
const GaragePrint = lazy(() => import('./garage-print').then((m) => ({ default: m.GaragePrint })));
const VehiclesDemo = lazy(() => import('../account/vehicles-demo').then((m) => ({ default: m.Vehicles })));
const VehiclesApi = lazy(() =>
  import('../account/account-api-sections').then((m) => ({ default: m.VehiclesApi })),
);

type Sheet =
  | { k: 'odo' }
  | { k: 'job'; subjects: string[] }
  | { k: 'paper'; kind: PaperDto['kind'] }
  | { k: 'add' }
  | { k: 'manage' }
  | null;

/** One place for the page's fallback while data or a sheet loads: no layout jump. */
/** After this long without an answer the skeleton gives way to "Still loading… / Try again" (live hang 2026-11-29). */
export const SLOW_LOAD_MS = 8000;

/**
 * The loading state: the real layout in grey (a bay-shaped block, the 2x2 vitals, the cards) in the same one centred
 * column below 1024 px and two columns from 1024 px, so nothing jumps when the garage arrives. Slow loads say so.
 */
function Skeleton({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('garage');
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSlow(true);
    }, SLOW_LOAD_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  if (slow)
    return <GGate title={t('g_slowTitle')} body={null} action={{ onClick: onRetry, label: t('retry') }} />;
  return (
    <div className="g-wrap" aria-hidden="true" data-testid="garage-skeleton">
      <div className="g-col-a">
        <div className="skeleton h-[400px] rounded-[28px]" />
        <div className="grid grid-cols-2 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-24 rounded-[20px]" />
          ))}
        </div>
      </div>
      <div className="g-col-b">
        <div className="skeleton h-48 rounded-[24px]" />
        <div className="skeleton h-56 rounded-[24px]" />
      </div>
    </div>
  );
}

/**
 * My Garage (founder 2026-11-29, the night-garage design of 2026-11-28): the full-screen page. Gate (loading,
 * signed out, load error with retry), then the bays and everything under them. The data layer is the one the garage
 * has always had (`useGarage`), so the API contracts are unchanged.
 */
export function GaragePage() {
  const t = useTranslations('garage');
  const locale = useLocale();
  const hydrated = useHydrated();
  const session = useSession();
  const blocked = useSessionBlocked();
  const { load, actions, reload } = useGarage();
  const prefix = usePrefix();
  const [selectedId, setSelectedId] = useState<string | null>(useSearchParams().get('vehicle'));
  const [sheet, setSheet] = useState<Sheet>(null);
  const [tab, setTab] = useState<DetailTab>('parts');
  const [toast, setToast] = useState<string | null>(null);
  const [rolledIn, setRolledIn] = useState<string | null>(null);
  const [paintTick, setPaintTick] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [now] = useState(() => new Date());
  const canvas = useRef<HTMLCanvasElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      clearTimeout(toastTimer.current);
    },
    [],
  );

  const close = () => {
    setSheet(null);
  };
  const done = (n: Notice) => {
    close();
    setToast(n.text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      setToast(null);
    }, 2600);
    if (n.confetti) confetti(canvas.current);
  };

  const retry = () => {
    setAttempt((n) => n + 1);
    reload();
  };

  const ready = load.state === 'ready' ? load.garage : null;
  const vehicles = ready?.vehicles ?? [];
  const index = Math.max(
    0,
    vehicles.findIndex((v) => v.id === selectedId),
  );
  const vehicle: GarageVehicleDto | undefined = vehicles[index];
  const atLimit = vehicles.length >= MAX_BAYS;
  const openAdd = () => {
    if (!atLimit) setSheet({ k: 'add' });
  };

  let body: ReactNode;
  if (!hydrated) body = <Skeleton key={attempt} onRetry={retry} />;
  else if (!session)
    body = (
      <GGate
        title={t('g_signedOutTitle')}
        body={blocked ? null : t('g_signedOutBody')}
        welcome
        action={{
          href: loginHref(prefix, `${prefix}/garage${window.location.search}`),
          label: t('g_signIn'),
        }}
      />
    );
  else if (session.role !== 'customer')
    body = (
      <GGate title={t('g_notCustomer')} body={null} action={{ href: `${prefix}/`, label: t('g_home') }} />
    );
  else if (load.state === 'loading') body = <Skeleton key={attempt} onRetry={retry} />;
  else if (load.state === 'error')
    body = <GGate title={t('loadError')} body={null} alert action={{ onClick: reload, label: t('retry') }} />;
  else if (!vehicle)
    body = (
      <GGate
        title={t('emptyTitle')}
        body={t('emptyBody')}
        welcome
        action={{ onClick: openAdd, label: t('emptyCta') }}
      />
    );
  else {
    const v = vehicle;
    body = (
      <div className="g-wrap print:hidden">
        <div className="g-col-a">
          <GBay
            vehicles={vehicles}
            index={index}
            rolledIn={rolledIn}
            paintTick={paintTick}
            onIndex={(i) => {
              setSelectedId(vehicles[i]?.id ?? null);
              setRolledIn(null);
              track('click', { id: 'garage_bay_switch', path: window.location.pathname });
            }}
          />
          <GVitals
            vehicle={v}
            now={now}
            onOdometer={() => {
              setSheet({ k: 'odo' });
            }}
            onService={() => {
              setSheet({ k: 'job', subjects: ['service'] });
            }}
            onPaper={(_group, pv) => {
              setSheet({
                k: 'paper',
                kind: pv.kind === 'set' ? pv.paper.kind : pv.kind === 'add' ? pv.paper : 'puc',
              });
            }}
          />
        </div>
        <div className="g-col-b">
          <GHealth vehicle={v} />
          <GRoad
            vehicle={v}
            onStop={(g: RoadGroup) => {
              setSheet({ k: 'job', subjects: g.subjects });
            }}
          />
          <GNext vehicle={v} now={now} />
          <GShelf vehicle={v} />
          <GSpends vehicle={v} now={now} />
          <GLog vehicle={v} actions={actions} />
          <GDetails
            vehicle={v}
            actions={actions}
            aiConsent={ready?.aiConsent ?? false}
            aiEnabled={ready?.aiEnabled ?? false}
            tab={tab}
            onTab={setTab}
          />
          <GSetup vehicle={v} now={now} />
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('g_toolsLabel')}>
            <button
              type="button"
              data-disclosure-trigger="garage-manage"
              data-track="garage_manage_open"
              className="g-btn g-btn-quiet g-press flex-1"
              onClick={() => {
                setSheet({ k: 'manage' });
              }}
            >
              {t('manage')}
            </button>
            <button
              type="button"
              className="g-btn g-btn-quiet g-press flex-1"
              onClick={() => {
                track('click', { id: 'garage_print', path: window.location.pathname });
                window.print();
              }}
            >
              <Printer aria-hidden="true" className="size-4" />
              {t('printBtn')}
            </button>
          </div>
          <p className="g-meta">{t('footerNote')}</p>
        </div>
      </div>
    );
  }

  const sheetFor = (v: GarageVehicleDto | undefined): ReactNode => {
    if (!sheet) return null;
    if (sheet.k === 'add')
      return (
        <AddSheet
          count={vehicles.length}
          max={MAX_BAYS}
          onClose={close}
          onParked={(id, n) => {
            setSelectedId(id);
            setRolledIn(id);
            setPaintTick((x) => x + 1);
            track('click', { id: 'garage_add_done', path: window.location.pathname });
            if (DATA_MODE === 'api') reload();
            done(n);
          }}
        />
      );
    if (sheet.k === 'manage')
      return (
        <GSheet titleId="g-manage-t" onClose={close}>
          <h3 id="g-manage-t" className="sr-only">
            {t('manage')}
          </h3>
          <Suspense fallback={<div className="skeleton h-40 rounded-card" aria-hidden="true" />}>
            {DATA_MODE === 'api' ? <VehiclesApi /> : session ? <VehiclesDemo account={session} /> : null}
          </Suspense>
          <button
            type="button"
            data-panel-cancel="garage-manage"
            className="g-btn g-btn-quiet g-press"
            onClick={() => {
              close();
              if (DATA_MODE === 'api') reload();
            }}
          >
            {t('manageClose')}
          </button>
        </GSheet>
      );
    if (!v) return null;
    if (sheet.k === 'odo')
      return <OdometerSheet vehicle={v} actions={actions} onClose={close} onDone={done} />;
    if (sheet.k === 'job') return <JobSheet vehicle={v} subjects={sheet.subjects} onClose={close} />;
    return (
      <PaperSheet
        vehicle={v}
        kind={paperOfKind(v, sheet.kind)?.kind ?? sheet.kind}
        actions={actions}
        locale={locale}
        onClose={close}
        onDone={done}
      />
    );
  };

  return (
    <>
      <GTop
        bays={ready ? vehicles.length : null}
        canAdd={!atLimit}
        onAdd={ready && vehicles.length > 0 ? openAdd : null}
      />
      <div className="min-h-[60dvh]">{body}</div>
      <Suspense fallback={null}>{sheetFor(vehicle)}</Suspense>
      {vehicle ? (
        <Suspense fallback={null}>
          <GaragePrint vehicle={vehicle} />
        </Suspense>
      ) : null}
      <p role="status" className={toast ? 'g-toast print:hidden' : 'sr-only'}>
        {toast}
      </p>
      <canvas ref={canvas} className="g-confetti" aria-hidden="true" hidden />
    </>
  );
}
