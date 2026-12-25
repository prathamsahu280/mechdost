'use client';

import { BadgeCheck, Home, LocateFixed, MapPin, Star, Truck, Zap } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import type { PublicWorkshop } from '@mechdost/shared/service-api';
import type { ServiceMode } from '@mechdost/shared/state';
import { VEHICLE_LABEL_KEY, VEHICLE_TYPES, isVehicleType, type VehicleType } from '@mechdost/shared/vehicles';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSession } from '@/demo/session';
import { AUTH_MODE } from '@/lib/auth/mode';
import { track } from '@/lib/analytics';
import { formatPrice } from '@/lib/format';
import { signedInForBooking, visitFeeGstPaise } from '@/lib/home-service-views';
import { mapUi } from '@/lib/map-ui';
import type { NearbyQuery } from '@/lib/service-api';
import { fromPaise, serviceErrorKey } from '@/lib/service-views';
import { chooseCard, chooseIsOpen, openChoose } from '@/lib/workshop-choose';
import { HomeAddressPicker, ServiceModeSwitch, useHomeAddresses } from './home-mode-fields';
import { lookupPincode, PincodeChoices, type PinChoice } from './pincode-choices';
import { KindTile } from '../ui/kind-tile';
import { PinAreaInput } from '../ui/pin-area-input';
import type { MapPoint } from './workshop-map';

const WorkshopMap = lazy(() => import('./workshop-map').then((m) => ({ default: m.WorkshopMap })));
/** The pop-up and its form load when it opens, a moment earlier when the pointer or the focus reaches a button (spec 16). */
const ChooseDialog = lazy(() => import('./choose-dialog'));
const loadChoose = () => void import('./choose-dialog');
const MAP_SIZE = 'h-[340px] tab:h-[420px] nav:h-[calc(100vh-9rem)] nav:max-h-[700px]';

type VehicleFilter = 'any' | VehicleType;
type Origin = { lat: number; lng: number; source: 'gps' | 'pin'; pin?: string } | null;
interface Found {
  kind: 'ok';
  workshops: PublicWorkshop[];
}
/** While it asks again (another PIN, a filter) `last` stays on the page, so nothing below jumps away and back. */
type Results =
  { kind: 'idle' } | { kind: 'loading'; last: Found | null } | { kind: 'error'; code: string } | Found;

/**
 * Location-first workshop finder on the API (real data mode; spec 06, Stream E): PIN code or device location →
 * `GET /v1/workshops` (bookable only, PostGIS, nearest first) filtered by vehicle type and EV in the API; list +
 * map; "Let MechDost choose" books without picking a workshop (admin routes it), in a pop-up (`choose-dialog.tsx`).
 */
