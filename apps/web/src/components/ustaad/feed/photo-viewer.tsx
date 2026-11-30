'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { PostMediaView } from '@mechdost/shared/ustaad/dto/feed';
import { isSwipeDownClose, nextPhotoIndex } from '@/lib/ustaad/photo-viewer';
import { UstaadIcon } from '../shell/icons';
import { SignedImage } from './social-common';

/**
 * Full-screen photos of one post (founder video 2026-11-30: tapping a photo did nothing). A native modal `<dialog>`:
 * focus stays inside and goes back to the photo that opened it; closes by the X, Escape, the phone's Back button (one
 * history entry while open) and a swipe down. Photos swipe sideways (scroll-snap) or move with the arrow buttons and
 * the arrow keys; each photo fits the screen (no crop) and the browser's own pinch zoom works on it.
 */
export function PhotoViewer({
  media,
  start,
  onClose,
}: {
  media: readonly PostMediaView[];
  start: number;
  onClose: () => void;
}) {
  const t = useTranslations('ustaad.feed');
  const dialog = useRef<HTMLDialogElement>(null);
  const strip = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(start);
  const [said, setSaid] = useState('');
  const down = useRef<{ x: number; y: number } | null>(null);
  const pushed = useRef(false);
  const closing = useRef(false);
  const total = media.length;

  // Close: through history when Back is what will run it, so the history entry is not left behind.
  const requestClose = () => {
    if (closing.current) return;
    closing.current = true;
    if (pushed.current) {
      pushed.current = false;
      history.back();
    } else onClose();
  };

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!d.open) d.showModal();
    const el = strip.current?.children[start] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest', inline: 'start' });
    history.pushState({ ustaadPhoto: true }, '');
    pushed.current = true;
    const onPop = () => {
      pushed.current = false;
      onClose();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
    };
    // Opened once per mount; `start` and `onClose` are fixed for the life of the viewer.
  }, []);

  const go = (step: number) => {
    const next = nextPhotoIndex(index, step, total);
    if (next === index) return;
    (strip.current?.children[next] as HTMLElement | undefined)?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'start',
    });
    setIndex(next);
    setSaid(t('photoOf', { n: next + 1, total }));
  };

  return (
    <dialog
      ref={dialog}
      aria-label={t('photoViewer')}
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(1);
        else if (e.key === 'ArrowLeft') go(-1);
      }}
      onPointerDown={(e) => {
        down.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        const from = down.current;
        down.current = null;
        if (from && isSwipeDownClose(e.clientX - from.x, e.clientY - from.y)) requestClose();
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-black p-0 text-white backdrop:bg-black"
    >
      <div className="relative flex h-full flex-col">
        <div className="flex items-center justify-between gap-3 px-3 pt-[max(env(safe-area-inset-top),12px)] pb-2">
          <p aria-hidden="true" className="text-sm font-bold tabular-nums">
            {t('photoOf', { n: index + 1, total })}
          </p>
          <span role="status" className="sr-only">
            {said}
          </span>
          <button
            type="button"
            autoFocus
            onClick={requestClose}
            aria-label={t('closePhoto')}
            className="press inline-flex size-12 items-center justify-center rounded-full bg-white/15 text-white focus-visible:outline-3 focus-visible:outline-white"
          >
            <UstaadIcon name="close" />
          </button>
        </div>
        {/* Keyboard can reach and scroll the strip (axe scrollable-region-focusable); arrows also move it. */}
        <ul
          ref={strip}
          tabIndex={0}
          aria-label={t('photoViewer')}
          onScroll={(e) => {
            const w = e.currentTarget.clientWidth;
            if (w > 0) setIndex(Math.round(e.currentTarget.scrollLeft / w));
          }}
          className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-contain [scrollbar-width:none] focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-white"
        >
          {media.map((m, i) => {
            const w = m.width ?? 1080;
            const h = m.height ?? 810;
            return (
              <li
                key={m.mediaId}
                className="flex w-full shrink-0 snap-start items-center justify-center px-2"
              >
                {/* Fit, never crop: as wide as the screen allows and no taller than the space under the bar. */}
                <div
                  className="w-full touch-pinch-zoom"
                  style={{ maxWidth: `min(100%, calc((100dvh - 140px) * ${String(w)} / ${String(h)}))` }}
                >
                  <SignedImage
                    mediaId={m.mediaId}
                    width={m.width}
                    height={m.height}
                    eager={Math.abs(i - start) <= 1}
                    alt={t('photoOf', { n: i + 1, total })}
                    className="bg-black"
                  />
                </div>
              </li>
            );
          })}
        </ul>
        {total > 1 ? (
          // Phone: under the photo. Desktop (1024 px+): on the photo's sides, lightbox style (founder 2026-11-30).
          <div className="flex items-center justify-center gap-6 px-3 pt-2 pb-[max(env(safe-area-inset-bottom),16px)] min-[1024px]:pointer-events-none min-[1024px]:absolute min-[1024px]:inset-x-4 min-[1024px]:top-1/2 min-[1024px]:-translate-y-1/2 min-[1024px]:justify-between min-[1024px]:p-0 [&>button]:pointer-events-auto">
            <button
              type="button"
              onClick={() => {
                go(-1);
              }}
              aria-disabled={index === 0}
              aria-label={t('prevPhoto')}
              className="press inline-flex size-12 items-center justify-center rounded-full bg-white/15 text-white aria-disabled:opacity-40 focus-visible:outline-3 focus-visible:outline-white"
            >
              <UstaadIcon name="chevronLeft" />
            </button>
            <button
              type="button"
              onClick={() => {
                go(1);
              }}
              aria-disabled={index === total - 1}
              aria-label={t('nextPhoto')}
              className="press inline-flex size-12 items-center justify-center rounded-full bg-white/15 text-white aria-disabled:opacity-40 focus-visible:outline-3 focus-visible:outline-white"
            >
              <UstaadIcon name="chevronRight" />
            </button>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
