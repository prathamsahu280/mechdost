'use client';

import { useLocale, useTranslations } from 'next-intl';
import { DataTable, type Column } from './admin-ia/data-table';
import { ListFilterBar, rowMatches, useListFilters, type FlagFilter } from './admin-ia/list-filters';
import { RecordMissing, useNamedRecord, useOpenRecord } from './admin-ia/open-record';
import { SidePanel } from './admin-ia/side-panel';
import { QuietQueue } from './admin-ia/quiet-queue';
import { useSectionParts, useSubSections } from './admin-ia/sub-sections';
import { AdminHeaderActions } from './admin-page-header';
import { StatusBadge } from './admin-ui';
import {
  RSA_CANCEL_REASONS,
  RSA_DEFAULT_ADVANCE_PAISE,
  RSA_PROBLEM_TYPES,
  RSA_ROUTING_MODES,
  defaultRsaSettings,
  type RsaCancelReason,
  type RsaProblemType,
  type RsaSettings,
} from '@mechdost/shared/rsa';
import { CG_DISTRICTS } from '@mechdost/shared/rsa-area';
import { VEHICLE_TYPES, type VehicleType } from '@mechdost/shared/vehicles';
import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { track } from '@/lib/analytics';
import { DEMO_SUGGESTIONS, demoQueue, demoStep, useDemoRoadside } from '@/demo/roadside';
import { AUTH_MODE } from '@/lib/auth/mode';
import { formatPrice } from '@/lib/format';
import {
  roadsideCall,
  roadsideErrorKey,
  type RoadsideQueueItem,
  type RoadsideSuggestion,
} from '@/lib/roadside';
import { CityPicker } from './admin-city-picker';
import { useAdminPanels } from '@/lib/use-admin-permissions';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';
import { adminCard } from './admin-ui';

const POLL_MS = 15_000;
/** The browser demo (no real sign-in) uses the sample store; real sign-in reads the API (like the sibling admin sections). */
const DEMO = AUTH_MODE !== 'firebase';
const minutesToTime = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const timeToMinutes = (v: string) => {
  const [h = '0', m = '0'] = v.split(':');
  return Number(h) * 60 + Number(m);
};

/**
 * Admin → Roadside (spec 22, spec 08): "Needs dispatch" with ranked workshops and one-click offers, cancel for a
 * request nobody accepted (the advance is refunded through the refund queue), and the per-city settings: area,
 * hours, vehicle types, advance per type, accept timer, routing mode, problem types, SOS phone. All audited by the API.
 */
export function AdminRoadside() {
  const t = useTranslations('roadside');
  // Settings only for `roadside:settings` (super admin): the API refuses everyone else (audit batch B).
  const tabs = useAdminPanels('roadside');
  // The queue and the settings are the section's declared parts (`?tab=queue|settings`).
  useSectionParts(tabs.map((k) => ({ id: k, label: t(`admin_${k}` as 'admin_queue') })));
  const { active } = useSubSections();
  const tab =
    active !== null && tabs.some((k) => k === active) ? (active as 'queue' | 'settings') : (tabs[0] ?? null);
  const [city, setCity] = useState('');
  if (tab === null) return <div className="skeleton h-64 rounded-card" aria-hidden="true" />;
  return (
    <div className="space-y-4">
      {tab === 'queue' ? (
        <Queue />
      ) : (
        <>
          {DEMO ? null : (
            <CityPicker
              id="rsa-city"
              permission="roadside:settings"
              allowAll={false}
              value={city}
              onChange={setCity}
            />
          )}
          <Settings city={city} />
        </>
      )}
    </div>
  );
}

/** The vehicle type's words ("Two-wheeler"); an unknown code is shown as it is. */
export function vehicleLabel(
  t: (key: 'vehicleType_2W' | 'vehicleType_3W' | 'vehicleType_4W') => string,
  code: string,
): string {
  return code === '2W' || code === '3W' || code === '4W' ? t(`vehicleType_${code}`) : code;
}

/** The queue's real filter dimensions: where the request stands (not offered yet / offered), a questioned bill, a long wait. */
export const ROADSIDE_FLAGS = ['requested', 'offered', 'disputed', 'longWait'] as const;
/** A request waiting longer than this is "a long wait" (minutes). */
export const ROADSIDE_LONG_WAIT_MIN = 10;

