'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import {
  SERVICE_TYPE_GROUPS,
  type PublicServiceType,
  type ServiceTypeGroup,
} from '@mechdost/shared/service-types';
import { IconTile } from '@/components/ui/icon-tile';
import { track } from '@/lib/analytics';
import { SERVICE_ICONS } from './service-icon';
import type { ServiceVehicle } from './service-facts';
import { ServiceSheet } from './service-sheet';
import { useServiceVehicle, VehicleSwitch } from './vehicle-switch';

/** The service a "Not sure what is wrong?" visit starts from: a workshop looks at it first. */
const INSPECTION_KEY = 'inspection_diagnosis';

/**
 * The services block of the Workshops tab (founder 2026-12-20, option E): the bike / car switch, six big popular tiles,
 * the "Not sure what is wrong?" strip, then "All services" as four group chips over a compact tile set. A tile opens the
 * sheet; its one action narrows the finder below to that service and vehicle (the address carries `?service=&vehicle=`,
 * so Back and a shared link work). Tiles are filtered by the vehicle choice. No prices anywhere on a tile.
 */
export function ServiceGrid({ services, shine }: { services: readonly PublicServiceType[]; shine: boolean }) {
  const t = useTranslations('serviceGrid');
  const router = useRouter();
  const [vehicle, chooseVehicle] = useServiceVehicle();
  const [group, setGroup] = useState<ServiceTypeGroup | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);

  const forVehicle = useMemo(
    () => services.filter((s) => s.vehicleTypes.includes(vehicle)),
    [services, vehicle],
  );
  const popular = useMemo(
    () =>
      forVehicle
        .filter((s) => s.popularOrder !== null)
        .sort((a, b) => (a.popularOrder ?? 0) - (b.popularOrder ?? 0)),
    [forVehicle],
  );
  const groups = useMemo(
    () => SERVICE_TYPE_GROUPS.filter((g) => forVehicle.some((s) => s.group === g)),
    [forVehicle],
  );
  const activeGroup = group && groups.includes(group) ? group : (groups[0] ?? null);
  const listed = forVehicle.filter((s) => s.group === activeGroup);
  const open = services.find((s) => s.key === openKey) ?? null;

  // A Home tile links here with `?open=<key>`: show its sheet once.
  useEffect(() => {
    const key = new URLSearchParams(window.location.search).get('open');
    if (key && services.some((s) => s.key === key)) setOpenKey(key);
  }, [services]);

  const openSheet = (s: PublicServiceType, surface: 'workshops' | 'workshops_all', position: number) => {
    track('service_tile_clicked', {
      serviceKey: s.key,
      surface,
      position,
      popular: s.popularOrder !== null,
    });
    track('service_sheet_opened', { serviceKey: s.key, vehicleType: vehicle });
    setOpenKey(s.key);
  };

  /** Narrow the finder to this service and vehicle, then take the person to its location field. */
  const find = (key: string, describe = false) => {
    track('service_find_workshops', { serviceKey: key, vehicleType: vehicle, via: 'sheet' });
    setOpenKey(null);
    const url = new URL(window.location.href);
    url.searchParams.set('service', key);
    url.searchParams.set('vehicle', vehicle);
    url.searchParams.delete('open');
    if (describe) url.searchParams.set('describe', '1');
    else url.searchParams.delete('describe');
    router.replace(`${url.pathname}${url.search}`, { scroll: false });
    window.requestAnimationFrame(() => {
      document.getElementById('finder')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.setTimeout(() => document.getElementById('finder-pin')?.focus({ preventScroll: true }), 350);
    });
  };

  return (
    <section
      id="services"
      aria-labelledby="services-title"
      data-shine={shine ? 'on' : 'off'}
      className="scroll-mt-28"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id="services-title" className="font-heading text-2xl font-extrabold text-ink">
            {t('title')}
          </h2>
          <p className="mt-1 text-sm text-muted">{t('lead')}</p>
        </div>
        <VehicleSwitch
          value={vehicle}
          onChange={(v: ServiceVehicle) => {
            track('service_vehicle_selected', { vehicleType: v });
            chooseVehicle(v);
          }}
        />
      </div>

      <ul aria-label={t('popularLabel')} className="mt-5 grid grid-cols-2 gap-3 tab:grid-cols-3 tab:gap-4">
        {popular.map((s, i) => (
          <li key={s.key} className="min-w-0">
            <Tile
              service={s}
              size="lg"
              onOpen={() => {
                openSheet(s, 'workshops', i);
              }}
            />
          </li>
        ))}
      </ul>

      <div className="mt-4 flex items-center gap-3 rounded-card bg-navy p-4 text-white">
        <div className="min-w-0 flex-1">
          <p className="font-heading text-base font-extrabold">{t('notSureTitle')}</p>
          <p className="mt-0.5 text-sm text-white/80">{t('notSureBody')}</p>
        </div>
        <button
          type="button"
          data-track="services_not_sure"
          onClick={() => {
            find(INSPECTION_KEY, true);
          }}
          className="press inline-flex min-h-11 shrink-0 items-center rounded-button bg-accent-button px-4 text-sm font-bold text-white hover:bg-accent-button-hover"
        >
          {t('notSureCta')}
        </button>
      </div>

      {groups.length > 0 ? (
        <div className="mt-8">
          <h3 className="font-heading text-lg font-extrabold text-ink">{t('allTitle')}</h3>
          <div
            role="group"
            aria-label={t('groupsLabel')}
            className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] tab:mx-0 tab:flex-wrap tab:px-0"
          >
            {groups.map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={activeGroup === g}
                onClick={() => {
                  track('service_group_selected', { group: g });
                  setGroup(g);
                }}
                className={`press min-h-11 shrink-0 rounded-pill px-4 text-sm font-bold whitespace-nowrap transition-colors ${
                  activeGroup === g
                    ? 'bg-navy text-white'
                    : 'border border-input-border bg-surface text-ink hover:bg-pill'
                }`}
              >
                {t(`group_${g}`)}
              </button>
            ))}
          </div>
          <ul className="mt-3 grid grid-cols-3 gap-2.5 tab:grid-cols-4 nav:grid-cols-5">
            {listed.map((s, i) => (
              <li key={s.key} className="min-w-0">
                <Tile
                  service={s}
                  size="md"
                  onOpen={() => {
                    openSheet(s, 'workshops_all', i);
                  }}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ServiceSheet
        service={open}
        vehicle={vehicle}
        onClose={() => {
          setOpenKey(null);
        }}
        onFind={(k) => {
          find(k);
        }}
      />
    </section>
  );
}

function Tile({
  service,
  size,
  onOpen,
}: {
  service: PublicServiceType;
  size: 'lg' | 'md';
  onOpen: () => void;
}) {
  const big = size === 'lg';
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className={`press group grid h-full w-full justify-items-center content-start rounded-tile border border-line-card bg-surface text-center transition-shadow hover:shadow-card-hover ${
        big ? 'min-h-[124px] gap-2.5 px-2 pt-4 pb-3.5 shadow-card' : 'min-h-[104px] gap-2 px-1 pt-3 pb-2.5'
      }`}
    >
      <IconTile glyph={SERVICE_ICONS[service.icon]} tone={service.tone} size={big ? 'lg' : 'md'} />
      <span
        className={`min-w-0 break-words hyphens-auto text-ink ${
          big
            ? 'font-heading text-[14.5px] leading-snug font-bold'
            : 'text-[12.5px] leading-tight font-semibold'
        }`}
      >
        {service.name}
      </span>
    </button>
  );
}
