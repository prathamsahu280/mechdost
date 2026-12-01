'use client';

import { useTranslations } from 'next-intl';
import type { PostMediaView } from '@mechdost/shared/ustaad/dto/feed';
import { UstaadIcon } from '../shell/icons';
import { SignedImage } from './social-common';

/** At most this many photo tiles show; the rest are counted in the one sr-only line (keeps the sheet short at 320 px). */
const MAX_TILES = 4;

const tile = 'relative size-14 shrink-0 overflow-hidden rounded-xl bg-pill';
const chip =
  'inline-flex h-14 shrink-0 items-center gap-1.5 rounded-xl bg-pill px-3 text-[13px] font-bold text-muted';

/**
 * Read-only strip above the edit field (founder 2026-12-01: "how editing works for posts with images/voice/video"):
 * small previews of what is attached, so it is clear that only the words change. Inert (`aria-hidden`, no focus):
 * one sr-only line names the attachments, and one visible line says they stay as they are.
 */
export function EditMediaStrip({ media }: { media: readonly PostMediaView[] }) {
  const t = useTranslations('ustaad.feed');
  if (media.length === 0) return null;
  const photos = media.filter((m) => m.kind === 'image');
  const videos = media.filter((m) => m.kind === 'video');
  const voices = media.filter((m) => m.kind === 'audio');
  const docs = media.filter((m) => m.kind === 'document');
  const spoken = [
    photos.length ? t('editMediaPhotos', { count: photos.length }) : null,
    videos.length ? t('editMediaVideos', { count: videos.length }) : null,
    voices.length ? t('editMediaVoices', { count: voices.length }) : null,
    docs.length ? t('editMediaDocs', { count: docs.length }) : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <div className="grid gap-2">
      <div aria-hidden="true" inert className="flex gap-2 overflow-hidden">
        {photos.slice(0, MAX_TILES).map((m) => (
          <div key={m.mediaId} className={tile}>
            <SignedImage mediaId={m.mediaId} alt="" width={m.width} height={m.height} fill sizes="56px" />
          </div>
        ))}
        {videos.length > 0 ? (
          <span className={chip}>
            <UstaadIcon name="play" size={18} />
            {t('editMediaVideoChip')}
          </span>
        ) : null}
        {voices.map((m) => (
          <span key={m.mediaId} className={chip}>
            <UstaadIcon name="mic" size={18} />
            {m.durationMs !== null
              ? t('editMediaSeconds', { seconds: Math.round(m.durationMs / 1000) })
              : null}
          </span>
        ))}
        {docs.length > 0 ? (
          <span className={chip}>
            <UstaadIcon name="doc" size={18} />
            {t('editMediaDocChip')}
          </span>
        ) : null}
      </div>
      <p className="sr-only">{spoken}</p>
      <p className="text-[14px] text-muted">{t('editMediaKept')}</p>
    </div>
  );
}
