'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import {
  AdminOwnerPhotoListDto,
  VEHICLE_PHOTO_HIDE_REASONS,
  type AdminOwnerPhotoDto,
  type VehiclePhotoHideReason,
} from '@mechdost/shared/garage';
import { adminApi } from '@/lib/admin-api';
import { formatDate } from '@/lib/format';
import { photoSrc } from '@/lib/photo-src';
import { ApiListState } from './api-list-state';
import { EmptyState, StatusBadge, adminCard } from './admin-ui';
import { focusLater, garageErrorKey, usePagedList } from './admin-garage-shared';
import { portalPrimary, portalQuiet } from './portal-styles';

const busy = 'aria-disabled:cursor-wait aria-disabled:opacity-60';
const anyBody = { safeParse: (value: unknown) => ({ success: true as const, data: value }) };

/**
 * Admin → My Garage → Owner photos (founder 2026-12-08, spec 08): the newest owner vehicle photos first, with the
 * owner as a short pseudonymous reference, the vehicle type, the status and the cut-out outcome. One action per row:
 * Hide, with a reason code and an optional note; audited, and the owner is told in the bell. Hidden photos are listed
 * under their own filter and are never served to the owner again. Needs `garage:review`.
 */
export function AdminGaragePhotos({ onNotice }: { onNotice: (text: string) => void }) {
  const t = useTranslations('adminGarage');
  const [status, setStatus] = useState<'live' | 'hidden'>('live');
  const list = usePagedList('/admin/garage/owner-photos', AdminOwnerPhotoListDto, status);
  const [openId, setOpenId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  return (
    <section aria-labelledby="garage-photos-h" className="grid gap-3">
      <h3 id="garage-photos-h" className="sr-only">
        {t('tab_photos')}
      </h3>
      <div role="group" aria-label={t('filter_label')} className="flex flex-wrap gap-2">
        {(['live', 'hidden'] as const).map((k) => (
          <button
            key={k}
            type="button"
            data-track={`admin_garage_photos_${k}`}
            aria-pressed={status === k}
            onClick={() => {
              setOpenId(null);
              setStatus(k);
            }}
            className={`${portalQuiet} aria-pressed:border-accent-button aria-pressed:bg-accent-soft`}
          >
            {t(k === 'live' ? 'photos_filter_live' : 'photos_filter_hidden')}
          </button>
        ))}
      </div>
      <ApiListState
        loading={list.state === 'loading'}
        error={list.state === 'failed' ? list.code : null}
        count={list.items.length}
        empty={<EmptyState title={t(status === 'live' ? 'photos_empty' : 'photos_hidden_empty')} />}
        onRetry={() => void list.reload()}
      />
      <ul className="grid gap-3 tab:grid-cols-2">
        {list.items.map((p) => (
          <li key={p.id} className={adminCard}>
            <PhotoRow
              photo={p}
              open={openId === p.id}
              onOpen={() => {
                setOpenId(p.id);
              }}
              onClose={() => {
                setOpenId(null);
                focusLater(`photo-hide-${p.id}`);
              }}
              onHidden={() => {
                setOpenId(null);
                onNotice(t('photo_hidden_done'));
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

function PhotoRow({
  photo: p,
  open,
  onOpen,
  onClose,
  onHidden,
}: {
  photo: AdminOwnerPhotoDto;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onHidden: () => void;
}) {
  const t = useTranslations('adminGarage');
  const locale = useLocale();
  const date = formatDate(p.createdAt, locale);
  const type = t(
    p.vehicleType === '4W' ? 'photo_type_4W' : p.vehicleType === '3W' ? 'photo_type_3W' : 'photo_type_2W',
  );
  return (
    <>
      <div className="grid grid-cols-[120px_minmax(0,1fr)] items-start gap-3">
        <img
          src={photoSrc(p.thumbUrl)}
          alt={t('photo_alt', { type })}
          width={120}
          height={75}
          loading="lazy"
          decoding="async"
          className="aspect-[16/10] w-[120px] rounded-input bg-pill object-cover"
        />
        <div className="grid min-w-0 gap-1">
          <p className="font-bold text-ink">{t('photo_owner', { ref: p.ownerRef })}</p>
          <p className="text-sm text-muted">{type}</p>
          <div className="flex flex-wrap gap-2">
            <StatusBadge tone={p.status === 'hidden' ? 'danger' : 'muted'}>
              {t(`photo_status_${p.status}`)}
            </StatusBadge>
            {p.hideReason ? (
              <StatusBadge tone="warning">{t(`photo_reason_${p.hideReason}`)}</StatusBadge>
            ) : null}
          </div>
          <p className="text-xs text-muted">{t('photo_added_on', { date })}</p>
        </div>
      </div>
      {p.status !== 'hidden' && p.status !== 'deleted' ? (
        <div className="mt-3">
          <button
            id={`photo-hide-${p.id}`}
            type="button"
            data-track="admin_garage_photo_hide_open"
            data-disclosure-trigger={`photo-${p.id}`}
            aria-expanded={open}
            aria-controls={open ? `photo-panel-${p.id}` : undefined}
            onClick={onOpen}
            aria-label={t('photo_hide_sr', { date })}
            className={portalQuiet}
          >
            {t('photo_hide')}
          </button>
        </div>
      ) : null}
      {p.status === 'hidden' && p.hideClearedAt === null ? (
        <AllowNew photo={p} date={date} onDone={onHidden} />
      ) : null}
      {open ? <HideForm photo={p} id={`photo-panel-${p.id}`} onClose={onClose} onHidden={onHidden} /> : null}
    </>
  );
}

function HideForm({
  photo,
  id,
  onClose,
  onHidden,
}: {
  photo: AdminOwnerPhotoDto;
  id: string;
  onClose: () => void;
  onHidden: () => void;
}) {
  const t = useTranslations('adminGarage');
  const locale = useLocale();
  const [reason, setReason] = useState<VehiclePhotoHideReason | ''>('');
  const [note, setNote] = useState('');
  const [reasonError, setReasonError] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const first = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, []);

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (saving) return;
    if (reason === '') {
      setReasonError(true);
      first.current?.focus();
      return;
    }
    setSaving(true);
    setError('');
    const res = await adminApi(locale, `/admin/garage/owner-photos/${photo.id}/hide`, anyBody, {
      method: 'POST',
      body: { reason, note: note.trim() === '' ? null : note.trim(), version: photo.version },
    });
    setSaving(false);
    if (res.ok) onHidden();
    else setError(t(garageErrorKey(res.code) as 'err_generic'));
  };

  return (
    <form
      id={id}
      onSubmit={(e) => void submit(e)}
      noValidate
      aria-labelledby={`${id}-h`}
      className="mt-4 grid gap-4 rounded-card border border-line-card bg-pill/40 p-4"
    >
      <h4 id={`${id}-h`} className="font-heading text-base font-extrabold text-ink">
        {t('photo_hide_title')}
      </h4>
      <p className="text-sm text-muted">{t('photo_hide_note')}</p>
      <div>
        <label htmlFor={`${id}-reason`} className="text-sm font-bold text-ink">
          {t('photo_hide_reason')}
        </label>
        <select
          ref={first}
          id={`${id}-reason`}
          value={reason}
          required
          aria-invalid={reasonError ? true : undefined}
          aria-describedby={reasonError ? `${id}-reason-err` : undefined}
          onChange={(e) => {
            setReason(e.target.value as VehiclePhotoHideReason | '');
            setReasonError(false);
          }}
          className="mt-1 block min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-ink"
        >
          <option value="">{t('photo_hide_reason_pick')}</option>
          {VEHICLE_PHOTO_HIDE_REASONS.map((r) => (
            <option key={r} value={r}>
              {t(`photo_reason_${r}`)}
            </option>
          ))}
        </select>
        {reasonError ? (
          <p id={`${id}-reason-err`} className="mt-1 text-sm font-bold text-error">
            {t('photo_hide_reason_err')}
          </p>
        ) : null}
      </div>
      <div>
        <label htmlFor={`${id}-note`} className="text-sm font-bold text-ink">
          {t('photo_hide_note_label')}
        </label>
        <textarea
          id={`${id}-note`}
          value={note}
          maxLength={300}
          rows={2}
          onChange={(e) => {
            setNote(e.target.value);
          }}
          className="mt-1 block w-full rounded-input border border-input-border bg-surface px-3 py-2 text-ink"
        />
      </div>
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          data-track="admin_garage_photo_hide"
          aria-disabled={saving}
          className={`${portalPrimary} ${busy}`}
        >
          {saving ? t('saving') : t('photo_hide_save')}
        </button>
        <button
          type="button"
          data-panel-cancel={`photo-${photo.id}`}
          onClick={onClose}
          className={portalQuiet}
        >
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}

/**
 * A hidden photo blocks new uploads for its vehicle (security review 2026-12-08, `garage.own_photo_hidden_block_days`);
 * staff can lift the block early. One quiet button with its own note; compare-and-set on the photo's version.
 */
function AllowNew({ photo, date, onDone }: { photo: AdminOwnerPhotoDto; date: string; onDone: () => void }) {
  const t = useTranslations('adminGarage');
  const locale = useLocale();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const allow = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    const res = await adminApi(locale, `/admin/garage/owner-photos/${photo.id}/allow-new`, anyBody, {
      method: 'POST',
      body: { version: photo.version },
    });
    setSaving(false);
    if (res.ok) onDone();
    else setError(t(garageErrorKey(res.code) as 'err_generic'));
  };
  return (
    <div className="mt-3 grid gap-2">
      <p className="text-sm text-muted">{t('photo_block_note')}</p>
      <button
        type="button"
        data-track="admin_garage_photo_allow_new"
        aria-label={t('photo_allow_sr', { date })}
        aria-disabled={saving}
        onClick={() => void allow()}
        className={`${portalQuiet} ${busy} justify-self-start`}
      >
        {t('photo_allow')}
      </button>
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
