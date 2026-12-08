'use client';

import { Camera, ImagePlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import type { VehicleFace } from '@mechdost/shared/garage/vehicle-photo-codes';
import { track } from '@/lib/analytics';
import { checkPickedPhoto } from '@/lib/garage/vehicle-photo-api';
import type { VehicleKind } from '@/lib/garage/page-model';
import { VehicleThumb } from './g-thumb';

/**
 * "Add your photo" (founder 2026-12-08, design § 3.1): take a photo or choose one from the phone, see it in the bay's
 * 16:10 frame, say which way the vehicle points. Nothing is sent here: the add flow uploads it after "Park in bay",
 * the Vehicle picture sheet right away. The type and size are checked first (a wrong file says why at once); the phone
 * redraws the photo before upload, which drops EXIF and GPS.
 */
export function OwnPhotoPick({
  file,
  face,
  via,
  kind,
  onFile,
  onFace,
}: {
  file: File | null;
  face: VehicleFace;
  via: 'add' | 'picture_sheet';
  kind: VehicleKind;
  onFile: (f: File | null) => void;
  onFace: (f: VehicleFace) => void;
}) {
  const t = useTranslations('garage');
  const base = useId();
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const choose = useRef<HTMLInputElement>(null);
  const [chosenName, setChosenName] = useState('');
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const picked = (list: FileList | null) => {
    const f = list?.[0];
    if (!f) return;
    const ok = checkPickedPhoto(f);
    if (ok !== 'ok') {
      // Cleared first, so the same message is spoken again for a second wrong file.
      setError(null);
      window.setTimeout(() => {
        setError(t('g_photoBad'));
      }, 0);
      track('vehicle_photo_upload_failed', { code: ok });
      return;
    }
    setError(null);
    setChosenName(f.name.slice(0, 60));
    track('vehicle_photo_picked', { via });
    onFile(f);
  };

  const input = (capture: boolean) => (
    <input
      ref={capture ? undefined : choose}
      type="file"
      accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
      {...(capture ? { capture: 'environment' as const } : {})}
      aria-describedby={`${base}-tips ${base}-privacy${error ? ` ${base}-err` : ''}`}
      onChange={(e) => {
        picked(e.currentTarget.files);
        e.currentTarget.value = '';
      }}
    />
  );

  return (
    <div className="g-own-pick">
      <p id={`${base}-tips`} className="g-meta">
        {t('g_photoTips')}
      </p>
      {preview ? (
        <>
          <span role="img" aria-label={t('g_photoPreview')} className="block">
            <VehicleThumb slug={null} kind={kind} photosOn={false} ownSrc={preview} id={`${base}-pv`} />
          </span>
          <fieldset className="g-field">
            <legend>{t('g_photoFace')}</legend>
            <div className="g-opts">
              {(['left', 'right'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  className="g-opt g-press"
                  aria-pressed={face === f}
                  onClick={() => {
                    onFace(f);
                  }}
                >
                  {t(f === 'left' ? 'g_faceLeft' : 'g_faceRight')}
                </button>
              ))}
            </div>
          </fieldset>
        </>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <label className="g-btn g-btn-quiet g-press g-file flex-1">
          <Camera aria-hidden="true" className="size-4" />
          {t('g_photoTake')}
          {input(true)}
        </label>
        <label className="g-btn g-btn-quiet g-press g-file flex-1">
          <ImagePlus aria-hidden="true" className="size-4" />
          {t('g_photoChoose')}
          {input(false)}
        </label>
      </div>
      {preview ? (
        <button
          type="button"
          className="g-link-btn g-press justify-self-start"
          onClick={() => {
            onFile(null);
            // The button leaves with the photo: focus goes to "Choose from phone" (never to the page body).
            choose.current?.focus();
          }}
        >
          {t('g_photoRemove')}
        </button>
      ) : null}
      {error ? (
        <p id={`${base}-err`} role="alert" className="g-err">
          {error}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {file && chosenName ? t('g_photoChosen') : ''}
      </p>
      <p id={`${base}-privacy`} className="g-meta">
        {t('g_photoPrivacy')}
      </p>
    </div>
  );
}
