'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { PostMediaView } from '@mechdost/shared/ustaad/dto/feed';
import {
  clampPan,
  isSwipeDownClose,
  nextPhotoIndex,
  pinchScale,
  swipeStep,
  zoomStep,
} from '@/lib/ustaad/photo-viewer';
import { isDoubleTapAt, type TapSample } from '@/lib/ustaad/reactions';
import { UstaadIcon } from '../shell/icons';
import { SignedImage } from './social-common';

type Gesture =
  | { kind: 'pinch'; gap: number; scale: number }
  | { kind: 'pan'; x: number; y: number; at: number; pan: { x: number; y: number } }
  | null;

/**
 * Full-screen photos of one post (founder video 2026-11-30: tapping a photo did nothing; restyled to the approved
 * redesign the same day). A native modal `<dialog>`: focus stays inside and goes back to the photo that opened it;
 * closes by the X, Escape, the phone's Back button (one history entry while open) and a swipe down that follows the
 * finger. A "2 / 4" counter; sideways swipes, the arrow buttons and ← / → move between photos; two fingers zoom 1–3×
 * (+ / − buttons and keys on a computer) and a zoomed photo can be dragged; a double tap likes the post (the card's
 * double-tap handler receives the bubbling taps; a heart bursts here). Motion stops with prefers-reduced-motion.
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
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(start);
  const [said, setSaid] = useState('');
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [drag, setDrag] = useState({ dx: 0, dy: 0 });
  const [moving, setMoving] = useState(false);
  const [hearts, setHearts] = useState<{ id: number; x: number; y: number }[]>([]);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture>(null);
  const lastTap = useRef<TapSample | null>(null);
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

  const resetZoom = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  };
  const go = (step: number) => {
    const next = nextPhotoIndex(index, step, total);
    if (next === index) return;
    setIndex(next);
    resetZoom();
    setSaid(t('photoOf', { n: next + 1, total }));
  };
  const zoom = (direction: 1 | -1) => {
    const s = zoomStep(scale, direction);
    setScale(s);
    if (s === 1) setPan({ x: 0, y: 0 });
  };
  const fitBox = () => {
    const el = track.current?.querySelector<HTMLElement>(`[data-slide="${String(index)}"] [data-fit]`);
    return { width: el?.offsetWidth ?? 0, height: el?.offsetHeight ?? 0 };
  };
  const burst = (x: number, y: number) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = Date.now();
    setHearts((h) => [...h.slice(-2), { id, x, y }]);
    window.setTimeout(() => {
      setHearts((h) => h.filter((v) => v.id !== id));
    }, 900);
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.target instanceof Element && e.target.closest('button')) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    const [a, b] = pts;
    if (pts.length === 2 && a && b) {
      gesture.current = { kind: 'pinch', gap: Math.hypot(a.x - b.x, a.y - b.y), scale };
    } else if (pts.length === 1) {
      gesture.current = { kind: 'pan', x: e.clientX, y: e.clientY, at: e.timeStamp, pan };
      setMoving(true);
    }
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!pointers.current.has(e.pointerId) || !g) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.kind === 'pinch') {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b) return;
      const s = pinchScale(g.scale, g.gap, Math.hypot(a.x - b.x, a.y - b.y));
      setScale(s);
      setPan((p) => clampPan(p, s, fitBox()));
      return;
    }
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (scale > 1) setPan(clampPan({ x: g.pan.x + dx, y: g.pan.y + dy }, scale, fitBox()));
    else setDrag({ dx, dy });
  };
  const onPointerEnd = (e: ReactPointerEvent) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (!g || pointers.current.size > 0) return;
    gesture.current = null;
    setMoving(false);
    setDrag({ dx: 0, dy: 0 });
    if (g.kind === 'pinch') {
      if (scale <= 1.01) resetZoom();
      return;
    }
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (scale === 1 && isSwipeDownClose(dx, dy)) {
      requestClose();
      return;
    }
    const step = scale === 1 ? swipeStep(dx, dy) : 0;
    if (step !== 0) {
      go(step);
      return;
    }
    // A tap: a second one inside the double-tap window bursts a heart (the card's handler likes the post).
    if (e.pointerType === 'mouse') return;
    const cur: TapSample = {
      downX: g.x,
      downY: g.y,
      downAt: g.at,
      x: e.clientX,
      y: e.clientY,
      upAt: e.timeStamp,
    };
    if (isDoubleTapAt(lastTap.current, cur)) {
      lastTap.current = null;
      burst(e.clientX, e.clientY);
    } else lastTap.current = cur;
  };

  const follow = scale === 1 && drag.dy > 0 && Math.abs(drag.dy) > Math.abs(drag.dx);
  const sideways = scale === 1 && !follow ? drag.dx : 0;
  const round =
    'press inline-flex items-center justify-center rounded-full bg-white/15 text-white focus-visible:outline-3 focus-visible:outline-white';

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
        else if (e.key === '+' || e.key === '=') zoom(1);
        else if (e.key === '-') zoom(-1);
      }}
      onDoubleClick={(e) => {
        if (!(e.target instanceof Element && e.target.closest('button'))) burst(e.clientX, e.clientY);
      }}
      className="u-viewer m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-black p-0 text-white backdrop:bg-black"
      style={
        follow
          ? { transform: `translateY(${String(drag.dy)}px)`, opacity: Math.max(0.4, 1 - drag.dy / 400) }
          : undefined
      }
    >
      <div className="relative grid h-full grid-rows-[auto_1fr_auto]">
        <div className="flex items-center justify-between gap-3 px-3 pt-[max(env(safe-area-inset-top),10px)] pb-2">
          <p aria-hidden="true" className="text-[15px] font-bold tabular-nums">
            {t('photoCount', { n: index + 1, total })}
          </p>
          <span role="status" className="sr-only">
            {said}
          </span>
          <div className="flex items-center gap-2">
            {/* Zoom buttons on computers (touch screens pinch); + and − keys work everywhere. */}
            <button
              type="button"
              onClick={() => {
                zoom(-1);
              }}
              aria-disabled={scale <= 1}
              aria-label={t('zoomOut')}
              className={`${round} hidden size-11 text-xl font-bold aria-disabled:opacity-40 min-[1024px]:inline-flex`}
            >
              −
            </button>
            <button
              type="button"
              onClick={() => {
                zoom(1);
              }}
              aria-disabled={scale >= 3}
              aria-label={t('zoomIn')}
              className={`${round} hidden size-11 text-xl font-bold aria-disabled:opacity-40 min-[1024px]:inline-flex`}
            >
              +
            </button>
            <button
              type="button"
              autoFocus
              onClick={requestClose}
              aria-label={t('closePhoto')}
              className={`${round} size-11`}
            >
              <UstaadIcon name="close" />
            </button>
          </div>
        </div>
        <div
          ref={track}
          role="group"
          aria-label={t('photoOf', { n: index + 1, total })}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          className="relative min-h-0 touch-none overflow-hidden select-none"
        >
          <div
            className={`flex h-full ${moving ? '' : 'transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none'}`}
            style={{ transform: `translateX(calc(${String(-index * 100)}% + ${String(sideways)}px))` }}
          >
            {media.map((m, i) => {
              const w = m.width ?? 1080;
              const h = m.height ?? 810;
              return (
                <div
                  key={m.mediaId}
                  data-slide={i}
                  aria-hidden={i !== index}
                  className="grid h-full w-full shrink-0 place-items-center px-2"
                >
                  {/* Fit, never crop: as wide as the screen allows and no taller than the space between the bars. */}
                  <div
                    data-fit
                    className={`w-full ${moving ? '' : 'transition-transform duration-150 ease-out motion-reduce:transition-none'}`}
                    style={{
                      maxWidth: `min(100%, 1100px, calc((100dvh - 150px) * ${String(w)} / ${String(h)}))`,
                      transform:
                        i === index
                          ? `translate(${String(pan.x)}px, ${String(pan.y)}px) scale(${String(scale)})`
                          : undefined,
                    }}
                  >
                    <SignedImage
                      mediaId={m.mediaId}
                      width={m.width}
                      height={m.height}
                      eager={Math.abs(i - start) <= 1}
                      alt={t('photoOf', { n: i + 1, total })}
                      className="rounded-lg bg-black"
                    />
                  </div>
                </div>
              );
            })}
          </div>
          {total > 1 ? (
            <>
              <button
                type="button"
                onClick={() => {
                  go(-1);
                }}
                aria-disabled={index === 0}
                aria-label={t('prevPhoto')}
                className={`${round} absolute top-1/2 left-2 size-11 -translate-y-1/2 aria-disabled:opacity-30 min-[1024px]:left-6 min-[1024px]:size-14`}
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
                className={`${round} absolute top-1/2 right-2 size-11 -translate-y-1/2 aria-disabled:opacity-30 min-[1024px]:right-6 min-[1024px]:size-14`}
              >
                <UstaadIcon name="chevronRight" />
              </button>
            </>
          ) : null}
        </div>
        <p className="px-4 pt-2 pb-[max(env(safe-area-inset-bottom),14px)] text-center text-xs text-white/75">
          <span className="min-[1024px]:hidden">{t('viewerHintTouch')}</span>
          <span className="hidden min-[1024px]:inline">{t('viewerHintKeys')}</span>
        </p>
        {hearts.map((h) => (
          <span
            key={h.id}
            className="u-bigheart"
            style={{ position: 'fixed', left: h.x, top: h.y }}
            aria-hidden="true"
          >
            <UstaadIcon name="heart" filled />
          </span>
        ))}
      </div>
    </dialog>
  );
}
