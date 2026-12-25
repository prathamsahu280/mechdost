'use client';

import { Wrench } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { DataTable, type Column } from './admin-ia/data-table';
import { ListFilterBar, rowMatches, useListFilters, type FlagFilter } from './admin-ia/list-filters';
import { RecordMissing, useNamedRecord, useOpenRecord } from './admin-ia/open-record';
import { SidePanel } from './admin-ia/side-panel';
import { SERVICE_VIEWS } from './admin-ia/section-parts';
import { QuietQueue } from './admin-ia/quiet-queue';
import { partHref, useSectionParts, useSubSections } from './admin-ia/sub-sections';
import { AdminHeaderActions } from './admin-page-header';
import { AdminServiceTypes } from './admin-service-types';
import {
  ServiceCancelledDto,
  ServiceChangedDto,
  ServiceRequestDetailDto,
  ServiceRequestPageDto,
  WorkshopSuggestionsDto,
  type AdminWorkshop,
  type ServiceRequestDetail,
  type ServiceRequestSummary,
  type WorkshopSuggestion,
} from '@mechdost/shared/service-api';
import {
  SERVICE_DECLINE_REASONS,
  SERVICE_REJECT_REASONS,
  SERVICE_STAFF_CANCEL_REASONS,
  type ServiceRejectReason,
  type ServiceStaffCancelReason,
} from '@mechdost/shared/state';
import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';
import { formatDate } from '@/lib/format';
import { requestIsFinished, requestStatusKey, routableWorkshops } from '@/lib/service-views';
import { useAdminWorkshops } from './admin-workshops-api';
import { ApiListState, LoadMore } from './api-list-state';
import { useDisclosureFocus } from '@/lib/use-disclosure-focus';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';
import { StatusBadge } from './admin-ui';
import { ServiceApiError } from './service-api-error';
import { useApiList } from './use-api-list';
import { VehicleIcon } from '../ui/vehicle-icon';

type View = 'needs_routing' | 'awaiting' | 'active' | 'closed';
const VIEWS: readonly View[] = SERVICE_VIEWS;
const POLL_MS = 30_000;
const SUGGESTIONS = 5;
const loc = (locale: string) => (locale === 'hi' ? 'hi' : 'en');

/**
 * Admin → Services on the API (spec 06/08, real sign-in; Stream E): requests in the staff member's cities by view —
 * needs routing ("Let MechDost choose" and workshop declines), waiting for a workshop, active, closed. A request
 * needing routing (or still waiting) goes to an eligible workshop in one click (same PIN first; paused, suspended,
 * busy or unlisted workshops are never offered) or is rejected with a reason code and a message for the customer.
 */
/** The queue's real filter dimensions, from what a request carries: where, who is on it, the vehicle. */
export const SERVICE_FLAGS = ['home', 'noWorkshop', 'waiting', 'twoWheeler', 'fourWheeler'] as const;

/** Chips narrow further (every chosen chip must hold). */
export function serviceMatches(r: ServiceRequestSummary, flags: readonly string[]): boolean {
  if (flags.includes('home') && r.serviceMode !== 'home') return false;
  if (flags.includes('noWorkshop') && r.workshop !== null) return false;
  if (flags.includes('waiting') && !r.waitingForCustomer) return false;
  if (flags.includes('twoWheeler') && r.vehicle.type !== '2W') return false;
  if (flags.includes('fourWheeler') && r.vehicle.type !== '4W') return false;
  return true;
}

export function ServiceRoutingApi() {
  const t = useTranslations('portal');
  const types = useTranslations('adminServiceTypes');
  // The service request views and the service list are the section's declared parts (`?tab=<view>`).
  useSectionParts([
    ...VIEWS.map((v) => ({ id: v, label: t(`ws_api_view_${v}`) })),
    { id: 'types', label: types('tab') },
  ]);
  return useSubSections().active === 'types' ? <AdminServiceTypes /> : <ServiceQueue />;
}

