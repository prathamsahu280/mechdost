'use client';

import { Printer } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSession, useSessionBlocked } from '@/demo/session';
import { useHydrated } from '@/demo/store';
import { useAccountKey } from '@/lib/auth/account-key';
import { accountSwitchPending } from '@/lib/auth/account-switch';
import { track } from '@/lib/analytics';
import { DATA_MODE } from '@/lib/data-mode';
import { useMotionSwitchOn } from '@/lib/motion';
import { confetti } from '@/lib/garage/confetti';
import {
  devicePaints,
  MAX_BAYS,
  paintsToMove,
  paperOfKind,
  rememberBay,
  rememberedBay,
  type RoadGroup,
} from '@/lib/garage/page-model';
import type { GarageVehicleDto, PaperDto } from '@/lib/garage/types';
import { useGarage } from '@/lib/garage/use-garage';
import { loginHref } from '@/lib/record-links';
import { GBay } from './g-bay';
import { GDetails, GSetup, type DetailTab } from './g-details';
import { GHealth } from './g-health';
import { GLog, GSpends } from './g-ledger';
import { GGate } from './g-gate';
import { GKmPrompt, GSetupStrip } from './g-prompts';
import { GNext, GRoad, GShelf } from './g-road';
import { GTop } from './g-top';
import { GVitals } from './g-vitals';
import type { Notice } from './g-sheets';
import { usePrefix } from './garage-ui';
import { prefetchVehicleIndex } from '@/lib/vehicle-index-api';
import { editVehicleInGarage, removeVehicleFromGarage } from '@/lib/garage/add-vehicle';

// Sheets and the print view load when first opened (JS budget).
/**
 * Who may open My Garage: customers and admins (founder 2026-12-02: "admins can be given access to my garage aswell").
 * Every signed-in account is also a customer on the API, so this is the page gate only. Partners keep the card.
 */
const GARAGE_ROLES: ReadonlySet<string> = new Set(['customer', 'admin']);

const OdometerSheet = lazy(() => import('./g-sheets').then((m) => ({ default: m.OdometerSheet })));
const JobSheet = lazy(() => import('./g-sheets').then((m) => ({ default: m.JobSheet })));
const PaperSheet = lazy(() => import('./g-sheets').then((m) => ({ default: m.PaperSheet })));
const AddSheet = lazy(() => import('./g-add').then((m) => ({ default: m.AddSheet })));
const GaragePrint = lazy(() => import('./garage-print').then((m) => ({ default: m.GaragePrint })));
const VehiclesSheet = lazy(() => import('./g-vehicles').then((m) => ({ default: m.VehiclesSheet })));
const PictureSheet = lazy(() => import('./g-picture').then((m) => ({ default: m.PictureSheet })));

/** How long "Undo" stays after a vehicle is removed; the delete is sent only after it (simulation B1b). */
export const UNDO_MS = 6000;

type Sheet =
  | { k: 'odo' }
  | { k: 'job'; subjects: string[] }
  | { k: 'paper'; kind: PaperDto['kind'] }
  | { k: 'add'; editId?: string }
  | { k: 'manage' }
  | { k: 'picture' }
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
        <div className="skeleton g-skel-bay h-[430px] rounded-[24px] lg:h-[440px]" />
        <div className="grid grid-cols-2 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-24 rounded-[18px]" />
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
  // Another account on this page load starts a new garage: no vehicle, plate or paper of the earlier one.
  return <Garage key={useAccountKey(useSession()?.id ?? null)} />;
}