/** Status chips combine as "either"; the other chips narrow further. */
export function roadsideMatches(r: RoadsideQueueItem, flags: readonly string[]): boolean {
  const statuses = flags.filter((f) => f === 'requested' || f === 'offered');
  if (statuses.length > 0 && !statuses.some((s) => s === r.status)) return false;
  if (flags.includes('disputed') && !r.disputed) return false;
  if (flags.includes('longWait') && r.waitingSeconds < ROADSIDE_LONG_WAIT_MIN * 60) return false;
  return true;
}

function Queue() {
  const t = useTranslations('roadside');
  const locale = useLocale();
  const demo = useDemoRoadside();
  const [items, setItems] = useState<RoadsideQueueItem[]>([]);
  const [loaded, setLoaded] = useState(DEMO);
  const { open, show, close } = useOpenRecord();
  const [error, setError] = useState<string | null>(null);
  const filterDefs = useMemo<FlagFilter[]>(
    () => ROADSIDE_FLAGS.map((id) => ({ id, label: t(`filter_${id}`) })),
    [t],
  );
  const filters = useListFilters('roadside', filterDefs);
  const load = useCallback(async () => {
    if (DEMO) return;
    const res = await roadsideCall<RoadsideQueueItem[]>(locale, '/admin/roadside/queue?view=needs_dispatch');
    if (res.ok) {
      setItems(res.data);
      setLoaded(true);
    } else setError(res.code);
  }, [locale]);
  useEffect(() => {
    void load();
    // A tab nobody looks at asks for nothing (the other queues of the admin do the same). One that is looked at again asks at once:
    // somebody may have waited at the roadside since.
    const look = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const id = window.setInterval(look, POLL_MS);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', look);
    };
  }, [load]);
  const rows = DEMO
    ? demoQueue(demo).filter((r) => r.status === 'requested' || r.status === 'offered')
    : items;
  const visible = rows.filter(
    (r) =>
      roadsideMatches(r, filters.state.flags) &&
      rowMatches(`${r.code} ${r.pincode} ${r.vehicleType} ${r.workshopName ?? ''}`, filters.state),
  );
  // The chips filter what is loaded, so none of them can take the request away. The API has no answer for one request alone.
  const { record, missing, acted } = useNamedRecord<RoadsideQueueItem>({
    open,
    close,
    inList: rows.find((r) => r.code === open) ?? null,
    settled: loaded,
  });
  const done = async () => {
    await load();
    acted();
  };
  const next = visible[0];
  const manage = (code: string, id: string) => {
    track('click', { id, path: window.location.pathname });
    show(code);
  };
  return (
    <section aria-labelledby="rsa-queue" className="space-y-4">
      <h2 id="rsa-queue" className="sr-only">
        {t('admin_queue')}
      </h2>
      <AdminHeaderActions
        menu={[
          {
            id: 'refresh',
            label: t('admin_refresh'),
            onSelect: () => {
              track('click', { id: 'admin_roadside_refresh', path: window.location.pathname });
              void load();
            },
          },
        ]}
      >
        {next ? (
          <button
            type="button"
            onClick={() => {
              manage(next.code, 'admin_roadside_dispatch_next');
            }}
            className={portalPrimary}
          >
            {t('admin_dispatchNext')}
          </button>
        ) : null}
      </AdminHeaderActions>
      {rows.length > 0 ? (
        <ListFilterBar
          filters={filterDefs}
          state={filters.state}
          onQuery={filters.setQuery}
          onToggle={filters.toggle}
          onClear={filters.clear}
          shown={visible.length}
          total={rows.length}
        />
      ) : null}
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {t(roadsideErrorKey(error) as 'err_generic')}
        </p>
      ) : null}
      <RecordMissing missing={missing} />
      {!loaded && !error ? <div className="skeleton h-40 rounded-card" aria-hidden="true" /> : null}
      {loaded && rows.length === 0 ? <QuietQueue queue="roadside" /> : null}
      <p role="status" className="sr-only">
        {t('admin_queueCount', { count: rows.length })}
      </p>
      {visible.length > 0 ? (
        <RoadsideRows
          rows={visible}
          onOpen={(r) => {
            manage(r.code, 'admin_roadside_manage');
          }}
        />
      ) : null}
      <DispatchPanel item={record} onClose={close} onDone={() => void done()} />
    </section>
  );
}

