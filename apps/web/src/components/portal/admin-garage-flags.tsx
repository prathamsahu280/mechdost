'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import {
  AdminFlagPage,
  AdminGarageDecided,
  type AdminFlagDto,
  type FlagAction,
  type OdometerReviewReason,
} from '@mechdost/shared/garage';
import { adminApi } from '@/lib/admin-api';
import { formatDate } from '@/lib/format';
import { ApiListState } from './api-list-state';
import { EmptyState, StatusBadge, adminCard } from './admin-ui';
import { focusLater, garageErrorKey, ReasonSelect, usePagedList } from './admin-garage-shared';
import { portalPrimary, portalQuiet } from './portal-styles';

/** Keeps a focused button focusable while busy (a disabled button drops focus). */
const busy = 'aria-disabled:cursor-wait aria-disabled:opacity-60';

/**
 * Admin → My Garage → Owner flags (spec 08, 2026-11-29): the queue of owners' flags on workshop entries. Each row says
 * what was flagged (part, reading or job), by which workshop, for which vehicle (make, model, last four of the plate)
 * and why. One primary action per row: Review, which opens the decision panel in place (keep the entry, or remove it,
 * with a reason code). The owner is told the outcome, and the workshop when an entry of theirs was removed.
 */
export function AdminGarageFlags({ onNotice }: { onNotice: (text: string) => void }) {
  const t = useTranslations('adminGarage');
  const [status, setStatus] = useState<'open' | 'resolved'>('open');
  const list = usePagedList('/admin/garage/flags', AdminFlagPage, status);
  const [openId, setOpenId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  return (
    <section aria-labelledby="garage-flags-h" className="space-y-3">
      <h3 id="garage-flags-h" className="sr-only">
        {t('tab_flags')}
      </h3>
      <div role="group" aria-label={t('filter_label')} className="flex flex-wrap gap-2">
        {(['open', 'resolved'] as const).map((k) => (
          <button
            key={k}
            type="button"
            data-track={`admin_garage_flags_${k}`}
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
        empty={<EmptyState title={t(status === 'open' ? 'flags_empty' : 'flags_resolved_empty')} />}
        onRetry={() => void list.reload()}
      />
      <ul className="space-y-3">
        {list.items.map((f) => (
          <li key={f.id} className={adminCard}>
            <FlagRow
              flag={f}
              open={openId === f.id}
              onOpen={() => {
                setOpenId(f.id);
              }}
              onClose={() => {
                setOpenId(null);
                focusLater(`flag-open-${f.id}`);
              }}
              onDecided={() => {
                setOpenId(null);
                onNotice(t('decided'));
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

function entryText(f: AdminFlagDto, locale: string, t: ReturnType<typeof useTranslations<'adminGarage'>>) {
  const on = f.entry.on ? formatDate(f.entry.on, locale) : '';
  if (f.target === 'part_check')
    return t('entry_part', {
      part: (locale === 'hi' ? f.entry.partNameHi : f.entry.partNameEn) ?? f.entry.partCode ?? '',
      date: on,
    });
  if (f.target === 'odometer')
    return t('entry_odometer', { km: (f.entry.km ?? 0).toLocaleString('en-IN'), date: on });
  return t('entry_job', { code: f.entry.requestCode ?? '' });
}

function FlagRow({
  flag: f,
  open,
  onOpen,
  onClose,
  onDecided,
}: {
  flag: AdminFlagDto;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onDecided: () => void;
}) {
  const t = useTranslations('adminGarage');
  const locale = useLocale();
  const entry = entryText(f, locale, t);
  const vehicle = f.vehicle.registrationLast4
    ? t('vehicle_line', { name: f.vehicle.name, last4: f.vehicle.registrationLast4 })
    : t('vehicle_noplate', { name: f.vehicle.name });
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-ink [overflow-wrap:anywhere]">{entry}</p>
          <p className="mt-1 text-sm text-muted [overflow-wrap:anywhere]">{vehicle}</p>
          {f.workshop ? (
            <p className="text-sm text-muted [overflow-wrap:anywhere]">
              {t('by_workshop', { name: f.workshop.name })}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusBadge tone="muted">{t(`flag_target_${f.target}`)}</StatusBadge>
          <StatusBadge tone="warning">{t(`flag_reason_${f.reason}`)}</StatusBadge>
          {f.resolution ? (
            <StatusBadge tone={f.resolution === 'voided' ? 'danger' : 'success'}>
              {t(`resolution_${f.resolution}`)}
            </StatusBadge>
          ) : null}
        </div>
      </div>
      {f.note ? (
        <p className="mt-2 text-sm text-ink [overflow-wrap:anywhere]">
          <span className="font-bold">{t('owner_note')}: </span>
          {f.note}
        </p>
      ) : null}
      <p className="mt-1 text-xs text-muted">{t('flagged_on', { date: formatDate(f.createdAt, locale) })}</p>
      {f.status === 'open' ? (
        <div className="mt-3">
          <button
            id={`flag-open-${f.id}`}
            type="button"
            data-track="admin_garage_flag_review"
            data-disclosure-trigger={`flag-${f.id}`}
            aria-expanded={open}
            aria-controls={open ? `flag-panel-${f.id}` : undefined}
            onClick={onOpen}
            className={portalPrimary}
          >
            {t('review')}
            <span className="sr-only"> {t('review_sr', { entry })}</span>
          </button>
        </div>
      ) : null}
      {open ? (
        <FlagDecision flag={f} id={`flag-panel-${f.id}`} onClose={onClose} onDecided={onDecided} />
      ) : null}
    </>
  );
}

function FlagDecision({
  flag,
  id,
  onClose,
  onDecided,
}: {
  flag: AdminFlagDto;
  id: string;
  onClose: () => void;
  onDecided: () => void;
}) {
  const t = useTranslations('adminGarage');
  const locale = useLocale();
  const [action, setAction] = useState<FlagAction>('keep');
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
    const res = await adminApi(locale, `/admin/garage/flags/${flag.id}/resolve`, AdminGarageDecided, {
      method: 'POST',
      body: { action, reason, expectedVersion: flag.version },
    });
    setSaving(false);
    if (res.ok) onDecided();
    else setError(t(garageErrorKey(res.code) as 'err_generic'));
  };

  return (
    <form
      id={id}
      onSubmit={(e) => void submit(e)}
      aria-label={t('decision_title')}
      className="mt-4 space-y-4 rounded-card border border-line-card bg-pill/40 p-4"
    >
      <h4 className="font-heading text-base font-extrabold text-ink">{t('decision_title')}</h4>
      <fieldset className="space-y-1">
        <legend className="text-sm font-bold text-ink">{t('action_legend')}</legend>
        {(flag.canVoid ? (['keep', 'void'] as const) : (['keep'] as const)).map((a, i) => (
          <label key={a} className="flex min-h-11 items-center gap-2 text-sm text-ink">
            <input
              ref={i === 0 ? first : undefined}
              type="radio"
              name={`${id}-action`}
              value={a}
              checked={action === a}
              onChange={() => {
                setAction(a);
              }}
              className="size-6 shrink-0 accent-[var(--color-accent-button)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            />
            {t(a === 'keep' ? 'action_keep' : 'action_void')}
          </label>
        ))}
      </fieldset>
      {action === 'void' ? <p className="text-sm text-muted">{t('void_note')}</p> : null}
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
          data-track="admin_garage_flag_save"
          aria-disabled={saving}
          className={`${portalPrimary} ${busy}`}
        >
          {saving ? t('saving') : t('save_decision')}
        </button>
        <button type="button" data-panel-cancel={`flag-${flag.id}`} onClick={onClose} className={portalQuiet}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}