function ServiceQueue() {
  const t = useTranslations('portal');
  const locale = useLocale();
  const part = useSubSections().active;
  const view: View = VIEWS.find((v) => v === part) ?? 'needs_routing';
  // Whether this person holds `service:cancel` (the API says so on every page; it still enforces it on the write).
  const [canCancel, setCanCancel] = useState(false);
  const { load: workshops } = useAdminWorkshops();
  const page = useCallback(
    async (cursor: string | null) => {
      const q = new URLSearchParams({ view, locale: loc(locale) });
      if (cursor) q.set('cursor', cursor);
      const res = await adminApi(locale, `/admin/service-requests?${q.toString()}`, ServiceRequestPageDto);
      if (res.ok) setCanCancel(res.data.canCancel === true);
      return res.ok ? { ok: true as const, data: { items: res.data.items, next: res.data.nextCursor } } : res;
    },
    [locale, view],
  );
  const list = useApiList(page, view === 'needs_routing' ? POLL_MS : undefined, ['request']);
  const routable = view === 'needs_routing' || view === 'awaiting';
  const filterDefs = useMemo<FlagFilter[]>(
    () => SERVICE_FLAGS.map((id) => ({ id, label: t(`svcFilter_${id}`) })),
    [t],
  );
  const filters = useListFilters('services', filterDefs);
  // The open request is in the address (`?open=<code>`, usability stage 3): the admin search leads to it.
  const { open, show, close } = useOpenRecord();
  const visible = list.items.filter(
    (r) =>
      serviceMatches(r, filters.state.flags) &&
      rowMatches(`${r.code} ${r.pincode} ${r.vehicle.text} ${r.workshop?.name ?? ''}`, filters.state),
  );
  const { record, missing, acted } = useNamedRecord<ServiceRequestSummary>({
    open,
    close,
    inList: list.items.find((r) => r.code === open) ?? null,
    settled: !list.loading && !list.error,
    // Another view, or further down than the loaded page: asked for by its code.
    fetchOne: async (code) => {
      const res = await adminApi(
        locale,
        `/admin/service-requests/${encodeURIComponent(code)}?locale=${loc(locale)}`,
        ServiceRequestDetailDto,
      );
      return res.ok ? summaryOfRequest(res.data) : null;
    },
  });
  const openRequest = (code: string, id: string) => {
    track('click', { id, path: window.location.pathname });
    show(code);
  };
  const first = visible[0];

  return (
    <section aria-labelledby="admin-page-title" className="space-y-4">
      <AdminHeaderActions
        menu={[
          {
            id: 'refresh',
            label: t('ws_api_refresh'),
            onSelect: () => {
              track('click', { id: 'admin_services_refresh', path: window.location.pathname });
              void list.reload();
            },
          },
        ]}
      >
        {first ? (
          <button
            type="button"
            onClick={() => {
              openRequest(first.code, 'admin_services_open_next');
            }}
            className={portalPrimary}
          >
            {t(routable ? 'ws_api_routeNext' : 'ws_api_openNext')}
          </button>
        ) : null}
      </AdminHeaderActions>
      {list.items.length > 0 ? (
        <ListFilterBar
          filters={filterDefs}
          state={filters.state}
          onQuery={filters.setQuery}
          onToggle={filters.toggle}
          onClear={filters.clear}
          shown={visible.length}
          total={list.items.length}
        />
      ) : null}
      <div id="svc-panel" className="space-y-3">
        <ApiListState
          loading={list.loading}
          error={list.error}
          count={list.items.length}
          empty={
            view === 'needs_routing' ? (
              <QuietQueue
                queue="services"
                history={(tab) => {
                  const to = VIEWS.find((v) => v === tab && v !== view);
                  return to
                    ? {
                        name: t(`ws_api_view_${to}`),
                        href: partHref(locale === 'hi' ? '/hi' : '', 'services', to),
                      }
                    : null;
                }}
              />
            ) : (
              t('emptyQueue')
            )
          }
          onRetry={() => void list.reload()}
        />
        {visible.length > 0 ? (
          <ServiceRows
            rows={visible}
            onOpen={(r) => {
              openRequest(r.code, 'admin_services_open');
            }}
          />
        ) : null}
        <LoadMore show={Boolean(list.next)} onClick={() => void list.loadMore()} />
      </div>
      <RecordMissing missing={missing} />
      <ServicePanel
        request={record}
        // A request reached by its address may stand in another view: what can be done follows its own state.
        routable={record === null ? routable : ROUTABLE.has(record.status)}
        workshops={workshops.kind === 'ok' ? workshops.workshops : null}
        workshopsError={workshops.kind === 'error' ? workshops.code : null}
        canCancel={canCancel}
        onClose={close}
        onChanged={async () => {
          await list.reload();
          acted();
        }}
      />
    </section>
  );
}