/** The dispatch table: status, request, vehicle, PIN, problem, minutes waiting (right-aligned); the kebab opens the panel. */
export function RoadsideRows({
  rows,
  onOpen,
}: {
  rows: readonly RoadsideQueueItem[];
  onOpen: (r: RoadsideQueueItem) => void;
}) {
  const t = useTranslations('roadside');
  const s = useTranslations('adminShell');
  const columns: Column<RoadsideQueueItem>[] = [
    {
      id: 'status',
      header: s('colStatus'),
      render: (r) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          <StatusBadge code={r.status}>{t(`status_${r.status}` as 'status_requested')}</StatusBadge>
          {r.disputed ? <StatusBadge tone="danger">{t('admin_disputed')}</StatusBadge> : null}
        </span>
      ),
    },
    { id: 'code', header: t('admin_colRequest'), nowrap: true, render: (r) => r.code },
    { id: 'vehicle', header: t('admin_colVehicle'), render: (r) => vehicleLabel(t, r.vehicleType) },
    { id: 'pin', header: t('admin_colPin'), render: (r) => r.pincode },
    {
      id: 'problem',
      header: t('admin_colProblem'),
      render: (r) =>
        r.problemType ? t(`problem_${r.problemType}` as 'problem_unknown') : t('problem_skipped'),
    },
    {
      id: 'wait',
      header: t('admin_colWaiting'),
      numeric: true,
      render: (r) => t('admin_minutes', { minutes: Math.floor(r.waitingSeconds / 60) }),
    },
  ];
  return (
    <DataTable
      caption={t('admin_tableCaption')}
      rows={rows}
      getKey={(r) => r.code}
      columns={columns}
      identity="code"
      onOpen={onOpen}
      rowLabel={(r) => r.code}
      rowActions={(r) => [
        {
          id: 'manage',
          label: t('admin_manage'),
          onSelect: () => {
            onOpen(r);
          },
        },
      ]}
    />
  );
}

function DispatchPanel({
  item,
  ...rest
}: {
  item: RoadsideQueueItem | null;
  onClose: () => void;
  onDone: () => void;
}) {
  // The last opened request stays mounted (closed) so the dialog's focus return still has a dialog to leave.
  const last = useRef<RoadsideQueueItem | null>(null);
  if (item) last.current = item;
  const shown = item ?? last.current;
  return shown ? <Dispatch key={shown.code} item={shown} open={item !== null} {...rest} /> : null;
}

