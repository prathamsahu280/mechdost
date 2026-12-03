'use client';

import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { PostMediaView, PostView } from '@mechdost/shared/ustaad/dto/feed';
import { track } from '@/lib/analytics';
import { durationLabel, pollShares, pollTimeLeft, sizeLabel } from '@/lib/ustaad/feed-format';
import { useDoubleTap } from './use-double-tap';
import { photoMosaic, photoOpenDelay, singlePhotoRatio } from '@/lib/ustaad/photo-viewer';
import { socialClient } from '@/lib/ustaad/social-client';
import { LinkEmbed } from '../link-embed/link-embed';
import { VoiceNote } from '../media/voice-note';
import { UstaadIcon } from '../shell/icons';
import { BeforeAfter } from './before-after';
import { SignedImage } from './social-common';
import { MediaTextNote } from '../media/media-text-note';
import { playback } from '@/lib/ustaad/voice-ui';
import { isUstaadStaffReaderNow } from '@/lib/ustaad/staff-reader-state';

const PhotoViewer = dynamic(() => import('./photo-viewer').then((m) => m.PhotoViewer));
// pdf.js loads only when a PDF is opened (dynamic import inside the viewer, too).
const PdfViewer = dynamic(() => import('./pdf-viewer').then((m) => m.PdfViewer));

/**
 * What a post shows under its words (spec 23 § 4 flow 4, § 17 low data): a photo mosaic like the approved prototype
 * (one photo full width, two side by side, three or more as one large and two stacked with "+N" on the last; every
 * tile opens the full-screen viewer at that photo), a voice note (tap to load), a video that loads nothing until tapped
 * (duration and data size on the cover), a PDF chip, a link card that says it opens outside MechDost, and a poll.
 * Nothing plays by itself.
 */

/** Rendered width hints per tile (the feed column is at most about 640 px wide). */
const TILE_SIZES = {
  full: '(min-width: 1024px) 640px, 100vw',
  half: '(min-width: 1024px) 320px, 50vw',
  large: '(min-width: 1024px) 430px, 66vw',
  small: '(min-width: 1024px) 215px, 34vw',
} as const;