/** The states in which staff can still send a request to a workshop (the "needs routing" and "awaiting" views). */
const ROUTABLE: ReadonlySet<string> = new Set(['needs_routing', 'awaiting_workshop', 'proposed']);

/** A request as the list has it, from the answer for one request. */
export const summaryOfRequest = (d: ServiceRequestDetail): ServiceRequestSummary => ({
  code: d.code,
  status: d.status,
  version: d.version,
  workshop: d.workshop ? { slug: d.workshop.slug, name: d.workshop.name } : null,
  vehicle: { type: d.vehicle.type, text: d.vehicle.text },
  services: d.services,
  preferredDate: d.preferredDate,
  preferredSlot: d.preferredSlot,
  pincode: d.pincode,
  waitingForCustomer: false,
  serviceMode: d.serviceMode,
  createdAt: d.createdAt,
  updatedAt: d.updatedAt,
});

/** The requests table: status, request, vehicle, workshop, PIN, the preferred day (right-aligned); the kebab opens the panel. */
export function ServiceRows({
  rows,
  onOpen,
}: {
  rows: readonly ServiceRequestSummary[];
  onOpen: (r: ServiceRequestSummary) => void;
}) {
  const t = useTranslations('portal');
  const s = useTranslations('adminShell');
  const rq = useTranslations('request');
  const locale = useLocale();
  const columns: Column<ServiceRequestSummary>[] = [
    {
      id: 'status',
      header: s('colStatus'),
      render: (r) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          <StatusBadge code={r.status}>{rq(requestStatusKey(r.status) as 'stage_requested')}</StatusBadge>
          {r.waitingForCustomer ? <StatusBadge tone="info">{t('svcFilter_waiting')}</StatusBadge> : null}
        </span>
      ),
    },
    { id: 'code', header: t('svc_colRequest'), nowrap: true, render: (r) => r.code },
    {
      id: 'vehicle',
      header: t('svc_colVehicle'),
      render: (r) => (
        <span>
          <VehicleIcon type={r.vehicle.type} className="mr-1" announce />
          <span data-user-content>{r.vehicle.text}</span>
        </span>
      ),
    },
    {
      id: 'workshop',
      header: t('svc_colWorkshop'),
      render: (r) => r.workshop?.name ?? rq('api_workshopPending'),
    },
    { id: 'pin', header: t('orders_colPin'), render: (r) => r.pincode },
    {
      id: 'day',
      header: t('svc_colDay'),
      numeric: true,
      render: (r) => `${formatDate(r.preferredDate, locale)}, ${t(`slot_${r.preferredSlot}`)}`,
    },
  ];
  return (
    <DataTable
      caption={t('svc_tableCaption')}
      rows={rows}
      getKey={(r) => `${r.code}-${String(r.version)}`}
      columns={columns}
      identity="code"
      onOpen={onOpen}
      rowLabel={(r) => r.code}
      rowActions={(r) => [
        {
          id: 'open',
          label: t('svc_open'),
          onSelect: () => {
            onOpen(r);
          },
        },
      ]}
    />
  );
}