function Dispatch({
  item,
  open,
  onClose,
  onDone,
}: {
  item: RoadsideQueueItem;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('roadside');
  const locale = useLocale();
  const [list, setList] = useState<RoadsideSuggestion[]>(DEMO ? [...DEMO_SUGGESTIONS] : []);
  const [reason, setReason] = useState<RsaCancelReason>('no_responder_accepted');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (DEMO || item.status !== 'requested') return;
    void roadsideCall<RoadsideSuggestion[]>(locale, `/admin/roadside/requests/${item.code}/suggestions`).then(
      (r) => {
        if (r.ok) setList(r.data);
      },
    );
  }, [item.code, item.status, locale]);
  const run = async (path: string, body: unknown, demoAction: Parameters<typeof demoStep>[0]) => {
    setBusy(true);
    setMsg(null);
    if (DEMO) demoStep(demoAction);
    else {
      const res = await roadsideCall(locale, `/admin/roadside/requests/${item.code}/${path}`, {
        method: 'POST',
        body,
      });
      if (!res.ok) setMsg(roadsideErrorKey(res.code));
    }
    setBusy(false);
    onDone();
  };
  const footer = (
    <>
      {item.status === 'offered' ? (
        <button
          type="button"
          className={portalPrimary}
          disabled={busy}
          onClick={() => void run('withdraw', { expectedVersion: item.version }, { kind: 'decline' })}
        >
          {t('admin_withdraw')}
        </button>
      ) : null}
      <button
        type="button"
        className={portalQuiet}
        disabled={busy}
        onClick={() => {
          void run(
            'cancel',
            { reasonCode: reason, expectedVersion: item.version },
            { kind: 'cancel', reason },
          );
        }}
      >
        {t('admin_cancel')}
      </button>
    </>
  );
  return (
    <SidePanel open={open} onClose={onClose} title={item.code} footer={footer}>
      <div className="space-y-3">
        <p className="text-sm text-muted">
          {t(`status_${item.status}` as 'status_requested')}
          {item.disputed ? ` · ${t('admin_disputed')}` : ''} · {vehicleLabel(t, item.vehicleType)} ·{' '}
          {item.pincode} ·{' '}
          {item.problemType ? t(`problem_${item.problemType}` as 'problem_unknown') : t('problem_skipped')} ·{' '}
          {t('waiting', { minutes: Math.floor(item.waitingSeconds / 60) })}
        </p>
        {item.status === 'offered' ? (
          <p className="text-sm">
            {t('offeredTo', { name: item.workshopName ?? '' })}
            {item.responderKind === 'mechanic' ? ` (${t('admin_kindMechanic')})` : ''}
          </p>
        ) : (
          <>
            <h3 className="text-sm font-bold">{t('admin_suggestions')}</h3>
            {list.length === 0 ? <p className="text-sm text-muted">{t('admin_noSuggestions')}</p> : null}
            <ul className="space-y-2">
              {list.map((w) => (
                <li key={w.workshopId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    {locale === 'hi' && w.nameHi ? w.nameHi : w.name}
                    {' · '}
                    {w.kind === 'mechanic' ? t('admin_kindMechanic') : t('admin_kindWorkshop')}
                    {w.distanceM !== null ? ` · ${(w.distanceM / 1000).toFixed(1)} ${t('km')}` : ''}
                    {w.kind === 'mechanic' && w.pincode
                      ? ` · ${t('admin_inPin', { pincode: w.pincode })}`
                      : ''}
                    {w.samePin ? ` · ${t('admin_sameArea')}` : ''}
                    {` · ${String(Math.round(w.acceptRate * 100))}%`}
                  </span>
                  <button
                    type="button"
                    className={portalQuiet}
                    disabled={busy}
                    aria-label={`${t('admin_sendOffer')}: ${locale === 'hi' && w.nameHi ? w.nameHi : w.name}`}
                    onClick={() =>
                      void run(
                        'offer',
                        w.kind === 'mechanic'
                          ? { mechanicId: w.workshopId, expectedVersion: item.version }
                          : { workshopId: w.workshopId, expectedVersion: item.version },
                        { kind: 'offer' },
                      )
                    }
                  >
                    {t('admin_sendOffer')}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <label className="block border-t border-line-card pt-3 text-sm font-bold">
          {t('admin_cancelReason')}
          <select
            className={portalField}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value as RsaCancelReason);
            }}
          >
            {RSA_CANCEL_REASONS.map((r) => (
              <option key={r} value={r}>
                {t(`cancel_${r}` as 'cancel_other')}
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm text-muted">{t('admin_cancelNote')}</p>
        {msg ? (
          <p role="alert" className="text-sm font-bold text-error">
            {t(msg as 'err_generic')}
          </p>
        ) : null}
      </div>
    </SidePanel>
  );
}

function Settings({ city }: { city: string }) {
  const t = useTranslations('roadside');
  const locale = useLocale();
  const [s, setS] = useState<RsaSettings>(defaultRsaSettings());
  const [pins, setPins] = useState('');
  const [extraPins, setExtraPins] = useState('');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [msg, setMsg] = useState<{ ok: boolean; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    if (DEMO || !city) return;
    setLoadError(null);
    void roadsideCall<RsaSettings>(locale, `/admin/roadside/settings?city=${city}`).then((r) => {
      if (r.ok) {
        setS(r.data);
        setPins(r.data.pincodes.join(', '));
        setExtraPins(r.data.extraPincodes.join(', '));
      } else setLoadError(roadsideErrorKey(r.code));
    });
    void roadsideCall<{ counts: Record<string, number> }>(locale, '/admin/roadside/districts').then((r) => {
      if (r.ok) setCounts(r.data.counts);
    });
  }, [locale, city]);
  const toggleDistrict = (name: string) => {
    setS((cur) => ({
      ...cur,
      openDistricts: cur.openDistricts.includes(name)
        ? cur.openDistricts.filter((x) => x !== name)
        : [...cur.openDistricts, name],
    }));
  };
  const toggleType = (vt: VehicleType) => {
    setS((cur) => {
      const on = cur.vehicleTypes.includes(vt);
      const vehicleTypes = on ? cur.vehicleTypes.filter((x) => x !== vt) : [...cur.vehicleTypes, vt];
      const kept = Object.entries(cur.advancePaise).filter(([k]) => k !== vt);
      const advancePaise: RsaSettings['advancePaise'] = Object.fromEntries(
        on ? kept : [...kept, [vt, RSA_DEFAULT_ADVANCE_PAISE]],
      );
      return { ...cur, vehicleTypes, advancePaise };
    });
  };
  const toggleProblem = (p: RsaProblemType) => {
    setS((cur) => ({
      ...cur,
      problemTypes: cur.problemTypes.includes(p)
        ? cur.problemTypes.filter((x) => x !== p)
        : [...cur.problemTypes, p],
    }));
  };
  const save = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (DEMO) {
      setMsg({ ok: true, key: 'admin_savedDemo' });
      return;
    }
    setBusy(true);
    const body = {
      ...s,
      pincodes: pins.split(/[\s,]+/).filter(Boolean),
      extraPincodes: extraPins.split(/[\s,]+/).filter(Boolean),
    };
    const res = await roadsideCall<RsaSettings>(locale, `/admin/roadside/settings?city=${city}`, {
      method: 'PUT',
      body,
    });
    if (res.ok) {
      setS(res.data);
      setMsg({ ok: true, key: 'admin_saved' });
    } else setMsg({ ok: false, key: roadsideErrorKey(res.code) });
    setBusy(false);
  };
  if (!DEMO && !city) return <p className="text-sm text-muted">{t('admin_chooseCity')}</p>;
  if (loadError)
    return (
      <p role="alert" className="text-sm font-bold text-error">
        {t(loadError as 'err_generic')}
      </p>
    );
  return (
    <form onSubmit={(e) => void save(e)} className={`${adminCard} space-y-4`} aria-labelledby="rsa-settings">
      <h2 id="rsa-settings" className="font-heading text-lg font-extrabold text-ink">
        {t('admin_settings')}
      </h2>
      <label className="flex min-h-11 items-center gap-3 text-sm font-bold">
        <input
          type="checkbox"
          checked={s.enabled}
          onChange={(e) => {
            setS({ ...s, enabled: e.target.checked });
          }}
        />
        {t('set_enabled')}
      </label>
      <fieldset className="space-y-2">
        <legend className="text-sm font-bold">{t('set_vehicleTypes')}</legend>
        {VEHICLE_TYPES.map((vt) => (
          <div key={vt} className="flex flex-wrap items-center gap-3">
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={s.vehicleTypes.includes(vt)}
                onChange={() => {
                  toggleType(vt);
                }}
              />
              {vt}
            </label>
            {s.vehicleTypes.includes(vt) ? (
              <label className="text-sm">
                {t('set_advance')}
                <input
                  className={`${portalField} !mt-0 ml-2 !w-28`}
                  inputMode="numeric"
                  value={String((s.advancePaise[vt] ?? 0) / 100)}
                  onChange={(e) => {
                    setS({
                      ...s,
                      advancePaise: {
                        ...s.advancePaise,
                        [vt]: Math.round(Number(e.target.value || 0) * 100),
                      },
                    });
                  }}
                />{' '}
                <span className="text-muted">{formatPrice(s.advancePaise[vt] ?? 0)}</span>
              </label>
            ) : null}
          </div>
        ))}
      </fieldset>
      <label className="block text-sm font-bold">
        {t('set_pincodes')}
        <textarea
          className={portalField}
          rows={2}
          value={pins}
          onChange={(e) => {
            setPins(e.target.value);
          }}
        />
      </label>
      <fieldset className="space-y-1">
        <legend className="text-sm font-bold">{t('set_districts')}</legend>
        <p className="text-sm text-muted">{t('set_districtsHelp')}</p>
        <div className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
          {CG_DISTRICTS.map((d) => (
            <label key={d.en} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={s.openDistricts.includes(d.en)}
                onChange={() => {
                  toggleDistrict(d.en);
                }}
              />
              <span>{locale === 'hi' ? d.hi : d.en}</span>
              <span className="text-muted">{t('set_districtPins', { count: counts[d.en] ?? 0 })}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block text-sm font-bold">
        {t('set_extraPincodes')}
        <textarea
          className={portalField}
          rows={2}
          value={extraPins}
          onChange={(e) => {
            setExtraPins(e.target.value);
          }}
        />
        <span className="mt-1 block text-sm font-normal text-muted">{t('set_extraPincodesHelp')}</span>
      </label>
      <fieldset className="space-y-2">
        <legend className="text-sm font-bold">{t('set_hours')}</legend>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={s.alwaysOpen}
            onChange={(e) => {
              setS({ ...s, alwaysOpen: e.target.checked });
            }}
          />
          {t('set_alwaysOpen')}
        </label>
        {s.alwaysOpen ? null : (
          <div className="flex flex-wrap gap-3">
            <label className="text-sm">
              {t('set_opens')}
              <input
                type="time"
                className={portalField}
                value={minutesToTime(s.opensAtMinute)}
                onChange={(e) => {
                  setS({ ...s, opensAtMinute: timeToMinutes(e.target.value) });
                }}
              />
            </label>
            <label className="text-sm">
              {t('set_closes')}
              <input
                type="time"
                className={portalField}
                value={minutesToTime(s.closesAtMinute)}
                onChange={(e) => {
                  setS({ ...s, closesAtMinute: timeToMinutes(e.target.value) });
                }}
              />
            </label>
          </div>
        )}
      </fieldset>
      <div className="flex flex-wrap gap-4">
        <label className="text-sm font-bold">
          {t('set_routing')}
          <select
            className={portalField}
            value={s.routingMode}
            onChange={(e) => {
              setS({ ...s, routingMode: e.target.value as RsaSettings['routingMode'] });
            }}
          >
            {RSA_ROUTING_MODES.map((m) => (
              <option key={m} value={m}>
                {t(`routing_${m}` as 'routing_manual')}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-bold">
          {t('set_maxBill')}
          <input
            className={portalField}
            inputMode="numeric"
            value={String(s.maxBillPaise / 100)}
            onChange={(e) => {
              setS({ ...s, maxBillPaise: Math.round(Number(e.target.value || 0) * 100) });
            }}
          />
        </label>
        <label className="text-sm font-bold">
          {t('set_timer')}
          <input
            className={portalField}
            inputMode="numeric"
            value={String(s.acceptTimerSeconds)}
            onChange={(e) => {
              setS({ ...s, acceptTimerSeconds: Number(e.target.value || 0) });
            }}
          />
        </label>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm font-bold">
        <input
          type="checkbox"
          checked={s.billDisputeEnabled}
          onChange={(e) => {
            setS({ ...s, billDisputeEnabled: e.target.checked });
          }}
        />
        {t('set_billDispute')}
      </label>
      <p className="text-sm text-muted">{t('set_routingNote')}</p>
      <fieldset className="space-y-1">
        <legend className="text-sm font-bold">{t('set_problems')}</legend>
        {RSA_PROBLEM_TYPES.map((p) => (
          <label key={p} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={s.problemTypes.includes(p)}
              onChange={() => {
                toggleProblem(p);
              }}
            />
            {t(`problem_${p}` as 'problem_unknown')}
          </label>
        ))}
      </fieldset>
      <label className="block text-sm font-bold">
        {t('set_sos')}
        <input
          className={portalField}
          inputMode="tel"
          placeholder={t('set_sosPlaceholder')}
          value={s.sosPhone ?? ''}
          onChange={(e) => {
            setS({ ...s, sosPhone: e.target.value.trim() === '' ? null : e.target.value.trim() });
          }}
        />
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" className={portalPrimary} disabled={busy}>
          {t('set_save')}
        </button>
        {msg ? (
          <p
            role={msg.ok ? 'status' : 'alert'}
            className={`text-sm font-bold ${msg.ok ? 'text-success' : 'text-error'}`}
          >
            {t(msg.key as 'err_generic')}
          </p>
        ) : null}
      </div>
    </form>
  );
}
