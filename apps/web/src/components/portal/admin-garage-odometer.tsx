'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import {
  AdminGarageDecided,
  AdminOdometerPage,
  type AdminOdometerReadingDto,
  type OdometerReviewDecision,
  type OdometerReviewReason,
} from '@mechdost/shared/garage';
import { adminApi } from '@/lib/admin-api';
import { formatDate } from '@/lib/format';
import { ApiListState } from './api-list-state';
import { EmptyState, StatusBadge, adminCard } from './admin-ui';
import { focusLater, garageErrorKey, ReasonSelect, usePagedList } from './admin-garage-shared';
import { portalPrimary, portalQuiet } from './portal-styles';

const busy = 'aria-disabled:cursor-wait aria-disabled:opacity-60';
const km = (n: number) => n.toLocaleString('en-IN');

/**
 * Admin → My Garage → Odometer (spec 08, 2026-11-29): workshop readings far above the vehicle's trend are stored but
 * not trusted until staff decide. Each row shows the reading with its context (the previous trusted reading and the
 * distance of the 30 days before) so the jump can be judged; Review opens the decision in place: count it, or remove
 * it, with a reason code.
 */
export function AdminGarageOdometer({ onNotice }: { onNotice: (text: string) => void }) {
  const t = useTranslations('adminGarage');
  const [status, setStatus] = useState<'open' | 'resolved'>('open');
  const list = usePagedList('/admin/garage/odometer-reviews', AdminOdometerPage, status);
  const [openId, setOpenId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  return (
    <section aria-labelledby="garage-odo-h" className="space-y-3">
      <h3 id="garage-odo-h" className="sr-only">
        {t('tab_odometer')}
      </h3>
      <div role="group" aria-label={t('filter_label')} className="flex flex-wrap gap-2">
        {(['open', 'resolved'] as const).map((k) => (
          <button
            key={k}
            type="button"
            data-track={`admin_garage_odometer_${k}`}
            aria-pressed={status === k}
            onClick={() => {
              setOpenId(null);
              setStatus(k);
            }}
            className={`${portalQuiet} aria-pressed:border-accent-button aria-pressed:bg-accent-soft`}
          >
            {t(k === 'open' ? 'filter_open' : 'filter_resolved')}
          </button>
        ))}
      </div>
      <ApiListState
        loading={list.state === 'loading'}
        error={list.state === 'failed' ? list.code : null}
        count={list.items.length}
        empty={<EmptyState title={t(status === 'open' ? 'odo_empty' : 'odo_resolved_empty')} />}
        onRetry={() => void list.reload()}
      />
      <ul className="space-y-3">
        {list.items.map((r) => (
          <li key={r.id} className={adminCard}>
            <ReadingRow
              reading={r}
              open={openId === r.id}
              onOpen={() => {
                setOpenId(r.id);
              }}
              onClose={() => {
                setOpenId(null);
                focusLater(`odo-open-${r.id}`);
              }}
              onDecided={() => {
                setOpenId(null);
                onNotice(t('odo_decided'));
                void list.reload();
              }}
            />
          </li>
        ))}
      </ul>
      {list.hasMore ? (
        <button
          type="button"
          aria-disabled={loadingMore}
          className={`${portalQuiet} ${busy}`}
          onClick={() => {
            if (loadingMore) return;
            setLoadingMore(true);
            void list.more().finally(() => {
              setLoadingMore(false);
            });
          }}
        >
          {t('more')}
        </button>
      ) : null}
    </section>
  );
}

function ReadingRow({
  reading: r,
  open,
  onOpen,
  onClose,
  onDecided,
}: {
  reading: AdminOdometerReadingDto;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onDecided: () => void;
}) {
  const t = useTranslations('adminGarage');
  const locale = useLocale();
  const vehicle = r.vehicle.registrationLast4
    ? t('vehicle_line', { name: r.vehicle.name, last4: r.vehicle.registrationLast4 })
    : t('vehicle_noplate', { name: r.vehicle.name });
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-ink">
            {t('odo_line', { km: km(r.km), date: formatDate(r.readOn, locale) })}
          </p>
          <p className="mt-1 text-sm text-muted [overflow-wrap:anywhere]">{vehicle}</p>
          {r.workshop && r.requestCode ? (
            <p className="text-sm text-muted [overflow-wrap:anywhere]">
              {t('odo_by', { name: r.workshop.name, code: r.requestCode })}
            </p>
          ) : null}
        </div>
        {r.decision ? (
          <StatusBadge tone={r.decision === 'void' ? 'danger' : 'success'}>
            {t(r.decision === 'void' ? 'odo_voided' : 'odo_confirmed')}
          </StatusBadge>
        ) : null}
      </div>
      <p className="mt-2 text-sm text-ink">
        {r.previousKm !== null && r.previousOn
          ? t('odo_prev', { km: km(r.previousKm), date: formatDate(r.previousOn, locale) })
          : t('odo_prev_none')}
      </p>
      <p className="text-sm text-ink">{t('odo_pace', { km: km(r.paceKmPer30Days) })}</p>
      {r.decision === null ? (
        <div className="mt-3">
          <button
            id={`odo-open-${r.id}`}
            type="button"
            data-track="admin_garage_odometer_review"
            data-disclosure-trigger={`odo-${r.id}`}
            aria-expanded={open}
            aria-controls={open ? `odo-panel-${r.id}` : undefined}
            onClick={onOpen}
            className={portalPrimary}
          >
            {t('odo_review')}
            <span className="sr-only"> {t('odo_review_sr', { km: km(r.km) })}</span>
          </button>
        </div>
      ) : null}
      {open ? (
        <ReadingDecision reading={r} id={`odo-panel-${r.id}`} onClose={onClose} onDecided={onDecided} />
      ) : null}
    </>
  );
}