/** The last opened request stays mounted (closed) so the dialog's focus return still has a dialog to leave. */
function ServicePanel({
  request,
  ...rest
}: {
  request: ServiceRequestSummary | null;
  routable: boolean;
  workshops: AdminWorkshop[] | null;
  workshopsError: string | null;
  canCancel: boolean;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const last = useRef<ServiceRequestSummary | null>(null);
  if (request) last.current = request;
  const shown = request ?? last.current;
  return shown ? <RoutingCard key={shown.code} request={shown} open={request !== null} {...rest} /> : null;
}

function RequestHead({ request: r }: { request: ServiceRequestSummary }) {
  const s = useTranslations('request');
  const t = useTranslations('portal');
  const locale = useLocale();
  return (
    <>
      <p className="mb-2 inline-flex rounded-pill bg-pill px-3 py-1 text-xs font-extrabold text-ink">
        {s(requestStatusKey(r.status) as 'stage_requested')}
      </p>
      <p className="text-sm text-muted">
        <VehicleIcon type={r.vehicle.type} className="mr-1" announce />
        <span data-user-content>{r.vehicle.text}</span> · {r.pincode} · {formatDate(r.preferredDate, locale)},{' '}
        {t(`slot_${r.preferredSlot}`)}
      </p>
      <p className="mt-1 text-sm text-ink">
        {r.workshop ? r.workshop.name : s('api_workshopPending')}
        {r.services.length > 0 ? ` · ${r.services.map((x) => x.title).join(', ')}` : ''}
      </p>
    </>
  );
}

/**
 * Staff cancel (permission `service:cancel`, enforced by the API): a reason code from the closed list, no free text.
 * The customer is told; a paid bill is refunded through the Refunds queue after finance approves.
 */
function StaffCancel({
  request: r,
  onDone,
  onClose,
}: {
  request: ServiceRequestSummary;
  onDone: () => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const [reason, setReason] = useState<ServiceStaffCancelReason | ''>('');
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = `cancel-${r.code}`;

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reason) {
      setMissing(true);
      document.getElementById(`${id}-reason`)?.focus();
      return;
    }
    setBusy(true);
    const res = await adminApi(
      locale,
      `/admin/service-requests/${encodeURIComponent(r.code)}/cancel`,
      ServiceCancelledDto,
      { method: 'POST', body: { reasonCode: reason, version: r.version } },
    );
    setBusy(false);
    if (!res.ok) {
      setError(res.code);
      return;
    }
    track('click', { id: 'admin_service_cancelled', path: window.location.pathname });
    await onDone();
  }

  return (
    <form
      noValidate
      onSubmit={(e) => void onSubmit(e)}
      aria-busy={busy || undefined}
      className="mt-3 space-y-2 border-t border-line pt-3"
    >
      <p className="text-sm text-muted">{t('ws_api_cancelNote')}</p>
      <label htmlFor={`${id}-reason`} className="text-xs font-bold text-muted">
        {t('ws_api_cancelReasonLabel')}
      </label>
      <select
        id={`${id}-reason`}
        value={reason}
        aria-invalid={missing ? true : undefined}
        aria-describedby={missing ? `${id}-error` : undefined}
        onChange={(e) => {
          setReason(SERVICE_STAFF_CANCEL_REASONS.find((x) => x === e.target.value) ?? '');
          setMissing(false);
        }}
        className={portalField}
      >
        <option value="">{t('ws_api_reasonChoose')}</option>
        {SERVICE_STAFF_CANCEL_REASONS.map((x) => (
          <option key={x} value={x}>
            {t(`ws_api_cancelReason_${x}`)}
          </option>
        ))}
      </select>
      {missing ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-bold text-error">
          {t('ws_api_reasonRequired')}
        </p>
      ) : null}
      {error ? <ServiceApiError code={error} /> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={portalPrimary}>
          {busy ? t('ws_api_cancelBusy') : t('ws_api_cancelConfirm')}
        </button>
        <button
          data-panel-cancel={`cancel-${r.code}`}
          type="button"
          onClick={onClose}
          className={portalQuiet}
        >
          {t('ws_api_cancel')}
        </button>
      </div>
    </form>
  );
}