export function PhotoGallery({ media, eager = false }: { media: PostMediaView[]; eager?: boolean }) {
  const t = useTranslations('ustaad.feed');
  const [viewing, setViewing] = useState<number | null>(null);
  const pendingOpen = useRef<ReturnType<typeof setTimeout> | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const total = media.length;
  const mosaic = photoMosaic(total);
  useEffect(
    () => () => {
      if (pendingOpen.current) clearTimeout(pendingOpen.current);
    },
    [],
  );
  // A tap opens the full-screen viewer (founder video 2026-11-30: a photo could not be opened). It waits for the
  // double-tap window so a second tap (= like) cancels it; Enter or Space opens at once.
  const openAt = (i: number, button: HTMLButtonElement, detail: number) => {
    if (pendingOpen.current) {
      clearTimeout(pendingOpen.current);
      pendingOpen.current = null;
      return;
    }
    opener.current = button;
    const open = () => {
      pendingOpen.current = null;
      setViewing(i);
      track('ustaad_photo_opened', { photos: Math.min(total, 10) });
    };
    const wait = photoOpenDelay(detail);
    if (wait === 0) open();
    else pendingOpen.current = setTimeout(open, wait);
  };
  const roleWord = (m: PostMediaView) =>
    m.role === 'before' ? t('before') : m.role === 'after' ? t('after') : null;
  const tiles = media.slice(0, mosaic.shown);
  const first = media[0];
  // Fixed boxes so nothing moves when a photo arrives (CLS): one photo keeps its own shape within 4:5–2:1, the
  // others sit in a 4:3 box.
  const boxStyle =
    mosaic.layout === 'one' && first
      ? { aspectRatio: String(singlePhotoRatio(first.width, first.height)) }
      : undefined;
  const grid =
    mosaic.layout === 'three'
      ? 'aspect-[4/3] grid-cols-[2fr_1fr] grid-rows-2'
      : mosaic.layout === 'two'
        ? 'aspect-[4/3] grid-cols-2'
        : 'grid-cols-1';
  const sizesFor = (i: number) =>
    mosaic.layout === 'one'
      ? TILE_SIZES.full
      : mosaic.layout === 'two'
        ? TILE_SIZES.half
        : i === 0
          ? TILE_SIZES.large
          : TILE_SIZES.small;
  return (
    <div data-post-photo data-mosaic={mosaic.layout} className="px-4">
      <ul
        aria-label={t('kind_photo')}
        style={boxStyle}
        className={`grid gap-1 overflow-hidden rounded-2xl ${grid}`}
      >
        {tiles.map((m, i) => {
          const more = i === mosaic.shown - 1 && mosaic.extra > 0 ? mosaic.extra : 0;
          const name = [
            t('openPhoto', { n: i + 1, total }),
            roleWord(m),
            more > 0 ? t('morePhotos', { count: more }) : null,
          ]
            .filter(Boolean)
            .join(', ');
          return (
            <li
              key={m.mediaId}
              className={`relative min-h-0 min-w-0 ${mosaic.layout === 'three' && i === 0 ? 'row-span-2' : ''}`}
            >
              <button
                type="button"
                data-photo-open
                aria-label={name}
                onClick={(e) => {
                  openAt(i, e.currentTarget, e.detail);
                }}
                className="absolute inset-0 block size-full cursor-zoom-in overflow-hidden rounded-none focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-focus"
              >
                <SignedImage
                  mediaId={m.mediaId}
                  width={m.width}
                  height={m.height}
                  fill
                  sizes={sizesFor(i)}
                  eager={eager && i === 0}
                  alt=""
                />
                {more > 0 ? (
                  <span
                    aria-hidden="true"
                    data-photo-more
                    className="absolute inset-0 grid place-items-center bg-black/55 font-heading text-2xl font-extrabold text-white"
                  >
                    +{more}
                  </span>
                ) : null}
              </button>
              {roleWord(m) ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-3 left-3 rounded-full bg-navy/85 px-3 py-1 text-sm font-bold text-white"
                >
                  {roleWord(m)}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {viewing !== null ? (
        <PhotoViewer
          media={media}
          start={viewing}
          onClose={() => {
            setViewing(null);
            // The viewer is a modal: the page behind it is inert until it has unmounted, so focus returns a frame later.
            requestAnimationFrame(() => {
              opener.current?.focus();
            });
          }}
        />
      ) : null}
    </div>
  );
}

function band(ms: number | null): 'lt15' | '15to60' | '60to180' | 'gt180' {
  const s = (ms ?? 0) / 1000;
  return s < 15 ? 'lt15' : s < 60 ? '15to60' : s < 180 ? '60to180' : 'gt180';
}

/**
 * Tap to play: the cover shows the duration and the data it will use; the file is asked for only on the tap. The
 * author's captions play as a `<track kind="captions">` (a blob URL from the WebVTT in the DTO, so no cross-origin
 * fetch), and the summary or a visible "No captions" note sits under the video (spec 23 § 10a, WCAG 1.2.2).
 */
export function VideoTile({
  video,
  poster,
  onEnded,
  tone = 'light',
}: {
  video: PostMediaView;
  poster: PostMediaView | undefined;
  /** Called when a video the member played reaches its end (the story viewer moves on). */
  onEnded?: () => void;
  /** `dark`: the note under the video sits on the story viewer's navy screen. */
  tone?: 'light' | 'dark';
}) {
  return (
    <div>
      <VideoPlayer video={video} poster={poster} onEnded={onEnded} />
      <MediaTextNote
        summary={video.summary ?? null}
        captioned={Boolean(video.captionsVtt)}
        video
        tone={tone}
      />
    </div>
  );
}

function useCaptionsUrl(vtt: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!vtt) return;
    const u = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
    setUrl(u);
    return () => {
      URL.revokeObjectURL(u);
      setUrl(null);
    };
  }, [vtt]);
  return url;
}

function VideoPlayer({
  video,
  poster,
  onEnded,
}: {
  video: PostMediaView;
  poster: PostMediaView | undefined;
  onEnded: (() => void) | undefined;
}) {
  const tm = useTranslations('ustaad.media');
  const captionsUrl = useCaptionsUrl(video.captionsVtt);
  const handle = useRef({
    pause: () => {
      player.current?.pause();
    },
  });
  const t = useTranslations('ustaad.feed');
  const locale = useLocale();
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const player = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    // The cover button is gone once the video is there: move focus to the player's own controls.
    if (url) player.current?.focus();
  }, [url]);
  const time = durationLabel(video.durationMs ?? 0);
  const size = sizeLabel(video.bytes);
  async function play() {
    if (state === 'loading') return;
    setState('loading');
    const r = await (await socialClient(locale)).mediaUrl(video.mediaId, 'video');
    if (!r.ok) {
      setState('failed');
      return;
    }
    track('ustaad_video_played', { secondsBand: band(video.durationMs) });
    setUrl(r.data.url);
    setState('idle');
  }
  if (url)
    return (
      <video
        ref={player}
        src={url}
        controls
        autoPlay
        playsInline
        preload="none"
        className="aspect-video w-full bg-navy"
        onEnded={() => {
          onEnded?.();
        }}
        onPlay={() => {
          playback.claim(handle.current);
        }}
        onError={() => {
          setUrl(null);
          setState('failed');
        }}
      >
        {captionsUrl ? (
          <track
            kind="captions"
            src={captionsUrl}
            srcLang={video.captionsLang ?? 'hi'}
            label={tm(video.captionsLang === 'en' ? 'captionsLangEn' : 'captionsLangHi')}
            default
          />
        ) : null}
      </video>
    );
  return (
    <div className="relative">
      {poster ? (
        <SignedImage mediaId={poster.mediaId} width={poster.width} height={poster.height} alt="" />
      ) : (
        <div className="aspect-video w-full bg-navy" />
      )}
      <button
        type="button"
        onClick={() => void play()}
        aria-disabled={state === 'loading'}
        aria-label={t('playVideo', { time, size })}
        className="press absolute inset-0 flex flex-col items-center justify-center gap-3 bg-navy/40 text-white focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-focus"
      >
        <span className="flex size-[72px] items-center justify-center rounded-full bg-accent-button shadow-float">
          <UstaadIcon name="play" size={34} filled />
        </span>
        <span className="rounded-full bg-navy/80 px-3 py-1 text-sm font-bold">
          {time} · {size}
        </span>
      </button>
      {state === 'failed' ? (
        <p role="alert" className="bg-warning-bg px-3 py-2 text-sm text-warning">
          {t('videoFailed')}
        </p>
      ) : null}
    </div>
  );
}

