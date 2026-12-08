'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import {
  pictureShown,
  type PictureSource,
  type VehicleFace,
} from '@mechdost/shared/garage/vehicle-photo-codes';
import { photoFor } from '@/content/vehicle-photos';
import { track } from '@/lib/analytics';
import { paintFor, vehicleKind } from '@/lib/garage/page-model';
import type { GarageVehicleDto } from '@/lib/garage/types';
import {
  deleteVehiclePhoto,
  photoUrl,
  setVehiclePicture,
  uploadVehiclePhoto,
} from '@/lib/garage/vehicle-photo-api';
import { VehicleArt } from './g-art';
import { GSheet } from './g-sheet';
import { OwnPhotoPick } from './g-own-photo';
import type { Notice } from './g-sheets';

const LIVE = new Set(['framed', 'pending_cutout', 'cutout', 'cutout_failed']);

/**
 * Vehicle picture (founder 2026-12-08, design § 4.7): one sheet per vehicle. A radio list with thumbnails — best
 * available, my photo with the background removed (once a cut-out exists), my photo, the catalogue picture (when the
 * model has one), the drawing — saved with the vehicle's version (409 when it changed elsewhere). Below it: add or
 * replace the photo (a second screen in the same sheet, never a second sheet) and delete it after a confirmation.
 */
