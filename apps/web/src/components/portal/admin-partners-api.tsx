'use client';

import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import {
  AdminWorkshopChangeList,
  MechanicStandingSaved,
  ShopPayoutEntryPage,
  WorkshopChangeDecided,
  type AdminMechanicDto,
  type AdminWorkshopChangeDto,
  type ShopPayoutEntryRow,
} from '@mechdost/shared/admin-partners-api';
import { SHOP_PAYOUT_ENTRY_KINDS, type ShopPayoutEntryKind } from '@mechdost/shared/coins';
import {
  MECHANIC_STANDING_NEXT,
  STAFF_STANDING_REASONS,
  type MechanicStanding,
  type PartnerStandingReason,
} from '@mechdost/shared/partner-codes';
import { adminApi, type ResponseSchema } from '@/lib/admin-api';
import { downloadExportFile, saveBlob } from '@/lib/admin-exports-api';
import { land } from '@/lib/admin-hash-target';
import { track } from '@/lib/analytics';
import { formatDate, formatPrice } from '@/lib/format';
import { useAdminCan } from '@/lib/use-admin-permissions';
import { useDisclosureFocus } from '@/lib/use-disclosure-focus';
import { RecordMissing, useNamedRecord, useOpenRecord } from './admin-ia/open-record';
import { MechanicRoadsideLine, type AdminMechanicRsaProfile } from './admin-mechanic-roadside';
import { EmptyState, StatusBadge, adminCard } from './admin-ui';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';

/**
 * Admin → Partners panels on the API (audit batch B 2026-12-02): mechanics with pause / suspend / resume and their
 * history (founder: "pause or suspend any shop, workshop or mechanic with a reason, history kept"), workshops' pin and
 * GSTIN change requests, and the read-only list of what MechDost owes shops with a CSV from the server. Which of them
 * show, and the buttons inside, come from the shared access table; the API checks every call again.
 */

/** A history row's status as a badge code (rows carry plain strings). */
const badgeOf = (s: string): 'active' | 'paused' | 'suspended' =>
  s === 'paused' || s === 'suspended' ? s : 'active';

const STANDING_BADGE: Record<MechanicStanding, 'active' | 'paused' | 'suspended'> = {
  approved: 'active',
  paused: 'paused',
  suspended: 'suspended',
};

function useList<T>(path: string, schema: ResponseSchema<T>) {
  const locale = useLocale();
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await adminApi(locale, path, schema);
    if (res.ok) {
      setData(res.data);
      setFailed(false);
    } else setFailed(true);
  }, [locale, path, schema]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, failed, load };
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('portal');
  return (
    <div role="alert" className="space-y-2">
      <p className="text-sm font-bold text-error">{t('partnersApi_loadError')}</p>
      <button type="button" className={portalQuiet} onClick={onRetry}>
        {t('api_common_retry')}
      </button>
    </div>
  );
}

// ── Mechanics ────────────────────────────────────────────────────────────────────────────────────────────────────