function Garage() {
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
  const undoBar = useMotionSwitchOn('undoBar');
  const [rolledIn, setRolledIn] = useState<string | null>(null);
  const [paintTick, setPaintTick] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [now] = useState(() => new Date());
  const canvas = useRef<HTMLCanvasElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // A removal waiting out its Undo time: hidden from the bays, deleted when the time is up or the page closes.
  const [removing, setRemoving] = useState<GarageVehicleDto | null>(null);
  const removeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const removingRef = useRef<GarageVehicleDto | null>(null);

  useEffect(
    () => () => {
      clearTimeout(toastTimer.current);
      clearTimeout(removeTimer.current);
      const pending = removingRef.current;
      // Never as another account: a removal still waiting when the account changes is dropped.
      if (pending && !accountSwitchPending())
        void removeVehicleFromGarage(locale, pending.id, pending.version);
    },
    [locale],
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
  const vehicles = (ready?.vehicles ?? []).filter((v) => v.id !== removing?.id);

  const say = (text: string) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      setToast(null);
    }, 2600);
  };
  const commitRemoval = async (v: GarageVehicleDto) => {
    removingRef.current = null;
    const ok = await removeVehicleFromGarage(locale, v.id, v.version);
    setRemoving(null);
    if (!ok) say(t('g_removeFail', { name: `${v.make} ${v.model}` }));
    reload();
  };
  const startRemoval = (v: GarageVehicleDto) => {
    const before = removingRef.current;
    clearTimeout(removeTimer.current);
    if (before) void commitRemoval(before);
    removingRef.current = v;
    setRemoving(v);
    if (selectedId === v.id) setSelectedId(null);
    track('click', { id: 'garage_vehicle_removed', path: window.location.pathname });
    removeTimer.current = setTimeout(() => {
      void commitRemoval(v);
    }, UNDO_MS);
  };
  const undoRemoval = () => {
    clearTimeout(removeTimer.current);
    removingRef.current = null;
    setRemoving(null);
    track('click', { id: 'garage_vehicle_remove_undo', path: window.location.pathname });
  };
  const index = Math.max(
    0,
    vehicles.findIndex((v) => v.id === selectedId),
  );
  const vehicle: GarageVehicleDto | undefined = vehicles[index];
  const vehicleId = vehicle?.id ?? null;
  // Open the bay last used on this device (I14), unless the link names one; after hydration, so the first paint matches.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || vehicles.length === 0) return;
    restored.current = true;
    if (selectedId !== null) return;
    const id = rememberedBay(vehicles.map((x) => x.id));
    if (id !== null) setSelectedId(id);
  }, [vehicles, selectedId]);
  useEffect(() => {
    if (restored.current && vehicleId !== null) rememberBay(vehicleId);
  }, [vehicleId]);
  // A paint chosen on this device before the account kept paints (founder 2026-11-30) moves to the account once.
  const paintsMoved = useRef(false);
  useEffect(() => {
    if (DATA_MODE !== 'api' || paintsMoved.current || !ready) return;
    paintsMoved.current = true;
    const moves = paintsToMove(ready.vehicles, devicePaints());
    if (moves.length === 0) return;
    void (async () => {
      let any = false;
      for (const m of moves) {
        const v = ready.vehicles.find((x) => x.id === m.id);
        if (!v) continue;
        // One at a time (each is a compare-and-set on the vehicle's version).
        const res = await editVehicleInGarage(locale, v.id, v.version, { colour: m.colour });
        any = any || res.ok;
      }
      if (any) reload();
    })();
  }, [ready, locale, reload]);
  const atLimit = vehicles.length >= MAX_BAYS;
  const openAdd = () => {
    if (atLimit) return;
    prefetchVehicleIndex();
    setSheet({ k: 'add' });
  };
  // Own photos (founder 2026-12-08): only with real data (the browser demo keeps no files) and the admin switch on.
  const ownPhotosOn = DATA_MODE === 'api' && (ready?.ownPhotos ?? false);

  let body: ReactNode;
  if (!hydrated) body = <Skeleton key={attempt} onRetry={retry} />;
  else if (!session)
    body = (
      <GGate
        title={t('g_signedOutTitle')}
        body={blocked ? null : t('g_signedOutBody')}
        welcome
        needs={{ title: t('needsTitle'), items: [t('needs1'), t('needs2')] }}
        action={{
          href: loginHref(prefix, `${prefix}/garage${window.location.search}`),
          label: t('g_signIn'),
        }}
      />
    );
  else if (!GARAGE_ROLES.has(session.role))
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
            photosOn={ready?.vehiclePhotos ?? true}
            cordOn={ready?.bayLightCord ?? true}
            ownPhotosOn={ownPhotosOn}
            onPicture={() => {
              setSheet({ k: 'picture' });
            }}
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
          <GKmPrompt
            vehicle={v}
            onOdometer={() => {
              setSheet({ k: 'odo' });
            }}
          />
          <GSetupStrip
            key={v.id}
            vehicle={v}
            now={now}
            onHide={() => {
              const saved = ready?.vehicles.find((x) => x.id === v.id);
              if (DATA_MODE === 'api' && saved)
                void editVehicleInGarage(locale, saved.id, saved.version, { setupStripHidden: true });
            }}
            onStep={(step) => {
              if (step === 'km') setSheet({ k: 'odo' });
              else if (step === 'papers') setSheet({ k: 'paper', kind: 'insurance_tp' });
              else {
                setTab('reminders');
                document.getElementById('garage-details')?.scrollIntoView({ block: 'start' });
              }
            }}
          />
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
    if (sheet.k === 'add') {
      const editing = sheet.editId ? vehicles.find((x) => x.id === sheet.editId) : undefined;
      return (
        <AddSheet
          count={vehicles.length}
          max={MAX_BAYS}
          editing={editing}
          photosOn={ready?.vehiclePhotos ?? true}
          ownPhotos={ownPhotosOn}
          onClose={close}
          onParked={(id, n) => {
            setSelectedId(id);
            if (!editing) setRolledIn(id);
            setPaintTick((x) => x + 1);
            track('click', {
              id: editing ? 'garage_edit_done' : 'garage_add_done',
              path: window.location.pathname,
            });
            if (DATA_MODE === 'api') reload();
            done(n);
          }}
        />
      );
    }
    if (sheet.k === 'manage')
      return (
        <VehiclesSheet
          vehicles={vehicles}
          max={MAX_BAYS}
          onClose={close}
          onOpen={(x) => {
            setSelectedId(x.id);
            close();
          }}
          onAdd={atLimit ? null : openAdd}
          onEdit={(x) => {
            setSheet({ k: 'add', editId: x.id });
          }}
          onRemove={(x) => {
            close();
            startRemoval(x);
          }}
        />
      );
    if (!v) return null;
    if (sheet.k === 'picture')
      return (
        <PictureSheet
          vehicle={v}
          photosOn={ready?.vehiclePhotos ?? true}
          onClose={close}
          onDone={(n) => {
            reload();
            done(n);
          }}
        />
      );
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
      {removing ? (
        <div className={`g-toast print:hidden${undoBar ? ' g-toast-undo' : ''}`}>
          <span role="status">{t('g_removed', { name: `${removing.make} ${removing.model}` })}</span>
          <button type="button" className="g-undo g-press" onClick={undoRemoval}>
            {t('g_undo')}
          </button>
          {/* 7C (founder 2026-12-04, switch ui.undo_toast_timer_bar): the Undo time left, drawn; decoration only. */}
          {undoBar ? (
            <span
              key={removing.id}
              aria-hidden="true"
              data-undo-bar
              className="undo-toast-bar"
              style={{ animationDuration: `${UNDO_MS}ms` }}
            />
          ) : null}
        </div>
      ) : (
        <p role="status" className={toast ? 'g-toast print:hidden' : 'sr-only'}>
          {toast}
        </p>
      )}
      <canvas ref={canvas} className="g-confetti" aria-hidden="true" hidden />
    </>
  );
}
