'use client';

import dynamic from 'next/dynamic';
import { useRef, useState, type ReactNode } from 'react';
import type { PostMediaView } from '@mechdost/shared/ustaad/dto/feed';
import { track } from '@/lib/analytics';

// The same full-screen viewer the feed uses (swipe, zoom, Escape, Back button); loaded only when a photo is opened.
const PhotoViewer = dynamic(() => import('../feed/photo-viewer').then((m) => m.PhotoViewer));

/** The viewer's own list item for a photo we only know by id (sizes are read from the picture itself). */
export const lightboxItem = (mediaId: string, position: number): PostMediaView => ({
  mediaId,
  kind: 'image',
  role: null,
  position,
  durationMs: null,
  width: null,
  height: null,
  bytes: 0,
  lqip: null,
});

/**
 * Makes photos outside a post tappable (founder video 2026-12-01: a photo in a chat did nothing). `ids` are the photos
 * of one screen in reading order, so a swipe moves between them; `open(i, button)` shows the shared viewer at `i`, and
 * closing it puts focus back on the tapped photo. Render `viewer` once next to the photos.
 */
export function useLightbox(ids: readonly string[]): {
  open: (mediaId: string, opener: HTMLElement) => void;
  viewer: ReactNode;
} {
  const [at, setAt] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const open = (mediaId: string, button: HTMLElement) => {
    const i = ids.indexOf(mediaId);
    if (i < 0) return;
    opener.current = button;
    setAt(i);
    track('ustaad_photo_opened', { photos: Math.min(ids.length, 10) });
  };
  const viewer =
    at === null ? null : (
      <PhotoViewer
        media={ids.map(lightboxItem)}
        start={at}
        onClose={() => {
          setAt(null);
          // The viewer is a modal: the page behind it is inert until it has unmounted, so focus goes back one frame
          // later, to the photo that opened it (found again by its id if the element was replaced meanwhile).
          const target = opener.current;
          const id = target?.getAttribute('data-photo-id');
          requestAnimationFrame(() => {
            const el =
              target?.isConnected === true
                ? target
                : id
                  ? document.querySelector<HTMLElement>(`[data-photo-id="${id}"]`)
                  : null;
            el?.focus();
          });
        }}
      />
    );
  return { open, viewer };
}
