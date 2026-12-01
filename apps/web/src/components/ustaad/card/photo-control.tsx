'use client';

import { Camera, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import type { MemberView } from '@mechdost/shared/ustaad/dto/members';
import { PHOTO_SIDE, photoErrorKey, squareCrop, ZOOM_MAX, ZOOM_MIN } from '@/lib/ustaad/avatar';
import { ustaadClient } from '@/lib/ustaad/client';
import { UploadProgress } from '../media/upload-progress';
import { Avatar } from '../feed/social-common';
import { btnBase, btnFillPrimary, btnOutline, panel, sectionH } from './styles';

/** Size of the on-screen crop preview in CSS pixels (drawn at twice that for sharp screens). */
const PREVIEW = 224;

type Phase = 'idle' | 'cropping' | 'uploading' | 'saving';

/**
 * The optional profile photo (decision 2026-12-01, founder: "completely optional"): pick (camera or gallery), see a
 * square preview, zoom, save. The picture is cut and encoded again on the phone, so the file carries no EXIF and is
 * 480 px square; it then goes through the normal upload pipeline (quarantine, safety pass) and is only set when it
 * was cleared. Change and Remove when one is set. Nothing is required: skipping this changes nothing.
 */
export function PhotoControl({
  member,
  onChange,
}: {
  member: MemberView;
  onChange: (next: MemberView) => void;
}) {
  const t = useTranslations('ustaad.card');
  const locale = useLocale();
  const inputId = useId();
  const zoomId = useId();
  const input = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bitmap = useRef<ImageBitmap | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [zoom, setZoom] = useState(ZOOM_MIN);
  const [pct, setPct] = useState(0);
  const [note, setNote] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const hasPhoto = Boolean(member.photoMediaId);

  // Redraw the square preview whenever the picture or the zoom changes.
  useEffect(() => {
    const bmp = bitmap.current;
    const el = canvas.current;
    if (phase !== 'cropping' || !bmp || !el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const c = squareCrop(bmp.width, bmp.height, zoom);
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.drawImage(bmp, c.sx, c.sy, c.side, c.side, 0, 0, el.width, el.height);
  }, [phase, zoom]);

  useEffect(
    () => () => {
      bitmap.current?.close();
    },
    [],
  );

  function reset() {
    bitmap.current?.close();
    bitmap.current = null;
    setPhase('idle');
    setZoom(ZOOM_MIN);
    setPct(0);
    if (input.current) input.current.value = '';
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setNote(null);
    try {
      bitmap.current?.close();
      bitmap.current = await createImageBitmap(file, { imageOrientation: 'from-image' });
      setZoom(ZOOM_MIN);
      setPhase('cropping');
    } catch {
      reset();
      setNote({ tone: 'error', text: t('photoErrRead') });
    }
  }

  /** The chosen square at 480 px, drawn fresh so no EXIF or location data is carried over. */
  async function encode(): Promise<{ blob: Blob; mime: 'image/webp' | 'image/jpeg' } | null> {
    const bmp = bitmap.current;
    if (!bmp) return null;
    const out = document.createElement('canvas');
    out.width = PHOTO_SIDE;
    out.height = PHOTO_SIDE;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    const c = squareCrop(bmp.width, bmp.height, zoom);
    ctx.drawImage(bmp, c.sx, c.sy, c.side, c.side, 0, 0, PHOTO_SIDE, PHOTO_SIDE);
    const make = (type: string, q: number) =>
      new Promise<Blob | null>((resolve) => {
        out.toBlob(resolve, type, q);
      });
    const webp = await make('image/webp', 0.82);
    if (webp?.type === 'image/webp') return { blob: webp, mime: 'image/webp' };
    const jpeg = await make('image/jpeg', 0.85);
    return jpeg ? { blob: jpeg, mime: 'image/jpeg' } : null;
  }

  async function save() {
    setNote(null);
    setPhase('uploading');
    setPct(0);
    const img = await encode();
    if (!img) {
      reset();
      setNote({ tone: 'error', text: t('photoErrRead') });
      return;
    }
    const up = await (
      await ustaadClient(locale)
    ).upload(img.blob, { kind: 'image', mime: img.mime, width: PHOTO_SIDE, height: PHOTO_SIDE }, setPct);
    if (!up.ok) {
      setPhase('cropping');
      setNote({ tone: 'error', text: t(photoErrorKey(up.code)) });
      return;
    }
    setPhase('saving');
    const api = await import('@/lib/ustaad/identity-api');
    const res = await api.setMyPhoto(locale, up.data.mediaId);
    if (!res.ok) {
      setPhase('cropping');
      setNote({ tone: 'error', text: t(photoErrorKey(res.code)) });
      return;
    }
    reset();
    onChange(res.data);
    setNote({ tone: 'ok', text: t('photoSaved') });
  }

  async function remove() {
    setNote(null);
    setPhase('saving');
    const api = await import('@/lib/ustaad/identity-api');
    const res = await api.clearMyPhoto(locale);
    setPhase('idle');
    if (!res.ok) {
      setNote({ tone: 'error', text: t(photoErrorKey(res.code)) });
      return;
    }
    onChange(res.data);
    setNote({ tone: 'ok', text: t('photoRemoved') });
  }

  const busy = phase === 'uploading' || phase === 'saving';
  return (
    <section aria-labelledby={`${inputId}-h`} className={`${panel} grid gap-4`}>
      <div className="grid gap-1">
        <h2 id={`${inputId}-h`} className={sectionH}>
          {t('photoTitle')}
        </h2>
        <p className="text-sm text-muted">{t('photoHelp')}</p>
      </div>

      {phase === 'cropping' || busy ? (
        <div className="grid justify-items-start gap-3">
          <canvas
            ref={canvas}
            width={PREVIEW * 2}
            height={PREVIEW * 2}
            role="img"
            aria-label={t('photoPreviewAlt')}
            style={{ width: PREVIEW, height: PREVIEW }}
            className="rounded-full border border-line-card bg-pill"
          />
          <div className="grid w-full max-w-xs gap-1">
            <label htmlFor={zoomId} className="text-sm font-bold text-ink">
              {t('photoZoom')}
            </label>
            <input
              id={zoomId}
              type="range"
              min={ZOOM_MIN}
              max={ZOOM_MAX}
              step={0.05}
              value={zoom}
              disabled={busy}
              onChange={(e) => {
                setZoom(Number(e.target.value));
              }}
              className="min-h-12 w-full accent-accent-button"
            />
            <p className="text-xs text-muted">{t('photoCropHelp')}</p>
          </div>
          {phase === 'uploading' ? <UploadProgress pct={pct} /> : null}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void save()}
              className={`${btnBase} ${btnFillPrimary} disabled:opacity-60`}
              data-track="ustaad_profile_photo_save"
            >
              {t('photoUse')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={reset}
              className={`${btnBase} ${btnOutline}`}
              data-track="ustaad_profile_photo_cancel"
            >
              {t('photoCancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          <Avatar
            name={member.displayName}
            id={member.id}
            size={72}
            photoMediaId={member.photoMediaId ?? null}
          />
          <div className="flex flex-wrap gap-3">
            <label
              htmlFor={inputId}
              className={`${btnBase} ${hasPhoto ? btnOutline : btnFillPrimary} cursor-pointer focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus`}
            >
              <Camera aria-hidden="true" className="size-5" />
              {hasPhoto ? t('photoChange') : t('photoAdd')}
              <input
                ref={input}
                id={inputId}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                className="sr-only"
                data-track="ustaad_profile_photo_pick"
                onChange={(e) => void pick(e.target.files?.[0])}
              />
            </label>
            {hasPhoto ? (
              <button
                type="button"
                onClick={() => void remove()}
                className={`${btnBase} ${btnOutline}`}
                data-track="ustaad_profile_photo_remove"
              >
                <Trash2 aria-hidden="true" className="size-5" />
                {t('photoRemove')}
              </button>
            ) : null}
          </div>
        </div>
      )}

      <p
        role={note?.tone === 'error' ? 'alert' : 'status'}
        className={`min-h-5 text-sm font-bold ${note?.tone === 'error' ? 'text-error' : 'text-success'}`}
      >
        {note?.text ?? ''}
      </p>
    </section>
  );
}