export function PictureSheet({
  vehicle,
  photosOn,
  onClose,
  onDone,
}: {
  vehicle: GarageVehicleDto;
  photosOn: boolean;
  onClose: () => void;
  onDone: (n: Notice) => void;
}) {
  const t = useTranslations('garage');
  const locale = useLocale();
  const base = useId();
  const own = vehicle.ownPhoto && LIVE.has(vehicle.ownPhoto.status) ? vehicle.ownPhoto : null;
  const catalogue = photoFor(vehicle, photosOn);
  const [source, setSource] = useState<PictureSource>(vehicle.pictureSource ?? 'auto');
  const [mode, setMode] = useState<'choose' | 'upload' | 'delete'>(own ? 'choose' : 'upload');
  const [file, setFile] = useState<File | null>(null);
  const [face, setFace] = useState<VehicleFace>(own?.face ?? 'left');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kind = vehicleKind(vehicle);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  // The three screens share one dialog: focus moves to the new screen's heading (never left on a removed button).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.focus();
  }, [mode]);

  const options: PictureSource[] = [
    'auto',
    ...(own?.status === 'cutout' && own.cutoutUrl ? (['own_cutout'] as const) : []),
    ...(own ? (['own_full'] as const) : []),
    ...(catalogue ? (['catalogue'] as const) : []),
    'drawing',
  ];
  const autoShows = pictureShown({ source: 'auto', own, hasCatalogue: catalogue !== null });
  const thumbOf = (k: PictureSource): string | null => {
    const shows = k === 'auto' ? autoShows : k;
    if (shows === 'own_cutout') return own?.cutoutUrl ? photoUrl(own.cutoutUrl) : null;
    if (shows === 'own_full') return own ? photoUrl(own.thumbUrl) : null;
    if (shows === 'catalogue') return catalogue ? `/vehicles/${catalogue.slug}-160.webp` : null;
    return null;
  };

  async function save() {
    if (busy) return;
    if (source === (vehicle.pictureSource ?? 'auto')) {
      onClose();
      return;
    }
    setBusy(true);
    setError(null);
    const r = await setVehiclePicture(locale, vehicle.id, source, vehicle.version);
    setBusy(false);
    if (!r.ok) {
      setError(r.stale ? t('g_picStale') : t('g_picFail'));
      return;
    }
    track('vehicle_picture_set', { source });
    onDone({ text: t('g_picSaved'), confetti: false });
  }

  async function upload() {
    if (busy || !file) return;
    setBusy(true);
    setError(null);
    const r = await uploadVehiclePhoto(locale, vehicle.id, file, face);
    setBusy(false);
    if (!r.ok) {
      track('vehicle_photo_upload_failed', { code: r.code });
      setError(
        r.code === 'rate_limited'
          ? t('g_photoLimit')
          : r.code === 'type'
            ? t('g_photoUnreadable')
            : r.code === 'blocked'
              ? t('g_photoBlocked')
              : r.code === 'busy'
                ? t('g_photoBusy')
                : t('g_picFail'),
      );
      return;
    }
    onDone({ text: t('g_picAdded'), confetti: false });
  }

  async function remove() {
    if (busy || !own) return;
    setBusy(true);
    setError(null);
    const r = await deleteVehiclePhoto(locale, vehicle.id, own.version);
    setBusy(false);
    if (!r.ok) {
      setError(r.stale ? t('g_picStale') : t('g_picFail'));
      return;
    }
    onDone({ text: t('g_picDeleted'), confetti: false });
  }

  const err = error ? (
    <p role="alert" className="g-err">
      {error}
    </p>
  ) : null;

  if (mode === 'upload')
    return (
      <GSheet titleId={`${base}-t`} onClose={onClose}>
        <h3 id={`${base}-t`} ref={heading} tabIndex={-1}>
          {own ? t('g_picReplace') : t('g_photoTitle')}
        </h3>
        <OwnPhotoPick
          file={file}
          face={face}
          via="picture_sheet"
          kind={kind}
          onFile={setFile}
          onFace={setFace}
        />
        {err}
        <p role="status" className={busy ? 'g-meta' : 'sr-only'}>
          {busy ? t('g_photoUploading') : ''}
        </p>
        <button
          type="button"
          className="g-btn g-btn-go g-press aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
          aria-disabled={!file || busy ? true : undefined}
          onClick={() => void upload()}
        >
          {t('g_picAdd')}
        </button>
        <button
          type="button"
          data-panel-cancel="garage-picture"
          className="g-btn g-btn-quiet g-press"
          onClick={() => {
            if (own) setMode('choose');
            else onClose();
          }}
        >
          {own ? t('g_backBtn') : t('cancel')}
        </button>
      </GSheet>
    );

  if (mode === 'delete')
    return (
      <GSheet titleId={`${base}-t`} onClose={onClose}>
        <h3 id={`${base}-t`} ref={heading} tabIndex={-1}>
          {t('g_picDeleteAsk')}
        </h3>
        {err}
        <button
          type="button"
          className="g-btn g-btn-go g-press aria-disabled:cursor-wait aria-disabled:opacity-60"
          aria-disabled={busy ? true : undefined}
          onClick={() => void remove()}
        >
          {t('g_picDeleteYes')}
        </button>
        <button
          type="button"
          data-panel-cancel="garage-picture-delete"
          className="g-btn g-btn-quiet g-press"
          onClick={() => {
            setMode('choose');
          }}
        >
          {t('g_picKeep')}
        </button>
      </GSheet>
    );

  return (
    <GSheet titleId={`${base}-t`} onClose={onClose}>
      <h3 id={`${base}-t`} ref={heading} tabIndex={-1}>
        {t('g_picTitle')}
      </h3>
      <fieldset className="g-field">
        <legend>{t('g_picLegend')}</legend>
        <div className="g-pics">
          {options.map((k) => {
            const src = thumbOf(k);
            return (
              <label key={k} className="g-pic g-press relative">
                <input
                  type="radio"
                  data-autofocus={source === k ? '' : undefined}
                  name={`${base}-src`}
                  value={k}
                  checked={source === k}
                  onChange={() => {
                    setSource(k);
                  }}
                />
                <span className="g-thumb" data-art={src ? undefined : ''} data-own={src ? '' : undefined}>
                  {src ? (
                    <img src={src} alt="" width={160} height={100} loading="lazy" decoding="async" />
                  ) : (
                    <VehicleArt
                      kind={kind}
                      paint={paintFor(vehicle.id, vehicle.colour)}
                      id={`${base}-${k}`}
                    />
                  )}
                </span>
                <span>
                  {t(`g_pic_${k}`)}
                  {k === 'own_full' && own?.status === 'pending_cutout' ? (
                    <span className="g-meta block">{t('g_picPending')}</span>
                  ) : null}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {err}
      <button
        type="button"
        className="g-btn g-btn-go g-press aria-disabled:cursor-wait aria-disabled:opacity-60"
        aria-disabled={busy ? true : undefined}
        onClick={() => void save()}
      >
        {t('g_picSave')}
      </button>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-disclosure-trigger="garage-picture"
          className="g-btn g-btn-quiet g-press flex-1"
          onClick={() => {
            setMode('upload');
          }}
        >
          {own ? t('g_picReplace') : t('g_picAdd')}
        </button>
        {own ? (
          <button
            type="button"
            data-disclosure-trigger="garage-picture-delete"
            className="g-btn g-btn-quiet g-press flex-1"
            onClick={() => {
              setMode('delete');
            }}
          >
            {t('g_picDelete')}
          </button>
        ) : null}
      </div>
    </GSheet>
  );
}