function DocChip({ doc }: { doc: PostMediaView }) {
  const t = useTranslations('ustaad.feed');
  const [viewing, setViewing] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  // Opens the in-app viewer (founder 2026-11-30); the download stays one tap away inside it.
  return (
    <>
      <button
        ref={opener}
        type="button"
        data-pdf-open
        onClick={() => {
          setViewing(true);
        }}
        className="press mx-4 flex min-h-14 items-center gap-3 rounded-2xl border border-line-card bg-surface-alt px-4 text-left text-[15px] font-bold text-ink focus-visible:outline-3 focus-visible:outline-focus"
      >
        <span className="flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-text">
          <UstaadIcon name="doc" />
        </span>
        <span>{t('docView', { size: sizeLabel(doc.bytes) })}</span>
      </button>
      {viewing ? (
        <PdfViewer
          mediaId={doc.mediaId}
          sizeLabel={sizeLabel(doc.bytes)}
          onClose={() => {
            setViewing(false);
            opener.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}

function LinkCard({ link }: { link: NonNullable<PostView['link']> }) {
  const t = useTranslations('ustaad.feed');
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer nofollow ugc"
      className="press mx-4 flex items-start gap-3 rounded-2xl border border-line-card bg-surface-alt p-4 text-ink focus-visible:outline-3 focus-visible:outline-focus"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-text">
        <UstaadIcon name="link" />
      </span>
      <span className="grid min-w-0 gap-1">
        {link.preview?.title ? (
          <span data-user-content className="font-bold break-words">
            {link.preview.title}
          </span>
        ) : null}
        {link.preview?.description ? (
          <span data-user-content className="text-sm break-words text-muted">
            {link.preview.description}
          </span>
        ) : null}
        <span className="text-sm text-muted">
          <span lang="en" data-user-content className="font-bold text-ink underline">
            {link.host ?? link.url}
          </span>{' '}
          · {t('linkOutside')}
        </span>
      </span>
    </a>
  );
}

function Poll({ poll, onVote }: { poll: NonNullable<PostView['poll']>; onVote: (optionId: string) => void }) {
  const t = useTranslations('ustaad.feed');
  const { percents, total } = pollShares(poll.options.map((o) => o.votes));
  // "2 days left" on an open poll (approved prototype 2026-11-30); the feed renders in the browser, so Date.now() is safe.
  const left = poll.closed ? null : pollTimeLeft(poll.closesAt, Date.now());
  // A staff reader votes in no poll (Q-U-STAFF1): they see the results.
  const showResults = poll.closed || poll.myOptionId !== null || isUstaadStaffReaderNow();
  const box = useRef<HTMLFieldSetElement>(null);
  const voted = useRef(false);
  useEffect(() => {
    // The pressed option turns into a result row: keep focus inside the poll.
    if (voted.current && poll.myOptionId) box.current?.focus();
  }, [poll.myOptionId]);
  return (
    <fieldset
      ref={box}
      tabIndex={-1}
      className="mx-4 grid gap-2 rounded-xl focus-visible:outline-3 focus-visible:outline-focus"
    >
      <legend className="sr-only">{t('pollLabel')}</legend>
      {poll.options.map((o, i) =>
        showResults ? (
          <div
            key={o.id}
            className="relative flex min-h-12 items-center justify-between gap-3 overflow-hidden rounded-xl border border-line-card px-4"
          >
            <span
              aria-hidden="true"
              style={{ width: `${String(percents[i] ?? 0)}%` }}
              className={`absolute inset-y-0 left-0 ${poll.myOptionId === o.id ? 'bg-accent-soft' : 'bg-pill'}`}
            />
            <span className="relative flex items-center gap-2 font-bold text-ink">
              {poll.myOptionId === o.id ? <UstaadIcon name="check" size={18} /> : null}
              <span data-user-content>{o.label}</span>
              {poll.myOptionId === o.id ? <span className="sr-only">{t('pollYours')}</span> : null}
            </span>
            <span className="relative font-bold text-ink tabular-nums">{percents[i] ?? 0}%</span>
          </div>
        ) : (
          <button
            key={o.id}
            type="button"
            onClick={() => {
              voted.current = true;
              onVote(o.id);
            }}
            className="press min-h-12 rounded-button border-2 border-accent bg-surface px-4 text-left font-bold text-accent-soft-text hover:bg-accent-soft focus-visible:outline-3 focus-visible:outline-focus"
          >
            {/* The option is member text: no aria-label (it would carry it out of `data-user-content`). */}
            <span className="sr-only">{t('pollVote')} </span>
            <span data-user-content>{o.label}</span>
          </button>
        ),
      )}
      <p className="text-sm text-muted">
        {t('pollVotes', { count: total })}
        {poll.closed
          ? ` · ${t('pollClosed')}`
          : left
            ? ` · ${t('pollLeft', { unit: left.unit, n: left.n })}`
            : null}
      </p>
    </fieldset>
  );
}

export function PostMedia({
  post,
  onVote,
  onDoubleTap,
  eager = false,
}: {
  post: PostView;
  onVote: (optionId: string) => void;
  /** Double tap on a photo (approved thresholds, `useDoubleTap`); the card decides (it only ever likes). */
  onDoubleTap?: (p: { x: number; y: number }) => void;
  eager?: boolean;
}) {
  const images = post.media.filter((m) => m.kind === 'image');
  const audio = post.media.find((m) => m.kind === 'audio');
  const video = post.media.find((m) => m.kind === 'video');
  const doc = post.media.find((m) => m.kind === 'document');
  const before = images.find((m) => m.role === 'before');
  const after = images.find((m) => m.role === 'after');
  const tap = useDoubleTap((p) => {
    onDoubleTap?.(p);
  });
  const photos =
    post.template === 'before_after' && before && after ? (
      <BeforeAfter before={before} after={after} eager={eager} />
    ) : (
      <PhotoGallery media={images} eager={eager} />
    );
  return (
    <>
      {video ? <VideoTile video={video} poster={images[0]} /> : null}
      {!video && images.length > 0 ? (
        // Double tap = like (button stays the equivalent, 2.5.7); taps still reach the mosaic tiles.
        <div className="touch-manipulation" {...tap}>
          {photos}
        </div>
      ) : null}
      {audio ? (
        <div className="px-4">
          <VoiceNote
            mediaId={audio.mediaId}
            info={{ durationMs: audio.durationMs, bytes: audio.bytes, summary: audio.summary ?? null }}
          />
        </div>
      ) : null}
      {doc ? <DocChip doc={doc} /> : null}
      {post.link?.video ? (
        <LinkEmbed video={post.link.video} eager={eager} />
      ) : post.link ? (
        <LinkCard link={post.link} />
      ) : null}
      {post.poll ? <Poll poll={post.poll} onVote={onVote} /> : null}
    </>
  );
}