export function MechanicRow({
  mechanic: m,
  onSaved,
  onDone,
  rsa,
  onRsaChanged,
}: {
  mechanic: AdminMechanicDto;
  onSaved: () => Promise<void>;
  onDone: (message: string) => void;
  rsa: AdminMechanicRsaProfile | undefined;
  onRsaChanged: () => Promise<void>;
}) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const mayChange = useAdminCan('partner_standing');
  const targets = MECHANIC_STANDING_NEXT[m.standing];
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<MechanicStanding | ''>('');
  const [reason, setReason] = useState<PartnerStandingReason | ''>('');
  const [note, setNote] = useState('');
  const [invalid, setInvalid] = useState<'to' | 'reason' | 'note' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = `mechanic-${m.code}`;
  // Focus goes to the first field on open and back to the button on close (WCAG 2.4.3; a11y review 2026-12-02).
  useDisclosureFocus(open ? id : null);
  const errId = `${id}-err`;

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const missing = !to ? 'to' : !reason ? 'reason' : note.trim().length < 5 ? 'note' : null;
    if (missing) {
      setInvalid(missing);
      document.getElementById(`${id}-${missing}`)?.focus();
      return;
    }
    setBusy(true);
    const res = await adminApi(locale, `/admin/mechanics/${m.code}/standing`, MechanicStandingSaved, {
      method: 'POST',
      body: { to, reasonCode: reason, reason: note.trim(), version: m.version },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.code === 'STALE_VERSION' ? 'mechanicsApi_errStale' : 'mechanicsApi_errSave');
      if (res.code === 'STALE_VERSION') await onSaved();
      return;
    }
    track('click', { id: `admin_mechanic_${to}`, path: window.location.pathname });
    setOpen(false);
    onDone(t('mechanicsApi_saved'));
    await onSaved();
  }

  return (
    <li className="rounded-tile border border-line-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p id={`${id}-name`} data-user-content className="font-heading text-base font-extrabold text-ink">
            {m.name}
          </p>
          <p className="text-xs text-muted">
            {m.code}
            {m.pincode ? ` · ${m.pincode}` : ''}
            {m.pincodeKnown ? '' : ` · ${t('mechanicsApi_pinNotListed')}`}
          </p>
        </div>
        <StatusBadge code={STANDING_BADGE[m.standing]}>
          {t(`partnerStatus_${STANDING_BADGE[m.standing]}`)}
        </StatusBadge>
      </div>
      {m.standing !== 'approved' ? (
        <p className="mt-2 text-sm text-muted">
          {t(`mechanicsApi_effect_${m.standing}`)}
          {m.standingReason ? (
            <>
              {' · '}
              <span data-user-content>{m.standingReason}</span>
            </>
          ) : null}
        </p>
      ) : null}

      <MechanicRoadsideLine code={m.code} profile={rsa} onChanged={onRsaChanged} />

      {mayChange && !open ? (
        <button
          type="button"
          className={`${portalQuiet} mt-3`}
          data-disclosure-trigger={id}
          aria-describedby={`${id}-name`}
          onClick={() => {
            setOpen(true);
            setError(null);
          }}
        >
          {t('mechanicsApi_change')}
        </button>
      ) : null}
      {mayChange && open ? (
        <form
          id={`${id}-form`}
          noValidate
          onSubmit={(e) => void onSubmit(e)}
          aria-busy={busy || undefined}
          className="mt-3 space-y-2"
        >
          <label htmlFor={`${id}-to`} className="text-xs font-bold text-muted">
            {t('shops_api_standingTo')}
          </label>
          <select
            name="to"
            id={`${id}-to`}
            data-disclosure-field={id}
            value={to}
            aria-invalid={invalid === 'to' ? true : undefined}
            aria-describedby={invalid === 'to' ? errId : undefined}
            onChange={(e) => {
              setTo(targets.find((x) => x === e.target.value) ?? '');
              setInvalid(null);
            }}
            className={portalField}
          >
            <option value="">{t('shops_api_choose')}</option>
            {targets.map((s) => (
              <option key={s} value={s}>
                {t(`mechanicsApi_action_${s}`)}
              </option>
            ))}
          </select>
          <label htmlFor={`${id}-reason`} className="text-xs font-bold text-muted">
            {t('shops_api_standingReason')}
          </label>
          <select
            name="reasonCode"
            id={`${id}-reason`}
            value={reason}
            aria-invalid={invalid === 'reason' ? true : undefined}
            aria-describedby={invalid === 'reason' ? errId : undefined}
            onChange={(e) => {
              setReason(STAFF_STANDING_REASONS.find((r) => r === e.target.value) ?? '');
              setInvalid(null);
            }}
            className={portalField}
          >
            <option value="">{t('shops_api_choose')}</option>
            {STAFF_STANDING_REASONS.map((r) => (
              <option key={r} value={r}>
                {t(`shops_api_reason_${r}`)}
              </option>
            ))}
          </select>
          <label htmlFor={`${id}-note`} className="text-xs font-bold text-muted">
            {t('mechanicsApi_note')}
          </label>
          <textarea
            name="note"
            autoComplete="off"
            id={`${id}-note`}
            value={note}
            maxLength={300}
            rows={2}
            aria-invalid={invalid === 'note' ? true : undefined}
            aria-describedby={invalid === 'note' ? errId : undefined}
            onChange={(e) => {
              setNote(e.target.value);
              setInvalid(null);
            }}
            className={`${portalField} py-2`}
          />
          {invalid ? (
            <p id={errId} role="alert" className="text-xs font-bold text-error">
              {invalid === 'note' ? t('mechanicsApi_errNote') : t('shops_api_errChoose')}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-xs font-bold text-error">
              {t(error as 'mechanicsApi_errSave')}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={portalPrimary}>
              {t('shops_api_standingSave')}
            </button>
            <button
              type="button"
              className={portalQuiet}
              data-panel-cancel={id}
              onClick={() => {
                setOpen(false);
                setInvalid(null);
              }}
            >
              {t('partnerCancel')}
            </button>
          </div>
        </form>
      ) : null}

      <details className="mt-3">
        <summary className="min-h-11 cursor-pointer py-2 text-sm font-bold text-ink">
          {t('partnerHistory')}
        </summary>
        {m.history.length === 0 ? (
          <p className="text-sm text-muted">{t('partnerHistoryEmpty')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {m.history.map((h) => (
              <li key={`${h.at}-${h.to}`} className="py-2 text-sm text-ink">
                <span className="font-bold">{formatDate(h.at, locale)}</span> ·{' '}
                {t(`partnerStatus_${badgeOf(h.to)}`)}
                {h.reasonCode ? ` · ${t(`shops_api_reason_${h.reasonCode}`)}` : ''} ·{' '}
                <span data-user-content>{h.reason}</span>
                {h.by ? (
                  <>
                    {' · '}
                    <span data-user-content>{h.by}</span>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </details>
    </li>
  );
}

// ── Workshop change requests ──────────────────────────────────────────────────────────────────────────────────────

export function AdminWorkshopChangesApi() {
  const t = useTranslations('portal');
  const { data: page, failed, load } = useList('/admin/workshop-changes', AdminWorkshopChangeList);
  const data = page?.changes ?? null;
  const [said, setSaid] = useState<{ text: string; workshopId?: string | undefined } | null>(null);
  const locale = useLocale();
  // A row on Home and the staff notice name one request (`?open=<id>`): its card comes into view, or the page says it is gone.
  const { open, close } = useOpenRecord();
  const named = data?.find((c) => c.id === open) ?? null;
  const { missing, acted } = useNamedRecord({
    open,
    close,
    inList: named,
    settled: data !== null && !failed,
  });
  const namedId = named?.id ?? null;
  useEffect(() => {
    const card = namedId === null ? null : document.getElementById(`wchange-${namedId}`);
    return card ? land(card) : undefined;
  }, [namedId]);
  // A decided row leaves the list: say what happened and put focus on the heading (WCAG 2.4.3, 4.1.3).
  const decided = (text: string, workshopId?: string) => {
    setSaid({ text, workshopId });
    document.getElementById('admin-wchanges-title')?.focus();
  };
  return (
    <section aria-labelledby="admin-wchanges-title" className={adminCard}>
      <h3 id="admin-wchanges-title" tabIndex={-1} className="font-heading text-lg font-extrabold text-ink">
        {t('wchanges_title')}
      </h3>
      <p className="mt-1 text-sm text-muted">{t('wchanges_lead')}</p>
      <p role="status" className="mt-2 min-h-5 text-sm font-bold text-ink">
        {said?.text}
        {/* Approved is not yet visible: the next two presses are on the workshop itself. */}
        {said?.workshopId ? (
          <>
            {' '}
            <Link
              href={`${locale === 'hi' ? '/hi' : ''}/admin/partners?open=${encodeURIComponent(said.workshopId)}`}
              className="text-accent-soft-text underline underline-offset-2"
            >
              {t('wchanges_openWorkshop')}
            </Link>
          </>
        ) : null}
      </p>
      <RecordMissing missing={missing} />
      <div className="mt-1" aria-busy={data === null && !failed ? true : undefined}>
        {failed ? (
          <LoadFailed onRetry={() => void load()} />
        ) : data === null ? (
          <div className="skeleton h-24 rounded-card" aria-hidden="true" />
        ) : data.length === 0 ? (
          <EmptyState title={t('wchanges_empty')} />
        ) : (
          <ul className="space-y-3">
            {data.map((c) => (
              <WorkshopChangeRow
                key={c.id}
                change={c}
                mapOpen={data.length === 1 || c.id === open}
                onDecided={async () => {
                  await load();
                  if (c.id === open) acted();
                }}
                onDone={decided}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const AdminPlaceMap = lazy(() => import('./admin-place-map'));

/** How the owner gave the place: a code in the request, a phrase for staff. */
const HOW_PLACED: Record<string, 'wsl_how_gps' | 'wsl_how_search' | 'wsl_how_pin' | 'wsl_how_whatsapp'> = {
  gps: 'wsl_how_gps',
  search: 'wsl_how_search',
  pin: 'wsl_how_pin',
  whatsapp: 'wsl_how_whatsapp',
};

const str = (v: unknown) => (typeof v === 'string' ? v : null);
const num = (v: unknown) => (typeof v === 'number' ? v : null);

export function WorkshopChangeRow({
  change: c,
  mapOpen,
  onDecided,
  onDone,
}: {
  change: AdminWorkshopChangeDto;
  /** Its map is there at once; in a list of several each opens with a press, not all of them together. */
  mapOpen: boolean;
  onDecided: () => Promise<void>;
  /** What happened, and the workshop that staff still have to finish. */
  onDone: (message: string, workshopId?: string) => void;
}) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const mayDecide = useAdminCan('workshop_change_decide');
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = `wchange-${c.id}`;
  const [map, setMap] = useState(mapOpen);
  if (mapOpen && !map) setMap(true);
  useDisclosureFocus(rejecting ? id : null);
  const lat = num(c.payload.lat);
  const lng = num(c.payload.lng);
  const pin = str(c.payload.pincode);
  const gstin = str(c.payload.gstin);

  async function decide(approve: boolean) {
    if (!approve && note.trim().length < 5) {
      setInvalid(true);
      document.getElementById(`${id}-note`)?.focus();
      return;
    }
    setBusy(true);
    const res = await adminApi(locale, `/admin/workshop-changes/${c.id}/decide`, WorkshopChangeDecided, {
      method: 'POST',
      body: { approve, note: approve ? null : note.trim(), version: c.version },
    });
    setBusy(false);
    if (!res.ok) {
      if (res.code !== 'ALREADY_DECIDED') {
        setError('wchanges_errSave');
        return;
      }
      // A colleague was first: this row goes away with the reload, so its parent says it.
      await onDecided();
      onDone(t('wchanges_errDecided'));
      return;
    }
    track('click', {
      id: approve ? 'admin_workshop_change_approve' : 'admin_workshop_change_reject',
      path: window.location.pathname,
    });
    await onDecided();
    if (approve && c.kind === 'location' && !c.live) onDone(t('wchanges_moved'), c.workshopId);
    else onDone(approve ? t('wchanges_approved') : t('wchanges_rejected'));
  }

  return (
    <li id={id} className="rounded-tile border border-line-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p id={`${id}-name`} data-user-content className="font-heading text-base font-extrabold text-ink">
            {c.workshopName}
          </p>
          <p className="text-xs text-muted">
            {t('wchanges_asked', { date: formatDate(c.createdAt, locale) })}
          </p>
        </div>
        <StatusBadge tone="warning">{t(`wchanges_kind_${c.kind}`)}</StatusBadge>
      </div>
      {c.kind === 'location' && lat !== null && lng !== null ? (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-ink">
            {t('wsl_sentBy', { how: t(HOW_PLACED[str(c.payload.source) ?? ''] ?? 'wsl_how_portal') })}
            {num(c.payload.accuracyM) === null
              ? ''
              : ` ${t('wsl_accuracy', { meters: num(c.payload.accuracyM) ?? 0 })}`}
            {pin ? ` ${t('wsl_newPincode', { pin })}` : ''}
          </p>
          {map ? (
            <Suspense fallback={<div className="skeleton h-64 rounded-card tab:h-80" aria-hidden="true" />}>
              <AdminPlaceMap place={{ lat, lng }} before={c.current ?? null} />
            </Suspense>
          ) : (
            <button
              type="button"
              className={portalQuiet}
              aria-describedby={`${id}-name`}
              onClick={() => {
                setMap(true);
              }}
            >
              {t('wsl_showMap')}
            </button>
          )}
        </div>
      ) : (
        <p className="mt-2 text-sm text-ink">
          {gstin ? t('wchanges_newGstin', { gstin }) : t('wchanges_noGstin')}
        </p>
      )}
      {mayDecide ? (
        <div className="mt-3 space-y-2">
          {rejecting ? (
            <>
              <label htmlFor={`${id}-note`} className="text-xs font-bold text-muted">
                {t('wchanges_note')}
              </label>
              <textarea
                name="note"
                autoComplete="off"
                id={`${id}-note`}
                value={note}
                rows={2}
                maxLength={300}
                data-disclosure-field={id}
                aria-invalid={invalid || undefined}
                aria-describedby={invalid ? `${id}-err` : undefined}
                onChange={(e) => {
                  setNote(e.target.value);
                  setInvalid(false);
                }}
                className={`${portalField} py-2`}
              />
              {invalid ? (
                <p id={`${id}-err`} role="alert" className="text-xs font-bold text-error">
                  {t('wchanges_errNote')}
                </p>
              ) : null}
            </>
          ) : null}
          {error ? (
            <p role="alert" className="text-xs font-bold text-error">
              {t(error as 'wchanges_errSave')}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {rejecting ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  className={portalPrimary}
                  onClick={() => void decide(false)}
                >
                  {t('wchanges_rejectConfirm')}
                </button>
                <button
                  type="button"
                  className={portalQuiet}
                  onClick={() => {
                    setRejecting(false);
                    setInvalid(false);
                  }}
                >
                  {t('partnerCancel')}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy}
                  className={portalPrimary}
                  aria-describedby={`${id}-name`}
                  onClick={() => void decide(true)}
                >
                  {t('wchanges_approve')}
                </button>
                <button
                  type="button"
                  className={portalQuiet}
                  data-disclosure-trigger={id}
                  aria-describedby={`${id}-name`}
                  onClick={() => {
                    setRejecting(true);
                  }}
                >
                  {t('wchanges_reject')}
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </li>
  );
}

// ── What MechDost owes shops ──────────────────────────────────────────────────────────────────────────────────────

interface Filters {
  shop: { id: string; name: string } | null;
  kind: ShopPayoutEntryKind | '';
  from: string;
  to: string;
}

function query(f: Filters, cursor?: string): string {
  const q = new URLSearchParams();
  if (f.shop) q.set('shopId', f.shop.id);
  if (f.kind) q.set('kind', f.kind);
  if (f.from) q.set('from', f.from);
  if (f.to) q.set('to', f.to);
  if (cursor) q.set('cursor', cursor);
  const s = q.toString();
  return s ? `?${s}` : '';
}

export function AdminPayoutEntriesApi() {
  const t = useTranslations('portal');
  const locale = useLocale();
  const [filters, setFilters] = useState<Filters>({ shop: null, kind: '', from: '', to: '' });
  const [draft, setDraft] = useState<Filters>(filters);
  const [rows, setRows] = useState<ShopPayoutEntryRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [csv, setCsv] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle');

  const load = useCallback(
    async (cursor?: string) => {
      const res = await adminApi(
        locale,
        `/admin/payouts/entries${query(filters, cursor)}`,
        ShopPayoutEntryPage,
      );
      if (!res.ok) {
        setFailed(true);
        return;
      }
      setFailed(false);
      setRows((before) => (cursor && before ? [...before, ...res.data.entries] : res.data.entries));
      setTotal(res.data.totalPaise);
      setNext(res.data.nextCursor);
    },
    [locale, filters],
  );
  useEffect(() => {
    setRows(null);
    void load();
  }, [load]);

  // The clicked button disappears with the filter: focus moves to what replaces it (WCAG 2.4.3).
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    const target = focusNext.current;
    if (target === null) return;
    focusNext.current = null;
    document.getElementById(target)?.focus();
  });
  const onlyShop = (shop: { id: string; name: string }) => {
    const nextFilters = { ...filters, shop };
    focusNext.current = 'payouts-all-shops';
    setDraft(nextFilters);
    setFilters(nextFilters);
  };

  async function downloadCsv() {
    setCsv('busy');
    const res = await downloadExportFile(locale, `/admin/payouts/entries.csv${query(filters)}`);
    if (!res.ok) {
      setCsv('failed');
      return;
    }
    saveBlob(res.data, 'shop-payout-entries.csv');
    track('click', { id: 'admin_payout_entries_csv', path: window.location.pathname });
    setCsv('done');
  }

  return (
    <section aria-labelledby="admin-payouts-title" className={adminCard}>
      <h3 id="admin-payouts-title" tabIndex={-1} className="font-heading text-lg font-extrabold text-ink">
        {t('payoutsApi_title')}
      </h3>
      <p className="mt-1 text-sm text-muted">{t('payoutsApi_lead')}</p>
      <form
        className="mt-3 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters(draft);
        }}
      >
        <div>
          <label htmlFor="payouts-kind" className="text-xs font-bold text-muted">
            {t('payoutsApi_kind')}
          </label>
          <select
            name="kind"
            id="payouts-kind"
            value={draft.kind}
            onChange={(e) => {
              setDraft((d) => ({
                ...d,
                kind: SHOP_PAYOUT_ENTRY_KINDS.find((k) => k === e.target.value) ?? '',
              }));
            }}
            className={`${portalField} mt-1 w-56`}
          >
            <option value="">{t('payoutsApi_allKinds')}</option>
            {SHOP_PAYOUT_ENTRY_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`payoutsApi_kind_${k}`)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="payouts-from" className="text-xs font-bold text-muted">
            {t('payoutsApi_from')}
          </label>
          <input
            name="from"
            autoComplete="off"
            id="payouts-from"
            type="date"
            value={draft.from}
            onChange={(e) => {
              setDraft((d) => ({ ...d, from: e.target.value }));
            }}
            className={`${portalField} mt-1`}
          />
        </div>
        <div>
          <label htmlFor="payouts-to" className="text-xs font-bold text-muted">
            {t('payoutsApi_to')}
          </label>
          <input
            name="to"
            autoComplete="off"
            id="payouts-to"
            type="date"
            value={draft.to}
            onChange={(e) => {
              setDraft((d) => ({ ...d, to: e.target.value }));
            }}
            className={`${portalField} mt-1`}
          />
        </div>
        <button type="submit" className={portalPrimary}>
          {t('payoutsApi_apply')}
        </button>
        <button
          type="button"
          className={portalQuiet}
          disabled={csv === 'busy'}
          onClick={() => void downloadCsv()}
        >
          {t('payoutsApi_csv')}
        </button>
      </form>
      {filters.shop ? (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink">
          <span>
            {t('payoutsApi_shop')}:{' '}
            <span data-user-content className="font-bold">
              {filters.shop.name}
            </span>
          </span>
          <button
            id="payouts-all-shops"
            type="button"
            className={portalQuiet}
            onClick={() => {
              const nextFilters = { ...filters, shop: null };
              focusNext.current = 'admin-payouts-title';
              setDraft(nextFilters);
              setFilters(nextFilters);
            }}
          >
            {t('payoutsApi_allShops')}
          </button>
        </p>
      ) : null}
      <p role="status" className="mt-2 min-h-5 text-sm font-bold text-ink">
        {csv === 'done' ? t('payoutsApi_csvDone') : csv === 'failed' ? t('payoutsApi_csvFailed') : ''}
      </p>
      <div className="mt-2">
        {failed ? (
          <LoadFailed onRetry={() => void load()} />
        ) : rows === null ? (
          <div className="skeleton h-24 rounded-card" aria-hidden="true" />
        ) : rows.length === 0 ? (
          <EmptyState title={t('payoutsApi_empty')} />
        ) : (
          <>
            <p className="text-sm font-bold text-ink">
              {t('payoutsApi_total', { amount: formatPrice(total) })}
            </p>
            <ul className="mt-2 divide-y divide-line">
              {rows.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0">
                    <span id={`payout-${e.id}-shop`} data-user-content className="font-bold text-ink">
                      {e.shopName}
                    </span>
                    <span className="text-muted">
                      {' · '}
                      {t(`payoutsApi_kind_${e.kind}`)}
                      {e.orderCode ? ` · ${e.orderCode}` : ''} · {formatDate(e.createdAt, locale)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="font-bold tabular-nums text-ink">{formatPrice(e.amountPaise)}</span>
                    {filters.shop ? null : (
                      <button
                        type="button"
                        className={portalQuiet}
                        aria-describedby={`payout-${e.id}-shop`}
                        onClick={() => {
                          onlyShop({ id: e.shopId, name: e.shopName });
                        }}
                      >
                        {t('payoutsApi_onlyShop')}
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {next ? (
              <button type="button" className={`${portalQuiet} mt-3`} onClick={() => void load(next)}>
                {t('payoutsApi_more')}
              </button>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