function ReadingDecision({
  reading,
  id,
  onClose,
  onDecided,
}: {
  reading: AdminOdometerReadingDto;
  id: string;
  onClose: () => void;
  onDecided: () => void;
}) {
  const t = useTranslations('adminGarage');
  const locale = useLocale();
  const [decision, setDecision] = useState<OdometerReviewDecision>('confirm');
  const [reason, setReason] = useState<OdometerReviewReason | ''>('');
  const [reasonError, setReasonError] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, []);

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (saving) return;
    if (reason === '') {
      setReasonError(true);
      return;
    }
    setSaving(true);
    setError('');
    const res = await adminApi(locale, `/admin/garage/odometer-reviews/${reading.id}`, AdminGarageDecided, {
      method: 'POST',
      body: { decision, reason },
    });
    setSaving(false);
    if (res.ok) onDecided();
    else setError(t(garageErrorKey(res.code) as 'err_generic'));
  };

  return (
    <form
      id={id}
      onSubmit={(e) => void submit(e)}
      aria-label={t('odo_decision_title')}
      className="mt-4 space-y-4 rounded-card border border-line-card bg-pill/40 p-4"
    >
      <h4 className="font-heading text-base font-extrabold text-ink">{t('odo_decision_title')}</h4>
      <fieldset className="space-y-1">
        <legend className="text-sm font-bold text-ink">{t('action_legend')}</legend>
        {(['confirm', 'void'] as const).map((d, i) => (
          <label key={d} className="flex min-h-11 items-center gap-2 text-sm text-ink">
            <input
              ref={i === 0 ? first : undefined}
              type="radio"
              name={`${id}-decision`}
              value={d}
              checked={decision === d}
              onChange={() => {
                setDecision(d);
              }}
              className="size-6 shrink-0 accent-[var(--color-accent-button)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            />
            {t(d === 'confirm' ? 'odo_confirm' : 'odo_void')}
          </label>
        ))}
      </fieldset>
      <ReasonSelect
        id={`${id}-reason`}
        value={reason}
        error={reasonError}
        onChange={(v) => {
          setReason(v);
          setReasonError(false);
        }}
      />
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          data-track="admin_garage_odometer_save"
          aria-disabled={saving}
          className={`${portalPrimary} ${busy}`}
        >
          {saving ? t('saving') : t('save_decision')}
        </button>
        <button
          type="button"
          data-panel-cancel={`odo-${reading.id}`}
          onClick={onClose}
          className={portalQuiet}
        >
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}