/** One ranked suggestion's reasons in words, one line per factor (spec 06 "Ranking": shown with the reasons). */
function SuggestionReasons({ s }: { s: WorkshopSuggestion }) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const lines = [
    s.distanceM === null
      ? t('ws_api_suggestNoPin')
      : t('ws_api_suggestDistance', { km: nf.format(s.distanceM / 1000) }),
    s.ratingX100 === null
      ? t('ws_api_suggestNoRating')
      : t('ws_api_suggestRating', { rating: nf.format(s.ratingX100 / 100) }),
    s.acceptancePercent === null
      ? t('ws_api_suggestNoAccept')
      : t('ws_api_suggestAccept', { percent: s.acceptancePercent }),
    s.medianMinutesToPropose === null
      ? t('ws_api_suggestNoSpeed')
      : t('ws_api_suggestSpeed', { minutes: s.medianMinutesToPropose }),
    t('ws_api_suggestLoad', { open: s.openJobs, capacity: s.slotCapacity }),
  ];
  return (
    <ul className="mt-1 space-y-0.5 text-xs text-muted">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

function RoutingCard({
  request: r,
  routable,
  open,
  workshops,
  workshopsError,
  canCancel,
  onClose,
  onChanged,
}: {
  request: ServiceRequestSummary;
  routable: boolean;
  open: boolean;
  workshops: AdminWorkshop[] | null;
  workshopsError: string | null;
  canCancel: boolean;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const [detail, setDetail] = useState<ServiceRequestDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<'reject' | 'cancel' | null>(null);
  // Closing a form returns focus to its footer button (the button stays on screen, so the browser does not).
  useDisclosureFocus(form ? `${form}-${r.code}` : null);

  useEffect(() => {
    if (!routable) return;
    let live = true;
    void adminApi(
      locale,
      `/admin/service-requests/${encodeURIComponent(r.code)}?locale=${loc(locale)}`,
      ServiceRequestDetailDto,
    ).then((res) => {
      if (live && res.ok) setDetail(res.data);
    });
    return () => {
      live = false;
    };
  }, [locale, r.code, routable]);

  // Ranked suggestions (distance, rating, acceptance, speed, load); the plain nearest-PIN list below is the fallback.
  const [ranked, setRanked] = useState<WorkshopSuggestion[] | null | 'failed'>(null);
  useEffect(() => {
    if (!routable) return;
    let live = true;
    void adminApi(
      locale,
      `/admin/service-requests/${encodeURIComponent(r.code)}/suggestions?locale=${loc(locale)}`,
      WorkshopSuggestionsDto,
    ).then((res) => {
      if (live) setRanked(res.ok ? res.data.items : 'failed');
    });
    return () => {
      live = false;
    };
  }, [locale, r.code, r.version, routable]);

  const lastDecline = SERVICE_DECLINE_REASONS.find((x) => x === detail?.reasonCode);
  const options = workshops
    ? routableWorkshops(workshops, {
        vehicleType: r.vehicle.type,
        pincode: r.pincode,
        workshopSlug: r.workshop?.slug ?? null,
      }).slice(0, SUGGESTIONS)
    : [];

  async function send(workshopId: string, rank: number | null = null) {
    setBusy(true);
    setError(null);
    const res = await adminApi(
      locale,
      `/admin/service-requests/${encodeURIComponent(r.code)}/reassign`,
      ServiceChangedDto,
      { method: 'POST', body: { workshopId, version: r.version } },
    );
    setBusy(false);
    if (!res.ok) {
      setError(res.code);
      return;
    }
    track('click', {
      id:
        rank === null
          ? 'admin_service_routed'
          : rank === 1
            ? 'admin_service_routed_top'
            : 'admin_service_routed_other',
      path: window.location.pathname,
    });
    await onChanged();
  }

  const showRanked = Array.isArray(ranked) && ranked.length > 0;
  const canCancelNow = canCancel && !requestIsFinished(r.status);
  // The footer holds the two ways to end a request; their forms open in the body (one at a time).
  const footer =
    routable || canCancelNow ? (
      <>
        {routable ? (
          <button
            aria-expanded={form === 'reject'}
            data-disclosure-trigger={`reject-${r.code}`}
            type="button"
            onClick={() => {
              setForm(form === 'reject' ? null : 'reject');
            }}
            className={portalQuiet}
          >
            {t('ws_api_reject')}
          </button>
        ) : null}
        {canCancelNow ? (
          <button
            aria-expanded={form === 'cancel'}
            data-disclosure-trigger={`cancel-${r.code}`}
            type="button"
            onClick={() => {
              setForm(form === 'cancel' ? null : 'cancel');
            }}
            className={portalQuiet}
          >
            {t('ws_api_cancelRequest')}
          </button>
        ) : null}
      </>
    ) : null;
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={r.code}
      footer={footer}
      onEscape={() => {
        if (form === null) return false;
        setForm(null);
        return true;
      }}
    >
      <div aria-busy={busy || undefined}>
        <RequestHead request={r} />
        {detail?.customer?.name ? (
          <p className="mt-1 text-sm text-muted" data-user-content>
            {detail.customer.name}
            {detail.customer.phone ? ` · ${detail.customer.phone}` : ''}
          </p>
        ) : null}
        {detail?.concern ? (
          <p className="mt-2 rounded-lg bg-surface-alt p-3 text-sm text-ink" data-user-content>
            “{detail.concern}”
          </p>
        ) : null}
        {lastDecline ? (
          <p className="mt-2 text-xs font-bold text-warning">
            {t('ws_api_lastDecline', { reason: t(`ws_api_declineReason_${lastDecline}`) })}
          </p>
        ) : null}
        {error ? (
          <div className="mt-3">
            <ServiceApiError code={error} />
          </div>
        ) : null}
        {workshopsError ? (
          <div className="mt-3">
            <ServiceApiError code={workshopsError} />
          </div>
        ) : null}
        {ranked === 'failed' && options.length > 0 ? (
          <p className="mt-3 text-xs text-muted">{t('ws_api_suggestFallback')}</p>
        ) : null}
        {showRanked ? (
          <ol className="mt-3 space-y-3">
            {ranked.map((s) => (
              <li key={s.workshopId}>
                <button
                  type="button"
                  disabled={busy}
                  aria-describedby={`why-${r.code}-${s.workshopId}`}
                  onClick={() => void send(s.workshopId, s.rank)}
                  className={`${s.rank === 1 ? portalPrimary : portalQuiet} w-full !justify-between gap-3 text-left`}
                >
                  <span>
                    <Wrench aria-hidden="true" className="mr-1 inline size-4 align-[-0.2em]" />
                    {t('assignTo', { workshop: s.name })}
                  </span>
                  <span className="text-xs">
                    {s.rank === 1 ? `${t('ws_api_suggestBest')} · ` : ''}
                    {t('ws_api_suggestScore', { percent: Math.round(s.scoreBp / 100) })}
                  </span>
                </button>
                <div id={`why-${r.code}-${s.workshopId}`}>
                  <SuggestionReasons s={s} />
                </div>
              </li>
            ))}
          </ol>
        ) : null}
        {workshops && !showRanked && options.length === 0 && ranked !== null ? (
          <p className="mt-3 text-sm text-muted">{t('ws_api_noEligible')}</p>
        ) : null}
        {!showRanked && ranked !== null && options.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {options.map((w, i) => (
              <li key={w.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void send(w.id)}
                  className={`${i === 0 ? portalPrimary : portalQuiet} w-full !justify-between gap-3 text-left`}
                >
                  <span>
                    <Wrench aria-hidden="true" className="mr-1 inline size-4 align-[-0.2em]" />
                    {t('assignTo', { workshop: locale === 'hi' && w.nameHi ? w.nameHi : w.name })}
                  </span>
                  <span className="text-xs">{w.pincode === r.pincode ? t('ws_api_samePin') : w.pincode}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {form === 'reject' ? (
          <RejectForm
            request={r}
            onDone={async () => {
              setForm(null);
              await onChanged();
            }}
            onCancel={() => {
              setForm(null);
            }}
          />
        ) : null}
        {form === 'cancel' ? (
          <StaffCancel
            request={r}
            onDone={async () => {
              setForm(null);
              await onChanged();
            }}
            onClose={() => {
              setForm(null);
            }}
          />
        ) : null}
      </div>
    </SidePanel>
  );
}

/** Reject with a reason code and a message the customer reads (10–500 characters); nothing is preselected. */
function RejectForm({
  request: r,
  onDone,
  onCancel,
}: {
  request: ServiceRequestSummary;
  onDone: () => Promise<void>;
  onCancel: () => void;
}) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const [reason, setReason] = useState<ServiceRejectReason | ''>('');
  const [message, setMessage] = useState('');
  const [invalid, setInvalid] = useState<'reason' | 'message' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = `reject-${r.code}`;

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reason) {
      setInvalid('reason');
      document.getElementById(`${id}-reason`)?.focus();
      return;
    }
    if (message.trim().length < 10) {
      setInvalid('message');
      document.getElementById(`${id}-message`)?.focus();
      return;
    }
    setBusy(true);
    const res = await adminApi(
      locale,
      `/admin/service-requests/${encodeURIComponent(r.code)}/reject`,
      ServiceChangedDto,
      { method: 'POST', body: { reasonCode: reason, message: message.trim(), version: r.version } },
    );
    setBusy(false);
    if (!res.ok) {
      setError(res.code);
      return;
    }
    track('click', { id: 'admin_service_rejected', path: window.location.pathname });
    await onDone();
  }

  return (
    <form
      noValidate
      onSubmit={(e) => void onSubmit(e)}
      aria-busy={busy || undefined}
      className="mt-3 space-y-2 border-t border-line pt-3"
    >
      <label htmlFor={`${id}-reason`} className="text-xs font-bold text-muted">
        {t('ws_api_rejectReason')}
      </label>
      <select
        id={`${id}-reason`}
        value={reason}
        aria-invalid={invalid === 'reason' ? true : undefined}
        aria-describedby={invalid === 'reason' ? `${id}-invalid` : undefined}
        onChange={(e) => {
          setReason(SERVICE_REJECT_REASONS.find((x) => x === e.target.value) ?? '');
          setInvalid(null);
        }}
        className={portalField}
      >
        <option value="">{t('ws_api_reasonChoose')}</option>
        {SERVICE_REJECT_REASONS.map((x) => (
          <option key={x} value={x}>
            {t(`ws_api_rejectReason_${x}`)}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-message`} className="text-xs font-bold text-muted">
        {t('ws_api_rejectMessage')}
      </label>
      <textarea
        id={`${id}-message`}
        value={message}
        rows={3}
        maxLength={500}
        aria-invalid={invalid === 'message' ? true : undefined}
        aria-describedby={invalid === 'message' ? `${id}-invalid` : undefined}
        onChange={(e) => {
          setMessage(e.target.value);
          setInvalid(null);
        }}
        className={`${portalField} py-2`}
      />
      {invalid ? (
        <p id={`${id}-invalid`} role="alert" className="text-xs font-bold text-error">
          {invalid === 'reason' ? t('ws_api_reasonRequired') : t('ws_api_rejectMessageShort')}
        </p>
      ) : null}
      {error ? <ServiceApiError code={error} /> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={portalPrimary}>
          {t('ws_api_rejectConfirm')}
        </button>
        <button
          data-panel-cancel={`reject-${r.code}`}
          type="button"
          onClick={onCancel}
          className={portalQuiet}
        >
          {t('ws_api_cancel')}
        </button>
      </div>
    </form>
  );
}