export function WorkshopFinderApi({
  emptyPreview,
  serviceNames = {},
}: {
  emptyPreview?: ReactNode;
  /** Service key → name in this language (the admin's list), so `?service=` can be narrowed and named. */
  serviceNames?: Readonly<Record<string, string>>;
} = {}) {
  const t = useTranslations('finder');
  const w = useTranslations('workshop');
  const r = useTranslations('request');
  const m = useTranslations('map');
  const h = useTranslations('homeService');
  const sv = useTranslations('serviceGrid');
  const locale = useLocale();
  const mapRef = useRef<HTMLDivElement>(null);
  const [pin, setPin] = useState('');
  const [choices, setChoices] = useState<PinChoice[]>([]);
  const params = useSearchParams();
  const router = useRouter();
  // A service tile narrows the finder: `?service=<key>&vehicle=2W|4W` (a Home tile, the sheet or a shared link).
  const serviceParam = params.get('service');
  const service = serviceParam !== null && Object.hasOwn(serviceNames, serviceParam) ? serviceParam : null;
  const vehicleParam = params.get('vehicle');
  const [vehicle, setVehicle] = useState<VehicleFilter>(
    vehicleParam !== null && isVehicleType(vehicleParam) ? vehicleParam : 'any',
  );
  useEffect(() => {
    if (vehicleParam !== null && isVehicleType(vehicleParam)) setVehicle(vehicleParam);
  }, [vehicleParam]);
  const [evOnly, setEvOnly] = useState(false);
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [origin, setOrigin] = useState<Origin>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [results, setResults] = useState<Results>({ kind: 'idle' });
  const choosing = chooseIsOpen(params);
  const describing = params.get('describe') === '1';
  const [chosen, setChosen] = useState(choosing);
  if (choosing && !chosen) setChosen(true);
  const [mode, setMode] = useState<ServiceMode>('workshop');
  const [addressId, setAddressId] = useState('');
  const session = useSession();
  const signedIn = signedInForBooking(session?.role);
  const home = mode === 'home';
  const addresses = useHomeAddresses(home && signedIn && AUTH_MODE === 'firebase');
  const homeAddress =
    addresses.state === 'ready' ? (addresses.pinned.find((a) => a.id === addressId) ?? null) : null;
  const seq = useRef(0);

  // Device location wins over a typed PIN (it is more precise; the PIN it fills in does not search again).
  const searchPin = gps ? '' : pin;
  const query = useMemo((): NearbyQuery | null => {
    const filters = {
      ...(vehicle === 'any' ? {} : { vehicleType: vehicle }),
      ev: evOnly,
      ...(service ? { service } : {}),
    };
    // Home visits: the pinned address decides, with each workshop's own travel radius (no PIN or GPS search).
    if (home)
      return homeAddress?.lat !== undefined && homeAddress.lat !== null && homeAddress.lng !== null
        ? { lat: homeAddress.lat, lng: homeAddress.lng, mode: 'home', ...filters, ev: false }
        : null;
    if (gps) return { ...gps, ...filters };
    if (/^[1-9]\d{5}$/.test(searchPin)) return { pincode: searchPin, ...filters };
    return null;
  }, [gps, searchPin, vehicle, evOnly, home, homeAddress, service]);

  const search = useCallback(
    async (q: NearbyQuery) => {
      const mine = ++seq.current;
      setResults((r) => ({
        kind: 'loading',
        last: r.kind === 'ok' ? r : r.kind === 'loading' ? r.last : null,
      }));
      const { fetchNearbyWorkshops } = await import('@/lib/service-api');
      const res = await fetchNearbyWorkshops(locale, q);
      if (mine !== seq.current) return;
      if (!res.ok) {
        setResults({ kind: 'error', code: res.code });
        return;
      }
      setOrigin(
        'pincode' in q
          ? { ...res.data.origin, source: 'pin', pin: q.pincode }
          : { lat: q.lat, lng: q.lng, source: 'gps' },
      );
      setResults({ kind: 'ok', workshops: res.data.workshops });
    },
    [locale],
  );

  useEffect(() => {
    if (!query) return;
    const id = window.setTimeout(() => void search(query), 250);
    return () => {
      window.clearTimeout(id);
    };
  }, [query, search]);

  function located(pos: { lat: number; lng: number }, source: 'finder' | 'map') {
    setSelected(null);
    setLocationError(false);
    setGps(pos);
    setChoices([]);
    void lookupPincode(pos, locale).then((found) => {
      track('location_detected', {
        source,
        pincodeFound: typeof found?.pincode === 'string',
        choices: found?.candidates.length ?? 0,
      });
      if (found?.pincode) setPin(found.pincode);
      setChoices(found?.candidates ?? []);
    });
  }

  function useLocation() {
    if (!('geolocation' in navigator)) {
      setLocationError(true);
      return;
    }
    setLocating(true);
    setLocationError(false);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        located({ lat: pos.coords.latitude, lng: pos.coords.longitude }, 'finder');
        setLocating(false);
      },
      () => {
        setLocationError(true);
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  }

  const base = locale === 'hi' ? '/hi' : '';
  const pinQuery = home
    ? `?mode=home&address=${encodeURIComponent(homeAddress?.id ?? '')}`
    : /^[1-9]\d{5}$/.test(pin)
      ? `?pin=${pin}`
      : '';
  const found = results.kind === 'ok' ? results : results.kind === 'loading' ? results.last : null;
  const list = found?.workshops ?? [];
  const points: MapPoint[] = useMemo(
    () =>
      list.map((ws) => ({
        slug: ws.slug,
        name: ws.name,
        lat: ws.lat,
        lng: ws.lng,
        href: `${base}/workshops/${ws.slug}${pinQuery}`,
        rating: ws.ratingAvg ?? undefined,
        detail: `${ws.area} · ${t('distance', { km: ws.distanceKm.toFixed(1) })}`,
      })),
    [list, base, pinQuery, t],
  );
  const pinUnknown =
    results.kind === 'error' && (results.code === 'PINCODE_UNKNOWN' || results.code === 'VALIDATION');
  const noneFound = found !== null && list.length === 0;
  const switchMode = (next: ServiceMode) => {
    setMode(next);
    setSelected(null);
    setResults({ kind: 'idle' });
    track('service_mode_selected', { mode: next });
  };

  // One offer, never two (founder 2026-12-25): on top once a service is picked (2026-12-20), else below the results, and
  // not at all while the empty state makes it.
  const card = chooseCard({ home, noneFound, service: service !== null });
  const chooseBlock =
    card === 'home_note' ? (
      <p className="mt-8 rounded-card border border-line-card bg-surface p-5 text-sm text-muted">
        {h('homeLetMechdost')}
      </p>
    ) : card === 'none' ? null : (
      <section
        aria-labelledby="choose-title"
        className="mt-8 rounded-card border border-line-card bg-surface p-5 shadow-card tab:p-6"
      >
        <h2 id="choose-title" className="font-heading text-lg font-extrabold text-ink">
          {w('api_chooseTitle')}
        </h2>
        <p className="mt-1 text-sm text-muted">{w('api_chooseIntro')}</p>
        <button
          type="button"
          aria-haspopup="dialog"
          data-track="finder_let_mechdost_choose"
          onPointerEnter={loadChoose}
          onFocus={loadChoose}
          onClick={(e) => {
            e.currentTarget.focus(); // Safari does not focus a pressed button, and the focus has to come back here
            openChoose('card');
          }}
          className="press mt-4 inline-flex min-h-11 items-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover btn-shine"
        >
          {w('api_chooseOpen')}
        </button>
      </section>
    );

  return (
    <div>
      <section
        aria-labelledby="finder-title"
        className="rounded-card border border-line-card bg-surface p-5 shadow-card tab:p-6"
      >
        <h2
          id="finder-title"
          tabIndex={-1}
          data-dialog-title
          className="font-heading text-lg font-extrabold text-ink"
        >
          {t('title')}
        </h2>
        <div className="mt-4">
          <ServiceModeSwitch mode={mode} onChange={switchMode} />
        </div>
        {home ? (
          <div className="mt-4 max-w-xl space-y-3">
            <p className="text-sm text-muted">{h('homeFinderIntro')}</p>
            <HomeAddressPicker
              addresses={addresses}
              signedIn={signedIn}
              value={homeAddress?.id ?? ''}
              onChange={(id) => {
                setAddressId(id);
                setSelected(null);
              }}
              fieldId="finder-home-address"
            />
          </div>
        ) : null}
        {/* Phones: the fields stop short of the "Ask MechDost" button's lane (Q-LAUNCH-1 B, 2026-12-03). */}
        <div
          className={`mt-4 grid gap-3 max-tab:pr-[60px] tab:grid-cols-[1fr_1fr_auto] tab:items-end ${home ? 'hidden' : ''}`}
        >
          <div>
            <label htmlFor="finder-pin" className="text-xs font-bold text-muted">
              {t('pinLabel')}
            </label>
            <PinAreaInput
              id="finder-pin"
              autoComplete="postal-code"
              value={pin}
              placeholder={t('pinPlaceholder')}
              onPinChange={(next) => {
                // Typing a PIN means "search here", not at the device location.
                setGps(null);
                setSelected(null);
                setChoices([]);
                setPin(next);
              }}
              className="mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted"
            />
          </div>
          <div>
            <label htmlFor="finder-vehicle" className="text-xs font-bold text-muted">
              {t('vehicleLabel')}
            </label>
            <select
              id="finder-vehicle"
              value={vehicle}
              onChange={(e) => {
                setVehicle(isVehicleType(e.target.value) ? e.target.value : 'any');
              }}
              className="mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink"
            >
              <option value="any">{t('any')}</option>
              {VEHICLE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(VEHICLE_LABEL_KEY[type])}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={useLocation}
            data-track="finder_use_location"
            className="press inline-flex min-h-11 items-center justify-center gap-2 rounded-button bg-navy px-5 text-sm font-bold text-white hover:opacity-90"
          >
            <LocateFixed aria-hidden="true" className="size-4 shrink-0" />
            {locating ? t('locating') : t('useLocation')}
          </button>
        </div>
        <label
          className={`mt-4 inline-flex min-h-11 items-center gap-2 text-sm text-ink ${home ? 'hidden' : ''}`}
        >
          <input
            type="checkbox"
            checked={evOnly}
            onChange={(e) => {
              setEvOnly(e.target.checked);
            }}
            className="size-6 accent-[var(--color-accent-button)]"
          />
          {t('evOnly')}
        </label>
        <PincodeChoices
          choices={choices}
          selected={pin}
          onPick={(code, rank) => {
            // Keep the position they gave (gps) and only fill the PIN field; it stays editable.
            setPin(code);
            track('pincode_choice_picked', { rank, choices: choices.length });
          }}
        />
        {locationError ? <p className="mt-2 text-sm font-bold text-error">{t('locationDenied')}</p> : null}
        {pinUnknown ? (
          <p role="status" className="mt-2 text-sm font-bold text-warning">
            {w('api_pinUnknown')}
          </p>
        ) : null}
      </section>

      {service && !home ? (
        <p
          data-service-filter={service}
          className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card bg-accent-soft px-4 py-2 text-sm font-bold text-accent-soft-text"
        >
          <span>{sv('filterShowing', { name: serviceNames[service] ?? service })}</span>
          <button
            type="button"
            onClick={() => {
              track('service_filter_cleared', { serviceKey: service });
              const next = new URLSearchParams(params.toString());
              next.delete('service');
              next.delete('describe');
              const qs = next.toString();
              router.replace(qs ? `?${qs}` : window.location.pathname, { scroll: false });
            }}
            className="press inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {sv('filterClear')}
          </button>
        </p>
      ) : null}

      {card === 'top' ? chooseBlock : null}

      <div className="mt-6" aria-live="polite">
        {results.kind === 'idle' ? (
          <p className="rounded-card border border-line-card bg-surface p-6 text-muted">
            {home ? h('homeFinderStart') : w('api_finderStart')}
          </p>
        ) : null}
        {results.kind === 'loading' && found === null ? (
          <p role="status" className="rounded-card border border-line-card bg-surface p-6 text-muted">
            {home ? h('homeFinderLoading') : w('api_finderLoading')}
          </p>
        ) : null}
        {results.kind === 'error' && !pinUnknown ? (
          <div className="flex flex-wrap items-center gap-3 rounded-card border border-line-card bg-surface p-6">
            <p role="alert" className="text-sm font-bold text-error">
              {r(serviceErrorKey(results.code) as 'api_err_generic')}
            </p>
            {query ? (
              <button
                type="button"
                onClick={() => void search(query)}
                className="press inline-flex min-h-11 items-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill"
              >
                {w('api_retry')}
              </button>
            ) : null}
          </div>
        ) : null}
        {found !== null ? (
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p role="status" className="text-sm font-bold text-ink">
              {results.kind === 'loading'
                ? home
                  ? h('homeFinderLoading')
                  : w('api_finderLoading')
                : t('results', { count: list.length })}
            </p>
            {/* No sort line over an empty result (audit 2026-12-02): there is nothing to sort. */}
            {results.kind === 'ok' && origin && list.length > 0 ? (
              <p className="text-xs text-muted">
                {origin.source === 'pin'
                  ? t('sortedByPin', { pin: origin.pin ?? '' })
                  : /^[1-9]\d{5}$/.test(pin)
                    ? t('sortedByDistanceAt', { pin })
                    : t('sortedByDistance')}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Empty result: one message and its one next action (design-system empty states; audit 2026-12-02). */}
      {noneFound ? (
        <div className="mt-4 rounded-card border border-line-card bg-surface p-6">
          {home ? (
            <p className="text-muted">{h('homeNone')}</p>
          ) : (
            <div className="flex items-start gap-4">
              <KindTile kind="workshop" size="lg" />
              <div className="min-w-0">
                <h3 className="font-heading text-lg font-extrabold text-ink">{w('api_noneTitle')}</h3>
                <p className="mt-1 text-muted">{w('api_noneNearby')}</p>
              </div>
            </div>
          )}
          <button
            type="button"
            data-track={home ? 'finder_empty_book_at_workshop' : 'finder_empty_let_mechdost_choose'}
            onClick={(e) => {
              e.currentTarget.focus();
              if (home) {
                switchMode('workshop');
                return;
              }
              openChoose('empty');
            }}
            aria-haspopup={home ? undefined : 'dialog'}
            onPointerEnter={home ? undefined : loadChoose}
            onFocus={home ? undefined : loadChoose}
            className="press mt-4 inline-flex min-h-11 items-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover btn-shine"
          >
            {home ? h('bookAtWorkshop') : w('api_chooseSubmit')}
          </button>
          {/* Example cards while nothing is published here (founder 2026-12-18); server-rendered by the page (only if the admin switch is on), labelled, no links, no ratings, never for home visits. */}
          {home ? null : emptyPreview}
        </div>
      ) : null}

      {list.length > 0 ? (
        <div className="mt-4 grid gap-5 nav:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] nav:items-start">
          <div ref={mapRef} className="scroll-mt-28 nav:order-2 nav:sticky nav:top-28">
            <Suspense
              fallback={
                <div
                  className={`rounded-card border border-line-card bg-surface-alt shadow-card ${MAP_SIZE}`}
                />
              }
            >
              <WorkshopMap
                points={points}
                origin={origin}
                selected={selected}
                onSelect={(slug) => {
                  track('map_action', { action: 'pin_select', workshop: slug });
                  setSelected(slug);
                  document
                    .getElementById(`workshop-${slug}`)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }}
                onLocate={(pos) => {
                  located(pos, 'map');
                }}
                label={t('mapLabel')}
                youAreHere={t('youAreHere')}
                ui={mapUi(m)}
                locale={locale}
                className={MAP_SIZE}
              />
            </Suspense>
          </div>
          <ul className="grid gap-4 nav:order-1">
            {list.map((ws) => (
              <li key={ws.slug} id={`workshop-${ws.slug}`} className="scroll-mt-32">
                <WorkshopCardApi
                  workshop={ws}
                  serviceKey={home ? null : service}
                  href={`${base}/workshops/${ws.slug}${pinQuery}${service && !home ? `${pinQuery ? '&' : '?'}service=${service}` : ''}`}
                  active={selected === ws.slug}
                  showFee={home}
                  onShowOnMap={() => {
                    track('map_action', { action: 'show_on_map', workshop: ws.slug });
                    setSelected(ws.slug);
                    const box = mapRef.current?.getBoundingClientRect();
                    if (box && (box.bottom < 80 || box.top > window.innerHeight)) {
                      mapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                  }}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {card === 'top' ? null : chooseBlock}

      {chosen ? (
        <Suspense fallback={null}>
          {/* Another person, or nobody any more, on the same phone: a new form that reads their own draft, never the first one's words. */}
          <ChooseDialog
            key={session?.id ?? 'signed-out'}
            owner={session?.id ?? null}
            open={choosing}
            describe={describing}
            pincode={/^[1-9]\d{5}$/.test(pin) ? pin : ''}
            origin={gps}
            vehicleType={vehicle === 'any' ? undefined : vehicle}
            concern={service && !describing ? (serviceNames[service] ?? '') : ''}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

function WorkshopCardApi({
  workshop: ws,
  serviceKey,
  href,
  active,
  showFee,
  onShowOnMap,
}: {
  workshop: PublicWorkshop;
  /** The service the finder is narrowed to: the card shows this workshop's own estimate range for it. */
  serviceKey: string | null;
  href: string;
  active: boolean;
  /** Home mode: the visit fee is the price that matters, shown on the card before booking. */
  showFee: boolean;
  onShowOnMap: () => void;
}) {
  const t = useTranslations('finder');
  const w = useTranslations('workshop');
  const h = useTranslations('homeService');
  const sv = useTranslations('serviceGrid');
  const from = fromPaise(ws.services);
  const line = serviceKey ? ws.services.find((x) => x.key === serviceKey) : undefined;
  return (
    <article
      className={`group flex h-full flex-col rounded-card border bg-surface p-5 shadow-card transition-[box-shadow,border-color] duration-[var(--duration-base)] hover:shadow-card-hover ${
        active ? 'border-accent-button' : 'border-line-card'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-heading text-lg leading-snug font-extrabold text-ink">
            <Link href={href} className="inline-block py-0.5 hover:underline">
              {ws.name}
            </Link>
          </h3>
          <p className="mt-1 flex items-start gap-1 text-sm text-muted">
            <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              {ws.area} · {ws.pincode}
              <span className="font-bold text-ink"> · {t('distance', { km: ws.distanceKm.toFixed(1) })}</span>
            </span>
          </p>
        </div>
        {ws.ratingAvg !== null && ws.ratingCount > 0 ? (
          <p className="flex shrink-0 items-center gap-1 rounded-lg bg-success-bg px-2 py-1 text-xs font-bold text-success">
            <Star aria-hidden="true" className="size-4 fill-current" />
            {ws.ratingAvg.toFixed(1)}
            <span className="sr-only">
              {t('rating', { rating: ws.ratingAvg.toFixed(1), count: ws.ratingCount })}
            </span>
          </p>
        ) : (
          <p className="shrink-0 rounded-lg bg-success-bg px-2 py-1 text-xs font-bold text-success">
            {/* One or two reviews: no average yet, but not "new" either. */}
            {ws.ratingCount > 0 ? t('reviewsOnly', { count: ws.ratingCount }) : w('api_newOnMechdost')}
          </p>
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-2 text-[11px] font-bold">
        <li className="inline-flex items-center gap-1 rounded-lg bg-pill px-2 py-1 whitespace-nowrap text-ink">
          <BadgeCheck aria-hidden="true" className="size-4 shrink-0 text-success" />
          {/* The year MechDost verified the location (decision 2026-12-03); without one, the plain check as before.
              A string, so the year is never grouped as "2,026". */}
          {ws.verifiedSinceYear ? t('verifiedSince', { year: String(ws.verifiedSinceYear) }) : t('checked')}
        </li>
        {ws.pickup ? (
          <li className="inline-flex items-center gap-1 rounded-lg bg-pill px-2 py-1 text-ink">
            <Truck aria-hidden="true" className="size-4 shrink-0" />
            {t('pickup')}
          </li>
        ) : null}
        {ws.evBasic ? (
          <li className="inline-flex items-center gap-1 rounded-lg bg-pill px-2 py-1 text-ink">
            <Zap aria-hidden="true" className="size-4 shrink-0" />
            {t('ev')}
          </li>
        ) : null}
        <li className="rounded-lg bg-pill px-2 py-1 text-ink">{ws.vehicleTypes.join(' · ')}</li>
        {ws.home ? (
          <li className="inline-flex items-center gap-1 rounded-lg bg-pill px-2 py-1 text-ink">
            <Home aria-hidden="true" className="size-4 shrink-0" />
            {h('homeBadge')} · {h('cardRadius', { km: ws.home.radiusKm })}
          </li>
        ) : null}
      </ul>
      <p className="mt-3 text-sm text-muted">
        {ws.services
          .slice(0, 4)
          .map((s) => s.title)
          .join(' · ')}
      </p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-4">
        {serviceKey ? (
          <p className="text-sm font-bold text-ink">
            {line
              ? sv('estimateLabel', {
                  range: sv('range', { low: formatPrice(line.lowPaise), high: formatPrice(line.highPaise) }),
                })
              : sv('estimateNone')}
          </p>
        ) : from !== null ? (
          <p className="text-sm font-bold text-ink">{t('from', { price: formatPrice(from) })}</p>
        ) : null}
        {showFee && ws.home ? (
          <p className="text-sm font-bold text-ink">
            {ws.home.visitFeePaise === 0
              ? h('cardFeeFree')
              : visitFeeGstPaise(ws.home.visitFeePaise, ws.gstRegistered) > 0
                ? h('cardFeeGst', {
                    fee: formatPrice(ws.home.visitFeePaise),
                    gst: formatPrice(visitFeeGstPaise(ws.home.visitFeePaise, ws.gstRegistered)),
                  })
                : h('cardFee', { fee: formatPrice(ws.home.visitFeePaise) })}
          </p>
        ) : null}
        <button
          type="button"
          onClick={onShowOnMap}
          aria-pressed={active}
          className="press ml-auto inline-flex min-h-11 items-center gap-2 rounded-button border border-input-border px-3 text-sm font-bold text-ink hover:bg-pill"
        >
          <MapPin aria-hidden="true" className="size-4 shrink-0" />
          {t('viewOnMap')}
        </button>
        <Link
          href={href}
          data-track={`finder_view_${ws.slug}`}
          className="press inline-flex min-h-11 items-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover"
        >
          {t('view')}
        </Link>
      </div>
    </article>
  );
}
